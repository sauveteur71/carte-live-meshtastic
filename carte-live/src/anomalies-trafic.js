'use strict';
// Détecteur d'anomalies de trafic : repère un nœud qui se met soudain à émettre beaucoup plus que d'habitude
// (firmware qui boucle, antenne qui capte du bruit, nœud mal réglé, rediffusion en boucle…). Principe
// volontairement simple — une moyenne mobile par nœud, pas de statistiques savantes — plutôt qu'un modèle
// compliqué qu'on ne saurait pas expliquer à un bénévole qui regarde la carte en intervention : un débit de
// paquets/minute nettement supérieur à ce que CE nœud envoie d'habitude déclenche une alerte visible sur la
// carte, qu'un gestionnaire peut acquitter. Un nœud trop récent (pas encore d'historique) est comparé à un
// seuil absolu par défaut, pour éviter les faux positifs comme les faux négatifs au démarrage.
//
// Conception propre au projet, pas un portage : s'appuie sur la table "paquets" déjà alimentée par le
// décodeur (voir decodeur.js / base.js) via une simple requête périodique, sans toucher à la chaîne de
// réception temps réel (aucune fonction appelée paquet par paquet, aucun risque pour le flux radio). L'état
// (moyennes, réglages, journal) est persisté en JSON à côté de la base, comme alertes-messages.json ou
// alertes-officielles.json, pas dans une nouvelle table SQL : ni le schéma, ni la logique de seuils, ni le
// code ne viennent d'un autre projet — seule l'idée générale (badge sur la carte + journal acquittable)
// s'inspire de ce qui se fait ailleurs dans l'écosystème Meshtastic/MeshCore.
//
// Relu et corrigé après une revue de code complète (voir le journal de la session) : la première version avait
// plusieurs défauts bloquants, dont un badge qui restait affiché indéfiniment quand le nœud concerné se taisait
// ou que la détection était désactivée. Voir les commentaires marqués « correction » ci-dessous.

const path = require('path');
const { performance } = require('perf_hooks');
const { ecrireSur, lireJson } = require('./fichiers');
const { noter: noterTache } = require('./sante-carte');

const SEUIL_ABSOLU_DEFAUT = 60; // paquets/min : seuil "surveillance" appliqué tant qu'un nœud n'a pas d'historique fiable
const PLANCHER_DEFAUT = 5; // paquets/min minimum avant qu'un seuil relatif ne s'applique (un nœud très calme ne doit
// pas être signalé parce qu'il est passé de 0,2 à 1 paquet/min)
const FACTEUR_SURVEILLANCE_DEFAUT = 3;
const FACTEUR_CRITIQUE_DEFAUT = 5;
const ECHANTILLONS_MIN = 60; // minutes de recul avant de faire confiance à la moyenne mobile du nœud (sinon seuil absolu)
const DUREE_FENETRE = 60000; // fenêtre d'agrégation : 1 min
const ALPHA = 2 / (24 * 60 + 1); // constante d'une EMA sur ~24 h avec un point par minute, une fois la montée en charge passée
const MONTEE_EN_CHARGE = 10; // nombre d'échantillons pendant lesquels la moyenne converge plus vite (sinon biaisée par le 1er relevé)
const JOURNAL_MAX = 300; // alarmes conservées dans le fichier (les plus anciennes ACQUITTÉES sont purgées en premier)
const ECH_PLAFOND = 100000; // évite une croissance indéfinie du compteur d'échantillons
const CACHE_ESPACES_MS = 5 * 60000; // rafraîchissement de la correspondance nœud → espaces (voir espacesDe ci-dessous)
const BASELINE_EXPIRE_MS = 30 * 86400000; // un nœud muet depuis 30 j est retiré de la moyenne (sinon elle grossit à vie)
const SAUVEGARDE_BASELINE_MS = 10 * 60000; // la moyenne mobile seule n'est réécrite sur disque qu'à cet intervalle

// champs de réglage qu'un espace peut surclasser ; tout champ absent retombe sur le réglage global de la carte
const CHAMPS_REGLAGE = ['actif', 'seuilAbsolu', 'plancher', 'facteurSurveillance', 'facteurCritique'];

function creerAnomaliesTrafic({ stockage, config, diffuser = () => {}, journal = () => {}, espacesDe = null }) {
  const db = stockage.db;
  const fichier = path.join(path.dirname(config.fichierBase), 'anomalies-trafic.json');
  let d = {};
  try { d = lireJson(fichier); } catch { /* premier démarrage : pas encore de fichier */ }

  // Validation commune aux réglages globaux et à un surclassement d'espace (b peut être partiel dans les deux cas :
  // seuls les champs présents sont validés et appliqués, fusionnés sur base). Définie avant son premier usage
  // (validation des réglages relus du fichier, correction m7 : un fichier modifié à la main ne doit pas pouvoir
  // injecter un facteurSurveillance à 0, par exemple).
  function validerChamps(b, base) {
    const r = { ...base };
    if (b.actif !== undefined) {
      if (typeof b.actif !== 'boolean') throw new Error('« actif » : booléen attendu');
      r.actif = b.actif;
    }
    if (b.seuilAbsolu !== undefined) r.seuilAbsolu = Math.max(1, Math.min(100000, Math.round(Number(b.seuilAbsolu)) || SEUIL_ABSOLU_DEFAUT));
    if (b.plancher !== undefined) r.plancher = Math.max(1, Math.min(10000, Math.round(Number(b.plancher)) || PLANCHER_DEFAUT));
    if (b.facteurSurveillance !== undefined) r.facteurSurveillance = Math.max(1.5, Math.min(50, Number(b.facteurSurveillance) || FACTEUR_SURVEILLANCE_DEFAUT));
    if (b.facteurCritique !== undefined) r.facteurCritique = Math.max(1.5, Math.min(100, Number(b.facteurCritique) || FACTEUR_CRITIQUE_DEFAUT));
    // correction (B3) : le facteur critique ne doit JAMAIS descendre sous le facteur surveillance, même si un seul
    // des deux champs est fourni dans cet appel (sinon le rapport s'inverse et le niveau "surveillance" disparaît)
    if (r.facteurCritique < r.facteurSurveillance) r.facteurCritique = r.facteurSurveillance;
    return r;
  }

  function reglagesValides(brut, defaut) {
    try { return validerChamps(brut || {}, defaut); } catch (e) { journal('[Anomalies trafic] réglages invalides ignorés :', e.message); return defaut; }
  }

  const reglagesDefaut = {
    actif: true,
    seuilAbsolu: SEUIL_ABSOLU_DEFAUT,
    plancher: PLANCHER_DEFAUT,
    facteurSurveillance: FACTEUR_SURVEILLANCE_DEFAUT,
    facteurCritique: FACTEUR_CRITIQUE_DEFAUT,
  };
  // correction (m7) : les réglages relus du fichier (et chaque surclassement d'espace qu'il contient) sont revalidés,
  // pas réinjectés tels quels — un fichier altéré à la main ne doit pas pouvoir créer un rapport de seuils invalide
  const parEspaceBrut = (d.reglages && d.reglages.parEspace) || {};
  const parEspaceValide = {};
  for (const code of Object.keys(parEspaceBrut)) {
    const v = reglagesValides(parEspaceBrut[code], { ...reglagesDefaut, ...parEspaceBrut[code] });
    parEspaceValide[String(code).toLowerCase()] = Object.fromEntries(CHAMPS_REGLAGE.filter((c) => parEspaceBrut[code][c] !== undefined).map((c) => [c, v[c]]));
  }

  const etat = {
    reglages: {
      ...reglagesValides(d.reglages, reglagesDefaut),
      // Surclassements par espace (DPS/PCS, voir secours.js) : code (toujours en minuscules) -> réglages partiels.
      // Cohérent avec le principe déjà en place ailleurs dans le projet (chaque espace autonome sur ses propres
      // options, voir OPTIONS dans secours.js) : un espace qui a un parc radio différent de la carte principale
      // peut avoir des seuils différents, sans toucher au réglage global. Un champ absent d'un surclassement
      // retombe sur le réglage global ci-dessus.
      parEspace: parEspaceValide,
    },
    baseline: d.baseline || {}, // num -> { ewma: paquets/min moyen, ech: nb de minutes prises en compte, vu: dernier tick où le nœud a émis }
    journal: Array.isArray(d.journal) ? d.journal.slice(-JOURNAL_MAX) : [], // [{ id, num, nom, espaces, niveau, valeur, seuil, heure, accusePar, heureAccuse }]
    // correction (B1/I8) : persisté, pour qu'un badge affiché avant un redémarrage reste cohérent avec le journal
    // (sinon le nœud redéclenche une nouvelle entrée de journal dès le premier tick suivant, alors qu'il était déjà
    // en alerte avant l'arrêt). num -> niveau courant ('surveillance'|'critique')
    enAlerte: (d.enAlerte && typeof d.enAlerte === 'object') ? { ...d.enAlerte } : {},
  };
  let prochainId = 1 + etat.journal.reduce((m, a) => Math.max(m, a.id || 0), 0);

  // Correspondance nœud -> espaceS (un nœud peut être attribué à plusieurs espaces, voir secours.js : « un nœud
  // peut servir à plusieurs espaces »), reconstruite au plus toutes les CACHE_ESPACES_MS : chaque espace est un
  // fichier SQLite séparé, la lister à chaque minute serait un gaspillage pour une attribution qui ne change
  // presque jamais. espacesDe() attendu : () => [{ code, nom, noeuds: [num, …] }, …]
  // correction (B4) : la version précédente supposait un seul espace par nœud (une Map num -> espace, le dernier
  // écrasant les autres) ; un nœud partagé entre deux espaces perdait silencieusement l'un des deux.
  let capEspaces = { heure: 0, parNoeud: new Map() };
  function espacesDuNoeud(num) {
    if (!espacesDe) return [];
    if (Date.now() - capEspaces.heure > CACHE_ESPACES_MS) {
      const parNoeud = new Map();
      try {
        for (const e of espacesDe() || []) {
          for (const n0 of e.noeuds || []) {
            const n = n0 >>> 0;
            const liste = parNoeud.get(n) || [];
            liste.push({ code: String(e.code).toLowerCase(), nom: e.nom });
            parNoeud.set(n, liste);
          }
        }
      } catch (err) { journal('[Anomalies trafic] correspondance espaces :', err.message); }
      capEspaces = { heure: Date.now(), parNoeud };
    }
    return capEspaces.parNoeud.get(num) || [];
  }

  // Réglages effectifs pour un nœud : le réglage global, surclassé par celui de son espace s'il n'est que dans un
  // seul ; s'il est dans plusieurs espaces ayant chacun surclassé des champs différents, on retient, champ par
  // champ, la valeur la plus sensible (seuils les plus bas, et "actif" dès qu'au moins un espace le veut actif) —
  // par précaution, pour qu'aucun des espaces concernés ne puisse, à l'insu de l'autre, masquer une anomalie
  // réelle sur un nœud qu'ils partagent (correction B4).
  function reglagesEffectifs(num) {
    const espaces = espacesDuNoeud(num);
    const surclassements = espaces.map((e) => etat.reglages.parEspace[e.code]).filter(Boolean);
    if (!surclassements.length) return etat.reglages;
    let r = { ...etat.reglages };
    for (const s of surclassements) {
      if (s.actif !== undefined) r.actif = r.actif === undefined ? s.actif : (r.actif || s.actif);
      if (s.seuilAbsolu !== undefined) r.seuilAbsolu = Math.min(r.seuilAbsolu, s.seuilAbsolu);
      if (s.plancher !== undefined) r.plancher = Math.min(r.plancher, s.plancher);
      if (s.facteurSurveillance !== undefined) r.facteurSurveillance = Math.min(r.facteurSurveillance, s.facteurSurveillance);
      if (s.facteurCritique !== undefined) r.facteurCritique = Math.min(r.facteurCritique, s.facteurCritique);
    }
    if (r.facteurCritique < r.facteurSurveillance) r.facteurCritique = r.facteurSurveillance;
    return r;
  }

  const idNoeud = (num) => '!' + (num >>> 0).toString(16).padStart(8, '0');
  // Nombre de paquets DISTINCTS par nœud sur la fenêtre (COUNT(*), pas SUM(nb_receptions)) : une première version
  // de cette correction sommait nb_receptions pour tenter de capter un paquet rediffusé en boucle sans jamais
  // changer d'identifiant (voir plus bas), mais une relecture complète a montré que ça aggravait les choses à
  // deux titres - nb_receptions compte une réception par passerelle MQTT qui l'entend (voir base.js) : un nœud
  // entendu par 10 passerelles au lieu d'une voit son débit mesuré x10 sans que rien n'ait changé sur les ondes,
  // ce qui peut déclencher une vague de fausses alarmes le jour où une passerelle supplémentaire est mise en
  // service pendant une opération - et ça ne corrigeait même pas le cas visé : « heure », sur la table paquets,
  // est l'heure de la PREMIÈRE réception (jamais mise à jour par l'upsert qui incrémente nb_receptions), donc un
  // paquet revu en boucle depuis plus d'une minute sort simplement du filtre « heure >= ? » et redevient invisible
  // ici, qu'on somme ou qu'on compte. Détecter spécifiquement ce cas demanderait de suivre un total cumulé par
  // nœud (indépendant de la fenêtre glissante) pour en observer la dérivée - pas fait ici, volontairement : ça
  // ajoute de la complexité pour un cas marginal, alors que COUNT(*) couvre déjà, correctement et sans effet de
  // bord, le cas principal visé par ce module (un nœud qui se met à émettre beaucoup plus de paquets, de contenu
  // normal ou non, qu'à son habitude).
  const requeteCompte = db.prepare('SELECT de AS num, COUNT(*) AS n FROM paquets WHERE heure >= ? GROUP BY de');
  const requeteNom = db.prepare('SELECT nom_long, nom_court FROM noeuds WHERE num = ?');
  const nomNoeud = (num) => { const n = requeteNom.get(num); return (n && (n.nom_long || n.nom_court)) || idNoeud(num); };

  // Deux rythmes d'écriture disque : le journal et les réglages (rares, mais importants : un acquittement ou un
  // changement de seuil ne doit pas se perdre) sont écrits avec un petit différé (regroupe les changements qui
  // arrivent d'affilée) ; la moyenne mobile seule (qui change à CHAQUE tick dès qu'il y a du trafic) n'est, elle,
  // réécrite sur disque qu'au plus toutes les SAUVEGARDE_BASELINE_MS — correction (I3) : la version précédente
  // réécrivait tout le fichier (réglages + baseline + journal) à quasiment chaque minute.
  let sauvegardeProgrammee = null;
  let baselineSaleDepuis = 0;
  function contenuFichier() {
    return JSON.stringify({ reglages: etat.reglages, baseline: etat.baseline, journal: etat.journal.slice(-JOURNAL_MAX), enAlerte: etat.enAlerte });
  }
  function ecrireMaintenant() {
    if (sauvegardeProgrammee) { clearTimeout(sauvegardeProgrammee); sauvegardeProgrammee = null; }
    baselineSaleDepuis = 0;
    try { ecrireSur(fichier, contenuFichier()); } catch (e) { journal('[Anomalies trafic] enregistrement impossible :', e.message); }
  }
  // sauver(important) : true pour un changement de journal/réglages (écrit vite, mais regroupé sur 5 s si plusieurs
  // changements arrivent d'affilée) ; false pour une simple mise à jour de moyenne (écrite au plus toutes les 10 min)
  function sauver(important = true) {
    if (!important) { if (!baselineSaleDepuis) baselineSaleDepuis = Date.now(); if (Date.now() - baselineSaleDepuis < SAUVEGARDE_BASELINE_MS) return; }
    if (sauvegardeProgrammee) return;
    sauvegardeProgrammee = setTimeout(ecrireMaintenant, important ? 5000 : 0);
    sauvegardeProgrammee.unref();
  }

  // Seuils applicables à un nœud donné : relatifs à sa propre moyenne s'il a assez d'historique, sinon absolus.
  // r peut être le réglage global ou celui, déjà fusionné, de l'espace auquel ce nœud appartient (voir reglagesEffectifs)
  function seuils(num, r) {
    const b = etat.baseline[num];
    const rapport = r.facteurCritique / r.facteurSurveillance;
    if (!b || b.ech < ECHANTILLONS_MIN) {
      return { surveillance: r.seuilAbsolu, critique: Math.round(r.seuilAbsolu * rapport) };
    }
    return {
      surveillance: Math.max(r.plancher, Math.round(b.ewma * r.facteurSurveillance)),
      critique: Math.max(Math.round(r.plancher * rapport), Math.round(b.ewma * r.facteurCritique)),
    };
  }

  // Retire un nœud de l'alerte en cours (badge enlevé côté navigateurs) ; n'affecte pas le journal, qui garde
  // la trace de l'épisode passé.
  function eteindre(num) {
    if (!etat.enAlerte[num]) return false;
    delete etat.enAlerte[num];
    diffuser({ genre: 'anomalie-trafic', num, id: idNoeud(num), niveau: null });
    return true;
  }

  // correction (B1/B2) : plus de seconde boucle séparée qui oubliait les nœuds absents du comptage de la minute.
  // On traite ici, dans UNE SEULE boucle, l'ensemble des nœuds concernés : ceux qui ont émis cette minute (compte),
  // ceux qui ont un historique de moyenne (baseline), et ceux actuellement en alerte — un nœud qui se tait ou dont
  // la détection est coupée en cours d'alerte est donc systématiquement revu et son badge éteint s'il y a lieu.
  function analyserMinute() {
    const depuis = Date.now() - DUREE_FENETRE;
    const compte = new Map();
    if (etat.reglages.actif) for (const { num, n } of requeteCompte.all(depuis)) compte.set(num, n || 0);
    const maintenant = Date.now();

    const aTraiter = new Set(compte.keys());
    for (const cle of Object.keys(etat.baseline)) aTraiter.add(Number(cle));
    for (const cle of Object.keys(etat.enAlerte)) aTraiter.add(Number(cle));

    let changement = false, baselineTouchee = false;

    for (const num of aTraiter) {
      const n = compte.has(num) ? compte.get(num) : 0; // absent du comptage = silencieux cette minute (ou détection coupée)
      const r = etat.reglages.actif ? reglagesEffectifs(num) : { ...etat.reglages, actif: false };

      if (!r.actif) {
        // Détection coupée (globalement, ou pour l'espace de ce nœud) : on éteint un badge déjà affiché — sinon il
        // resterait affiché indéfiniment — mais on ne touche pas à la moyenne tant que c'est coupé (correction B2)
        if (eteindre(num)) changement = true;
        continue;
      }

      const s = seuils(num, r);
      const niveau = n >= s.critique ? 'critique' : n >= s.surveillance ? 'surveillance' : null;

      if (niveau) {
        if (etat.enAlerte[num] !== niveau) {
          const espaces = espacesDuNoeud(num).map((e) => e.code);
          const a = { id: prochainId++, num, nom: nomNoeud(num), espaces, niveau, valeur: n, seuil: niveau === 'critique' ? s.critique : s.surveillance, heure: maintenant, accusePar: null, heureAccuse: null };
          etat.journal.push(a);
          // correction : ne purger que des entrées déjà acquittées, pour ne jamais faire disparaître une alarme
          // active non traitée simplement parce que le journal est plein (I1 partiel)
          if (etat.journal.length > JOURNAL_MAX) {
            const iPurge = etat.journal.findIndex((x) => x.accusePar);
            if (iPurge >= 0) etat.journal.splice(iPurge, 1); else etat.journal.shift();
          }
          etat.enAlerte[num] = niveau;
          changement = true;
          diffuser({ genre: 'anomalie-trafic', num, id: idNoeud(num), niveau, valeur: n, seuil: a.seuil });
        }
        // Tant qu'un nœud est en anomalie, on ne mélange pas ce débit à sa moyenne de référence : sinon la
        // référence grimpe avec le pic et l'alerte s'éteint toute seule sans que rien n'ait changé.
        continue;
      }

      if (eteindre(num)) changement = true;

      if (!compte.has(num) && !etat.baseline[num]) continue; // jamais vu avec du trafic : inutile de créer une entrée
      const b = etat.baseline[num] || { ewma: n, ech: 0, vu: maintenant };
      // correction (I10) : avec l'alpha « de croisière » (EMA sur ~24 h), les toutes premières minutes d'un nœud
      // fraîchement découvert pèsent beaucoup trop lourd sur la moyenne si elles tombent sur une rafale légitime
      // (ex. un nœud vu pour la première fois pendant un envoi de configuration). Convergence plus rapide au début.
      const alphaEff = b.ech < MONTEE_EN_CHARGE ? 1 / (b.ech + 1) : ALPHA;
      b.ewma = b.ech === 0 ? n : b.ewma + alphaEff * (n - b.ewma);
      b.ech = Math.min(b.ech + 1, ECH_PLAFOND);
      if (compte.has(num)) b.vu = maintenant; // n'avance le repère « dernier vu » que si le nœud a réellement émis
      etat.baseline[num] = b;
      baselineTouchee = true;
    }

    // correction (I4) : un nœud muet depuis longtemps (disparu du réseau, retiré par l'administrateur…) est retiré
    // de la moyenne plutôt que d'y rester indéfiniment — sans ça, le fichier et la boucle grossissent à vie.
    for (const cle of Object.keys(etat.baseline)) {
      const b = etat.baseline[cle];
      if (!etat.enAlerte[cle] && maintenant - (b.vu || 0) > BASELINE_EXPIRE_MS) { delete etat.baseline[cle]; baselineTouchee = true; }
    }

    if (changement) sauver(true);
    else if (baselineTouchee) sauver(false);
  }

  // Durée réelle de l'analyse remontée au tableau de bord santé existant (sante-carte.js) : visible à côté des
  // autres tâches périodiques (purge, statistiques…), pour vérifier en direct que ça reste négligeable.
  const minuteur = setInterval(() => {
    const t0 = performance.now();
    try { analyserMinute(); } catch (e) { journal('[Anomalies trafic]', e.message); }
    finally { noterTache('anomalies de trafic (analyse 1 min)', performance.now() - t0); }
  }, DUREE_FENETRE);
  minuteur.unref();

  // Résumé envoyé dans l'état périodique (genre: 'etat'), pour qu'un navigateur qui vient de se connecter
  // affiche tout de suite les badges en cours, sans attendre le prochain changement. espace : ne garder que les
  // nœuds attribués à cet espace (pour la vue autonome d'un responsable DPS/PCS, voir server.js).
  function enAlerteActuel({ espace = null } = {}) {
    return Object.entries(etat.enAlerte)
      .map(([num, niveau]) => ({ num: Number(num), id: idNoeud(Number(num)), niveau }))
      .filter((x) => !espace || espacesDuNoeud(x.num).some((e) => e.code === espace));
  }

  function listeJournal({ depuis = 0, nonAcquittees = false, espace = null } = {}) {
    return etat.journal
      .filter((a) => a.heure >= depuis && (!nonAcquittees || !a.accusePar) && (!espace || (a.espaces || []).includes(espace)))
      .slice(-200)
      .reverse();
  }

  // correction (I9) : un nœud reconfiguré durablement (ex. passé en traceur à débit plus élevé mais légitime)
  // restait sinon en alerte perpétuelle, la moyenne étant gelée tant que le niveau ne redescend pas tout seul.
  // L'acquittement, en plus de documenter que quelqu'un a traité l'alarme, réapprend la référence à partir de la
  // valeur qui l'a déclenchée : si le débit reste à ce niveau, il devient la nouvelle normale pour ce nœud ; s'il
  // ne s'agissait que d'un pic ponctuel, la moyenne continuera de redescendre normalement par la suite.
  function acquitter(id, par) {
    const a = etat.journal.find((x) => x.id === Number(id));
    if (!a) throw new Error('Alerte inconnue (déjà purgée ?)');
    if (!a.accusePar) {
      a.accusePar = par;
      a.heureAccuse = Date.now();
      if (etat.enAlerte[a.num] === a.niveau) {
        etat.baseline[a.num] = { ewma: a.valeur, ech: MONTEE_EN_CHARGE, vu: Date.now() };
        eteindre(a.num);
      }
      sauver(true);
    }
    return a;
  }

  function enregistrerReglages(b) {
    const { parEspace } = etat.reglages;
    etat.reglages = { ...validerChamps(b, etat.reglages), parEspace };
    sauver(true);
    return { ...etat.reglages };
  }

  // Surclassement d'un espace DPS/PCS (voir secours.js) : seuls les champs fournis sont gardés, le reste retombe
  // sur le réglage global au moment de l'analyse (reglagesEffectifs), pas figé ici — un changement du réglage
  // global s'applique donc aussi aux espaces qui n'ont pas surclassé ce champ. correction (I7) : code toujours
  // normalisé en minuscules, comme secours.espace() le fait déjà — un code posté en majuscules était jusqu'ici
  // enregistré mais jamais appliqué (espacesDuNoeud ne l'aurait jamais retrouvé).
  function enregistrerReglagesEspace(code, b) {
    if (!code) throw new Error('Code d’espace requis');
    const c = String(code).toLowerCase();
    const champsFournis = Object.fromEntries(CHAMPS_REGLAGE.filter((ch) => b[ch] !== undefined).map((ch) => [ch, b[ch]]));
    const validees = validerChamps(champsFournis, etat.reglages);
    const surclassement = Object.fromEntries(CHAMPS_REGLAGE.filter((ch) => champsFournis[ch] !== undefined).map((ch) => [ch, validees[ch]]));
    etat.reglages = { ...etat.reglages, parEspace: { ...etat.reglages.parEspace, [c]: surclassement } };
    sauver(true);
    return { ...surclassement };
  }

  function supprimerReglagesEspace(code) {
    const parEspace = { ...etat.reglages.parEspace };
    delete parEspace[String(code).toLowerCase()];
    etat.reglages = { ...etat.reglages, parEspace };
    sauver(true);
  }

  function reglagesEspace(code) {
    return { ...(etat.reglages.parEspace[String(code).toLowerCase()] || {}) };
  }

  return {
    analyserMinute, // exposé pour les tests
    reglages: () => ({ ...etat.reglages }),
    enregistrerReglages,
    reglagesEspace,
    enregistrerReglagesEspace,
    supprimerReglagesEspace,
    enAlerteActuel,
    listeJournal,
    acquitter,
    // correction (I3) : vidage synchrone à appeler à l'arrêt du serveur (voir server.js, à côté de
    // secteursAlerte.arreter()) — sans ça, un acquittement ou un changement de réglage fait dans les quelques
    // secondes précédant un arrêt (SIGTERM) pouvait se perdre.
    arreter: () => { clearInterval(minuteur); ecrireMaintenant(); },
  };
}

module.exports = { creerAnomaliesTrafic };

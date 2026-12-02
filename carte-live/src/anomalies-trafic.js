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

const path = require('path');
const { performance } = require('perf_hooks');
const { ecrireSur, lireJson } = require('./fichiers');
const { noter: noterTache } = require('./sante-carte');

const SEUIL_ABSOLU_DEFAUT = 60; // paquets/min : seuil "critique" appliqué tant qu'un nœud n'a pas d'historique fiable
const PLANCHER_DEFAUT = 5; // paquets/min minimum avant qu'un seuil relatif ne s'applique (un nœud très calme ne doit
// pas être signalé parce qu'il est passé de 0,2 à 1 paquet/min)
const FACTEUR_SURVEILLANCE_DEFAUT = 3;
const FACTEUR_CRITIQUE_DEFAUT = 5;
const ECHANTILLONS_MIN = 60; // minutes de recul avant de faire confiance à la moyenne mobile du nœud (sinon seuil absolu)
const DUREE_FENETRE = 60000; // fenêtre d'agrégation : 1 min
const ALPHA = 2 / (24 * 60 + 1); // constante d'une EMA sur ~24 h avec un point par minute
const JOURNAL_MAX = 300; // alarmes conservées dans le fichier (les plus anciennes sont purgées en premier)
const ECH_PLAFOND = 100000; // évite une croissance indéfinie du compteur d'échantillons
const CACHE_ESPACES_MS = 5 * 60000; // rafraîchissement de la correspondance nœud → espace (voir espacesDe ci-dessous)

// champs de réglage qu'un espace peut surclasser ; tout champ absent retombe sur le réglage global de la carte
const CHAMPS_REGLAGE = ['actif', 'seuilAbsolu', 'plancher', 'facteurSurveillance', 'facteurCritique'];

function creerAnomaliesTrafic({ stockage, config, diffuser = () => {}, journal = () => {}, espacesDe = null }) {
  const db = stockage.db;
  const fichier = path.join(path.dirname(config.fichierBase), 'anomalies-trafic.json');
  let d = {};
  try { d = lireJson(fichier); } catch { /* premier démarrage : pas encore de fichier */ }

  const etat = {
    reglages: {
      actif: true,
      seuilAbsolu: SEUIL_ABSOLU_DEFAUT,
      plancher: PLANCHER_DEFAUT,
      facteurSurveillance: FACTEUR_SURVEILLANCE_DEFAUT,
      facteurCritique: FACTEUR_CRITIQUE_DEFAUT,
      ...(d.reglages || {}),
      // Surclassements par espace (DPS/PCS, voir secours.js) : code -> réglages partiels. Cohérent avec le principe
      // déjà en place ailleurs dans le projet (chaque espace autonome sur ses propres options, voir OPTIONS dans
      // secours.js) : un espace qui a un parc radio différent de la carte principale peut avoir des seuils différents,
      // sans toucher au réglage global. Un champ absent d'un surclassement retombe sur le réglage global ci-dessus.
      parEspace: (d.reglages && d.reglages.parEspace) || {},
    },
    baseline: d.baseline || {}, // num -> { ewma: paquets/min moyen, ech: nb de minutes prises en compte }
    journal: Array.isArray(d.journal) ? d.journal.slice(-JOURNAL_MAX) : [], // [{ id, num, nom, espace, niveau, valeur, seuil, heure, accusePar, heureAccuse }]
    enAlerte: {}, // num -> niveau courant ('surveillance'|'critique'), pour ne déclencher qu'au changement d'état
  };
  let prochainId = 1 + etat.journal.reduce((m, a) => Math.max(m, a.id || 0), 0);

  // Correspondance nœud -> espace, reconstruite au plus toutes les CACHE_ESPACES_MS : chaque espace est un fichier
  // SQLite séparé (voir secours.js), la lister à chaque minute serait un gaspillage pour une attribution qui ne
  // change presque jamais. espacesDe() attendu : () => [{ code, nom, noeuds: [num, …] }, …]
  let capEspaces = { heure: 0, parNoeud: new Map() };
  function espaceDuNoeud(num) {
    if (!espacesDe) return null;
    if (Date.now() - capEspaces.heure > CACHE_ESPACES_MS) {
      const parNoeud = new Map();
      try { for (const e of espacesDe() || []) for (const n of e.noeuds || []) parNoeud.set(n >>> 0, { code: e.code, nom: e.nom }); }
      catch (err) { journal('[Anomalies trafic] correspondance espaces :', err.message); }
      capEspaces = { heure: Date.now(), parNoeud };
    }
    return capEspaces.parNoeud.get(num) || null;
  }
  // Réglages effectifs pour un nœud : global, surclassé champ par champ par l'espace auquel il est attribué (s'il y en a un)
  function reglagesEffectifs(num) {
    const e = espaceDuNoeud(num);
    const surclassement = e && etat.reglages.parEspace[e.code];
    return surclassement ? { ...etat.reglages, ...surclassement } : etat.reglages;
  }

  const idNoeud = (num) => '!' + (num >>> 0).toString(16).padStart(8, '0');
  const requeteCompte = db.prepare('SELECT de AS num, COUNT(*) AS n FROM paquets WHERE heure >= ? GROUP BY de');
  const requeteNom = db.prepare('SELECT nom_long, nom_court FROM noeuds WHERE num = ?');
  const nomNoeud = (num) => { const n = requeteNom.get(num); return (n && (n.nom_long || n.nom_court)) || idNoeud(num); };

  // Écriture différée et regroupée : la moyenne mobile change à chaque minute, inutile de réécrire le fichier
  // à chaque tick si plusieurs changements arrivent d'affilée (plusieurs nœuds qui décrochent en même temps, etc.)
  let sauvegardeProgrammee = null;
  function sauver() {
    if (sauvegardeProgrammee) return;
    sauvegardeProgrammee = setTimeout(() => {
      sauvegardeProgrammee = null;
      try {
        ecrireSur(fichier, JSON.stringify({ reglages: etat.reglages, baseline: etat.baseline, journal: etat.journal.slice(-JOURNAL_MAX) }));
      } catch (e) { journal('[Anomalies trafic] enregistrement impossible :', e.message); }
    }, 5000);
    sauvegardeProgrammee.unref();
  }

  // Seuils applicables à un nœud donné : relatifs à sa propre moyenne s'il a assez d'historique, sinon absolus.
  // r peut être le réglage global ou celui, déjà fusionné, de l'espace auquel ce nœud appartient (voir reglagesEffectifs)
  function seuils(num, r) {
    const b = etat.baseline[num];
    const rapport = r.facteurCritique / r.facteurSurveillance;
    if (!b || b.ech < ECHANTILLONS_MIN) {
      return { surveillance: r.seuilAbsolu, critique: Math.round(r.seuilAbsolu * rapport), origine: 'absolu' };
    }
    return {
      surveillance: Math.max(r.plancher, Math.round(b.ewma * r.facteurSurveillance)),
      critique: Math.max(Math.round(r.plancher * rapport), Math.round(b.ewma * r.facteurCritique)),
      origine: 'historique',
    };
  }

  function analyserMinute() {
    if (!etat.reglages.actif) return;
    const depuis = Date.now() - DUREE_FENETRE;
    const compte = requeteCompte.all(depuis);
    const vus = new Set();
    let changement = false;

    for (const { num, n } of compte) {
      vus.add(num);
      const r = reglagesEffectifs(num);
      if (!r.actif) {
        // Espace qui a désactivé la détection pour son propre parc de nœuds : on éteint un badge déjà affiché
        // (sinon il resterait affiché indéfiniment), mais on ne touche pas à la moyenne pendant que c'est coupé
        if (etat.enAlerte[num]) { delete etat.enAlerte[num]; changement = true; diffuser({ genre: 'anomalie-trafic', num, id: idNoeud(num), niveau: null }); }
        continue;
      }
      const s = seuils(num, r);
      const niveau = n >= s.critique ? 'critique' : n >= s.surveillance ? 'surveillance' : null;

      if (niveau) {
        if (etat.enAlerte[num] !== niveau) {
          const e = espaceDuNoeud(num);
          const a = { id: prochainId++, num, nom: nomNoeud(num), espace: e ? e.code : null, niveau, valeur: n, seuil: niveau === 'critique' ? s.critique : s.surveillance, heure: Date.now(), accusePar: null, heureAccuse: null };
          etat.journal.push(a);
          if (etat.journal.length > JOURNAL_MAX) etat.journal.splice(0, etat.journal.length - JOURNAL_MAX);
          etat.enAlerte[num] = niveau;
          changement = true;
          diffuser({ genre: 'anomalie-trafic', num, id: idNoeud(num), niveau, valeur: n, seuil: a.seuil });
        }
        // Tant qu'un nœud est en anomalie, on ne mélange pas ce débit à sa moyenne de référence : sinon la
        // référence grimpe avec le pic et l'alerte s'éteint toute seule sans que rien n'ait changé.
        continue;
      }

      if (etat.enAlerte[num]) {
        delete etat.enAlerte[num];
        changement = true;
        diffuser({ genre: 'anomalie-trafic', num, id: idNoeud(num), niveau: null }); // retour à la normale : enlève le badge
      }
      const b = etat.baseline[num] || { ewma: n, ech: 0 };
      b.ewma = b.ech === 0 ? n : b.ewma + ALPHA * (n - b.ewma);
      b.ech = Math.min(b.ech + 1, ECH_PLAFOND);
      etat.baseline[num] = b;
    }

    // Nœud connu mais silencieux cette minute : compte pour 0 dans sa moyenne. Sans ça, un nœud qui s'éteint
    // garderait indéfiniment une moyenne haute et ne serait jamais détecté comme anormal à son redémarrage.
    for (const cle of Object.keys(etat.baseline)) {
      const num = Number(cle);
      if (vus.has(num) || etat.enAlerte[num]) continue;
      const b = etat.baseline[cle];
      b.ewma = b.ewma + ALPHA * (0 - b.ewma);
      b.ech = Math.min(b.ech + 1, ECH_PLAFOND);
    }

    if (changement || compte.length) sauver();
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
  // nœuds de cet espace (pour la vue autonome d'un responsable DPS/PCS, voir server.js).
  function enAlerteActuel({ espace = null } = {}) {
    return Object.entries(etat.enAlerte)
      .map(([num, niveau]) => ({ num: Number(num), id: idNoeud(Number(num)), niveau }))
      .filter((x) => !espace || (espaceDuNoeud(x.num) || {}).code === espace);
  }

  function listeJournal({ depuis = 0, nonAcquittees = false, espace = null } = {}) {
    return etat.journal
      .filter((a) => a.heure >= depuis && (!nonAcquittees || !a.accusePar) && (!espace || a.espace === espace))
      .slice(-200)
      .reverse();
  }

  function acquitter(id, par) {
    const a = etat.journal.find((x) => x.id === Number(id));
    if (!a) throw new Error('Alerte inconnue (déjà purgée ?)');
    if (!a.accusePar) { a.accusePar = par; a.heureAccuse = Date.now(); sauver(); }
    return a;
  }

  // Validation commune aux réglages globaux et à un surclassement d'espace (b peut être partiel dans les deux cas :
  // seuls les champs présents sont validés et appliqués, fusionnés sur base)
  function validerChamps(b, base) {
    const r = { ...base };
    if (b.actif !== undefined) r.actif = !!b.actif;
    if (b.seuilAbsolu !== undefined) r.seuilAbsolu = Math.max(1, Math.min(100000, Math.round(Number(b.seuilAbsolu)) || SEUIL_ABSOLU_DEFAUT));
    if (b.plancher !== undefined) r.plancher = Math.max(1, Math.min(10000, Math.round(Number(b.plancher)) || PLANCHER_DEFAUT));
    if (b.facteurSurveillance !== undefined) r.facteurSurveillance = Math.max(1.5, Math.min(50, Number(b.facteurSurveillance) || FACTEUR_SURVEILLANCE_DEFAUT));
    if (b.facteurCritique !== undefined) r.facteurCritique = Math.max(r.facteurSurveillance || FACTEUR_SURVEILLANCE_DEFAUT, Math.min(100, Number(b.facteurCritique) || FACTEUR_CRITIQUE_DEFAUT));
    return r;
  }

  function enregistrerReglages(b) {
    const { parEspace } = etat.reglages;
    etat.reglages = { ...validerChamps(b, etat.reglages), parEspace };
    sauver();
    return { ...etat.reglages };
  }

  // Surclassement d'un espace DPS/PCS (voir secours.js) : seuls les champs fournis sont gardés, le reste retombe
  // sur le réglage global au moment de l'analyse (reglagesEffectifs), pas figé ici — un changement du réglage
  // global s'applique donc aussi aux espaces qui n'ont pas surclassé ce champ.
  function enregistrerReglagesEspace(code, b) {
    if (!code) throw new Error('Code d’espace requis');
    const champsFournis = Object.fromEntries(CHAMPS_REGLAGE.filter((c) => b[c] !== undefined).map((c) => [c, b[c]]));
    const validees = validerChamps(champsFournis, etat.reglages);
    const surclassement = Object.fromEntries(CHAMPS_REGLAGE.filter((c) => champsFournis[c] !== undefined).map((c) => [c, validees[c]]));
    etat.reglages = { ...etat.reglages, parEspace: { ...etat.reglages.parEspace, [code]: surclassement } };
    sauver();
    return { ...surclassement };
  }

  function supprimerReglagesEspace(code) {
    const parEspace = { ...etat.reglages.parEspace };
    delete parEspace[code];
    etat.reglages = { ...etat.reglages, parEspace };
    sauver();
  }

  function reglagesEspace(code) {
    return { ...(etat.reglages.parEspace[code] || {}) };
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
    arreter: () => clearInterval(minuteur),
  };
}

module.exports = { creerAnomaliesTrafic };

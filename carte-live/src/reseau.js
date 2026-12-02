'use strict';
// Logique réseau : intégration des paquets, déduction des liens RF, état des nœuds et alertes

const { idNoeud } = require('./decodeur');
const signature = require('./signature');
const { porteePlausibleKm } = require('./portee-presets');
const { estimerAutonomie } = require('./autonomie');

const ROLES_INFRA = new Set(['ROUTER', 'ROUTER_LATE', 'REPEATER', 'ROUTER_CLIENT', 'CLIENT_BASE']);
const NOEUD_INCONNU = 0xffffffff;

const ROLES_FR = {
  CLIENT: 'Client',
  CLIENT_MUTE: 'Client muet',
  CLIENT_HIDDEN: 'Client caché',
  CLIENT_BASE: 'Client base',
  ROUTER: 'Routeur',
  ROUTER_LATE: 'Routeur tardif',
  ROUTER_CLIENT: 'Routeur-client',
  REPEATER: 'Répéteur',
  TRACKER: 'Traceur',
  SENSOR: 'Capteur',
  TAK: 'TAK',
  TAK_TRACKER: 'Traceur TAK',
  LOST_AND_FOUND: 'Objet perdu',
};

function distanceKm(a, b) {
  if (a.lat == null || b.lat == null) return null;
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

// Preset LoRa par défaut si le serveur ne fournit pas de fonction (ex. ancien test) : au choix le plus répandu
function creerReseau(stockage, config, presetActuel = () => config.reseauPreset || 'LONG_FAST', installations = null) {
  const { q } = stockage;
  const s = config.seuils;
  // Nœud exempté de l'alerte « batterie faible » (fiche d'installation, réglage par nœud) : un nœud qui mesure sa
  // tension via un capteur externe (INA3221…) au lieu de l'ADC interne remonte une valeur dans le même champ de
  // télémétrie, mais ce n'est pas une tension de pile Li-ion : le seuil global n'a alors aucun sens pour lui.
  const sansAlerteBatterie = (num) => { try { return !!installations && installations.sansAlerteBatterie(num); } catch { return false; } };
  const alertesActives = new Map(); // clé -> alerte (avec date de début)
  // Canaux dont la clé est absente ou celle par défaut (« AQ== »/« 1PG7OiApB1nwvP+rz05pAQ== ») : visibles sans
  // compte, cohérent avec canauxPublicsMt() côté server.js (même définition, reprise ici pour que la même règle
  // protège aussi la diffusion WebSocket live, pas seulement les routes REST — voir vueTrame ci-dessous, I1).
  const canauxPublics = new Set((config.canaux || []).filter((c) => !c.cle || c.cle === 'AQ==' || c.cle === '1PG7OiApB1nwvP+rz05pAQ==').map((c) => c.nom));

  function estSurveille(n) {
    if (!n) return false;
    if (ROLES_INFRA.has(n.role) || n.est_passerelle) return true;
    return config.noeudsSurveilles.some((x) => x === n.id || x === n.nom_court || x === n.nom_long);
  }

  // Borne de vraisemblance d'une liaison directe : la plus généreuse entre le réglage de l'administrateur
  // (LIEN_DISTANCE_MAX_KM, pensé pour la taille du réseau) et la portée plausible du preset LoRa réellement
  // utilisé — pour qu'une vraie liaison longue portée sur un preset lent ne soit jamais signalée à tort faute
  // d'avoir relevé le réglage. Au-delà, la liaison est gardée (voir portee-presets.js) mais signalée « suspecte »
  // à l'affichage : elle reste utile (un vrai DX exceptionnel, une position de nœud imprécise…) mais le cas le
  // plus probable, à cette distance, est un pont MQTT communautaire qui réémet localement en LoRa un paquet
  // reçu depuis un réseau lointain.
  function borneVraisemblance() {
    return Math.max(config.lienDistanceMaxKm || 120, porteePlausibleKm(presetActuel()));
  }

  // Distance réelle entre deux nœuds et verdict de vraisemblance pour une liaison directe déduite entre eux
  // (position de l'un des deux inconnue : on ne peut rien évaluer, la liaison n'est jamais marquée suspecte).
  function evaluerLien(a, b) {
    const na = q.noeud.get(a), nb = q.noeud.get(b);
    if (!na || !nb || na.lat == null || nb.lat == null) return { distanceKm: null, suspect: false };
    const d = distanceKm(na, nb);
    return { distanceKm: d, suspect: d > borneVraisemblance() };
  }

  function lier(a, b, source, snr, rssi, heure) {
    if (a == null || b == null || a === b || a === NOEUD_INCONNU || b === NOEUD_INCONNU) return;
    const { distanceKm: d, suspect } = evaluerLien(a, b);
    stockage.assurerNoeud(a, heure);
    stockage.assurerNoeud(b, heure);
    q.lien.run({ a, b, source, snr: snr ?? null, rssi: rssi ?? null, heure, distanceKm: d, suspect: suspect ? 1 : 0 });
  }

  // Index des nœuds positionnés par dernier octet de leur numéro (le seul connu d'un relais, champ relay_node) :
  // relu au plus toutes les 60 s. Avant, chaque paquet relayé relisait toute la table des nœuds (plus de 100 ms
  // avec le flux msh/EU_868 entier, et la carte se figeait quand plusieurs paquets arrivaient d'affilée).
  const qPositionnes = stockage.db.prepare('SELECT num, lat, lon FROM noeuds WHERE lat IS NOT NULL AND lon IS NOT NULL');
  let indexOctets = null, heureIndex = 0;
  function noeudsParOctet(octet) {
    if (!indexOctets || Date.now() - heureIndex > 60000) {
      indexOctets = new Map();
      for (const n of qPositionnes.all()) { const k = n.num & 0xff; const l = indexOctets.get(k); if (l) l.push(n); else indexOctets.set(k, [n]); }
      heureIndex = Date.now();
    }
    return indexOctets.get(octet & 0xff) || [];
  }

  // Retrouve le nœud relais à partir du dernier octet de son identifiant
  function trouverRelais(octet, exclure, passerelle) {
    // Seul le dernier octet de l'identifiant du relais est connu : on ne retient qu'un candidat
    // situé à portée radio plausible de la passerelle, et sans ambiguïté.
    const gw = q.noeud.get(passerelle);
    if (!gw || gw.lat == null) return null; // passerelle sans position : impossible de vérifier, on s'abstient
    const proches = noeudsParOctet(octet)
      .filter((c) => !exclure.includes(c.num))
      .map((c) => ({ num: c.num, d: distanceKm(c, gw) }))
      .filter((c) => c.d <= config.lienDistanceMaxKm)
      .sort((x, y) => x.d - y.d);
    if (proches.length === 0) return null;
    // Deux candidats à portée et à distance comparable : ambigu, on s'abstient
    if (proches.length > 1 && proches[1].d < proches[0].d * 1.5) return null;
    return proches[0].num;
  }

  /** Intègre un événement décodé. Retourne l'événement enrichi à diffuser (ou null). */
  function integrer(evt) {
    const maintenant = Date.now();

    if (evt.genre === 'statut') {
      // correction (sécurité I5) : evt.etat vaut maintenant null pour tout sujet /2/stat/* qui n'annonce pas
      // littéralement « online » ou « offline » (voir decodeur.js) — on ignore ces cas plutôt que de créer quand
      // même un nœud « passerelle » permanent pour n'importe quel identifiant forgé dans le sujet MQTT.
      if (evt.num == null || !evt.etat) return null;
      stockage.assurerNoeud(evt.num, maintenant);
      q.etatPasserelle.run(evt.etat, maintenant, evt.num);
      return { genre: 'statut', num: evt.num, etat: evt.etat };
    }
    if (evt.genre !== 'paquet') return null;

    const heure = maintenant;
    let sortie = null;

    // Signature XEdDSA (2.8) : vérifiée avec la clé de l'expéditeur. Une fiche NodeInfo signée porte sa propre clé,
    // acceptée seulement si le numéro en découle (CRC32, règle du firmware) ; sinon la clé connue de la carte.
    if (evt.aVerifier) {
      const v = evt.aVerifier;
      if (v.malformee) evt.signature = -1;
      else {
        let cle = null;
        if (evt.utilisateur && evt.utilisateur.cle && signature.numDeCle(evt.utilisateur.cle) === (evt.de >>> 0)) cle = evt.utilisateur.cle;
        if (!cle) { const n = q.noeud.get(evt.de); cle = n && n.cle_publique; }
        evt.signature = cle ? (signature.verifier(cle, v.msg, v.sig) ? 2 : -1) : 1;
      }
    }

    stockage.transaction(() => {
      stockage.assurerNoeud(evt.de, heure);
      q.vu.run({ num: evt.de, heure, sauts: evt.sauts, snr: evt.sauts === 0 ? evt.snr : null, rssi: evt.sauts === 0 ? evt.rssi : null });

      const gw = evt.numPasserelle;
      if (gw != null) {
        stockage.assurerNoeud(gw, heure);
        q.passerelle.run(heure, gw);
        q.vu.run({ num: gw, heure, sauts: null, snr: null, rssi: null });
      }

      // evt.reserve : message revenu à un espace Secours (ses nœuds, son canal réservé) : la carte n'en garde pas le texte
      const garderTexte = evt.port === 'texte' && !evt.reserve && (config.canauxTexte.length === 0 || config.canauxTexte.includes(evt.canal));
      const r = q.insererPaquet.get({
        idPaquet: evt.idPaquet,
        de: evt.de,
        vers: evt.vers,
        canal: evt.canal || evt.canalTopic,
        port: evt.port,
        nomPort: evt.nomPort,
        portnum: evt.portnum,
        heure,
        hopDepart: evt.hopDepart,
        hopRestant: evt.hopRestant,
        sauts: evt.sauts,
        dechiffre: evt.dechiffre ? 1 : 0,
        resume: evt.port === 'texte' ? 'Message texte' : evt.resume,
        texte: garderTexte ? evt.texte : null,
        taille: evt.taille ?? null,
        viaMqtt: evt.viaMqtt ? 1 : 0,
        contenu: evt.contenu ? JSON.stringify(evt.contenu) : null,
        pki: evt.pki ? 1 : 0,
        signe: evt.signe ? 1 : 0,
        signature: evt.signature ?? null,
      });
      const premiereReception = r.nb_receptions === 1;

      // Liens radio déduits de la réception par la passerelle
      let relaisNum = null;
      if (gw != null && gw !== evt.de && !evt.viaMqtt) {
        if (evt.sauts === 0) {
          lier(evt.de, gw, 'rf', evt.snr, evt.rssi, heure);
        } else if (evt.relais != null) {
          relaisNum = trouverRelais(evt.relais, [evt.de, gw], gw);
          if (relaisNum != null) lier(relaisNum, gw, 'rf', evt.snr, evt.rssi, heure);
        }
      }
      if (gw != null) {
        const dernierEmetteur = relaisNum != null ? relaisNum : evt.sauts === 0 && gw !== evt.de ? evt.de : null;
        q.reception.run(r.rowid, gw, heure, evt.snr, evt.rssi, evt.sauts, evt.relais, dernierEmetteur, evt.sujet ? `${evt.sujet} · ${evt.canalTopic || ''}` : null);
      }

      // Contenu applicatif (une seule fois par paquet)
      if (premiereReception) {
        if (evt.utilisateur) {
          q.infos.run({ num: evt.de, ...evt.utilisateur, firmware: null, preset: null });
          q.licencie.run(evt.utilisateur.licencie ? 1 : 0, evt.de);
          if (evt.utilisateur.cle) q.clePublique.run(evt.utilisateur.cle, evt.de, evt.utilisateur.cle);
        }
        if (evt.rapportCarte) {
          const m = evt.rapportCarte;
          q.infos.run({ num: evt.de, nomLong: m.nomLong, nomCourt: m.nomCourt, materiel: m.materiel, role: m.role, firmware: m.firmware, preset: m.preset });
          if (m.lat != null) {
            q.position.run({ num: evt.de, lat: m.lat, lon: m.lon, alt: m.alt, precision: m.precision, heure });
          }
        }
        if (evt.position && evt.position.lat != null) {
          const p = evt.position;
          suivreGps(evt.de, p, heure);
          q.position.run({ num: evt.de, lat: p.lat, lon: p.lon, alt: p.alt, precision: p.precision, heure });
          const der = q.derniereHistoPosition.get(evt.de);
          if (!der || Math.abs(der.lat - p.lat) > 1e-4 || Math.abs(der.lon - p.lon) > 1e-4) q.histoPosition.run(evt.de, heure, p.lat, p.lon, p.alt);
        }
        if (evt.telemetrie || evt.environnement) {
          const t = evt.telemetrie || {};
          const e = evt.environnement || {};
          if (evt.telemetrie) q.telemetrie.run({ num: evt.de, heure, batterie: t.batterie ?? null, tension: t.tension ?? null, canal: t.canal ?? null, emission: t.emission ?? null, uptime: t.uptime ?? null });
          if (evt.environnement) q.environnement.run({ num: evt.de, temperature: e.temperature ?? null, humidite: e.humidite ?? null, pression: e.pression ?? null });
          q.histoTelemetrie.run({ num: evt.de, heure, batterie: t.batterie ?? null, tension: t.tension ?? null, canal: t.canal ?? null, emission: t.emission ?? null, temperature: e.temperature ?? null, humidite: e.humidite ?? null, pression: e.pression ?? null, uptime: t.uptime ?? null });
        }
        if (evt.statsLocales) q.statsLocales.run(JSON.stringify(evt.statsLocales), evt.de);
        if (evt.voisinage) {
          const centre = evt.voisinage.noeud || evt.de;
          for (const v of evt.voisinage.voisins) lier(v.num, centre, 'voisinage', v.snr, null, heure);
        }
        if (evt.traceroute && evt.requeteId) {
          // Réponse de traceroute : de = destination, vers = demandeur
          const t = evt.traceroute;
          const aller = [evt.vers, ...t.aller, evt.de];
          aller.slice(1).forEach((b, i) => lier(aller[i], b, 'traceroute', t.snrAller[i] > -32 ? t.snrAller[i] : null, null, heure));
          if (t.retour.length || t.snrRetour.length) {
            const retour = [evt.de, ...t.retour, evt.vers];
            retour.slice(1).forEach((b, i) => lier(retour[i], b, 'traceroute', t.snrRetour[i] > -32 ? t.snrRetour[i] : null, null, heure));
          }
        }
      }

      sortie = {
        genre: 'paquet',
        idPaquet: evt.idPaquet,
        de: evt.de,
        vers: evt.diffusion ? null : evt.vers,
        passerelle: gw,
        relais: relaisNum,
        sauts: evt.sauts,
        snr: evt.snr,
        rssi: evt.rssi,
        canal: evt.canal || evt.canalTopic,
        port: evt.port,
        nomPort: evt.nomPort,
        resume: evt.port === 'texte' ? 'Message texte' : evt.resume,
        texte: garderTexte ? evt.texte : undefined,
        premiere: premiereReception,
        heure,
      };
    })();

    return sortie;
  }

  function statut(n, maintenant) {
    const age = maintenant - (n.dernier_vu || 0);
    if (age < s.actifMinutes * 60000) return 'actif';
    if (age < s.inactifHeures * 3600000) return 'recent';
    return 'inactif';
  }

  function arrondir(v, dec) {
    if (v == null || dec < 0) return v;
    const f = 10 ** dec;
    return Math.round(v * f) / f;
  }

  /** Vue d'un nœud (publique ou admin) */
  /** Trame vue par le public : coordonnées arrondies comme sur la carte (sauf relais et passerelles) */
  function vueTrame(t, admin) {
    if (admin || !t) return t;
    const dec = config.precisionPublique;
    let r = t;
    if (dec >= 0 && (t.port === 'position' || t.port === 'mapreport') && !estSurveille(q.noeud.get(t.de))) {
      r = { ...r };
      if (typeof r.resume === 'string') {
        r.resume = r.resume.replace(/^(-?\d+\.\d+), (-?\d+\.\d+)/, (_, a, b) => `${arrondir(+a, dec).toFixed(dec)}, ${arrondir(+b, dec).toFixed(dec)}`);
      }
      if (r.contenu) {
        const brut = typeof r.contenu === 'string';
        let c;
        try { c = brut ? JSON.parse(r.contenu) : { ...r.contenu }; } catch { return { ...r, contenu: null }; }
        for (const k of ['latitudeI', 'longitudeI']) if (c[k] != null) c[k] = Math.round(arrondir(c[k] / 1e7, dec) * 1e7);
        for (const k of ['latitude', 'longitude', 'lat', 'lon']) if (typeof c[k] === 'number') c[k] = arrondir(c[k], dec);
        r.contenu = brut ? JSON.stringify(c) : c;
      }
    }
    // correction (sécurité I1) : ce qui précède ne fait qu'arrondir une position publique (réglage
    // precisionPublique) — ça ne protège en rien un paquet qui n'a simplement rien à faire devant un visiteur
    // sans compte. Un waypoint (position exacte + nom + description en texte libre) ou n'importe quel paquet posé
    // sur un canal dont la clé n'est pas la clé par défaut ne doit montrer ni résumé ni contenu structuré, quel
    // que soit le réglage de précision ci-dessus : un nom de canal privé ou un point posé par une équipe
    // d'intervention sur son propre canal chiffré n'ont pas vocation à être lisibles sans compte.
    if (t.port === 'waypoint' || !canauxPublics.has(t.canal)) {
      if (r === t) r = { ...r };
      if (typeof r.resume === 'string') r.resume = '(canal non public)';
      r.contenu = null;
    }
    return r;
  }

  function vueNoeud(n, admin, maintenant = Date.now()) {
    const infra = estSurveille(n);
    const dec = admin || infra ? -1 : config.precisionPublique;
    return {
      num: n.num,
      id: n.id || idNoeud(n.num),
      nomLong: n.nom_long,
      nomCourt: n.nom_court,
      materiel: n.materiel,
      role: n.role,
      roleFr: ROLES_FR[n.role] || n.role || 'Inconnu',
      firmware: n.firmware,
      preset: n.preset,
      licencie: !!n.licencie,
      aCle: !!n.cle_publique, // clé publique annoncée (firmware 2.5 et plus) : messages directs chiffrés possibles
      lat: arrondir(n.lat, dec),
      lon: arrondir(n.lon, dec),
      alt: n.alt,
      precision: n.precision_bits || null, // bits de précision annoncés (32 = exacte, 10 à 19 = position volontairement floutée)
      heurePosition: n.heure_position,
      premierVu: n.premier_vu,
      dernierVu: n.dernier_vu,
      batterie: n.batterie,
      tension: n.tension,
      canal: n.canal,
      emission: n.emission,
      uptime: n.uptime,
      heureTelemetrie: n.heure_telemetrie,
      temperature: n.temperature,
      humidite: n.humidite,
      pression: n.pression,
      sautsMin: n.sauts_min,
      sautsDernier: n.sauts_dernier,
      snr: n.snr_dernier,
      rssi: n.rssi_dernier,
      passerelle: !!n.est_passerelle,
      etatPasserelle: n.etat_passerelle,
      dernierVuPasserelle: n.dernier_vu_passerelle,
      statsLocales: n.stats_locales ? JSON.parse(n.stats_locales) : null,
      infrastructure: infra,
      statut: statut(n, maintenant),
    };
  }

  // ---- GPS figé : le nœud continue d'envoyer sa position, mais la mesure GPS qu'il annonce est ancienne -------
  // (GPS qui a perdu le signal, antenne débranchée, module en panne). Un relais à position fixe, qui n'a jamais
  // bougé, n'est pas concerné : sa position est réglée à la main.
  const gps = new Map(); // num -> { fix, recu, sats, figes, lat, lon }
  const FIGE_MS = 30 * 60000;
  // correction (sécurité/robustesse mineure) : rien ne retirait jamais une entrée de cette Map, même pour un
  // nœud renuméroté (firmware 2.8) ou qui a disparu depuis longtemps — fuite mémoire lente mais illimitée sur
  // une carte restée en service des mois. Purge peu coûteuse, au rythme de la rétention déjà configurée.
  setInterval(() => {
    const limite = Date.now() - config.retentionJours * 86400000;
    for (const [num, g] of gps) if (g.recu < limite) gps.delete(num);
  }, 6 * 3600000).unref();
  function suivreGps(num, p, heure) {
    if (!p.heureFix) return;
    const g = gps.get(num) || { figes: 0 };
    if (g.recu && heure - g.recu < 20000) return; // même paquet par plusieurs passerelles
    const ecart = heure - p.heureFix;
    g.figes = ecart > FIGE_MS && (g.fix == null || p.heureFix <= g.fix + 60000) ? g.figes + 1 : 0;
    Object.assign(g, { fix: p.heureFix, recu: heure, sats: p.sats, lat: p.lat, lon: p.lon });
    gps.set(num, g);
  }
  function gpsFiges() {
    const maintenant = Date.now(), sortie = [];
    for (const [num, g] of gps) {
      if (g.figes < 2 || maintenant - g.recu > 6 * 3600000) continue;
      const n = q.noeud.get(num);
      if (!n) continue;
      const infra = ['ROUTER', 'ROUTER_LATE', 'REPEATER', 'CLIENT_BASE', 'ROUTER_CLIENT'].includes(n.role);
      // A-t-il déjà bougé ? (plusieurs positions distinctes en 30 jours)
      let bouge = false;
      try { bouge = q.histoPositionsNoeud.all(num, maintenant - 30 * 86400000).length > 1; } catch { /* ancienne base */ }
      if (infra && !bouge) continue; // position fixe réglée à la main
      sortie.push({ num, nom: n.nom_long || n.nom_court || n.id, role: n.role, fix: g.fix, recu: g.recu, sats: g.sats, envois: g.figes });
    }
    return sortie;
  }
  // Seulement les colonnes utiles aux alertes : lire toute la fiche de milliers de nœuds coûtait des centaines de ms
  const qAlertes = stockage.db.prepare(`SELECT num, id, nom_long, nom_court, role, est_passerelle, etat_passerelle, dernier_vu, dernier_vu_passerelle,
      heure_telemetrie, batterie, tension, canal, emission FROM noeuds`);
  function calculerAlertes() {
    const maintenant = Date.now();
    const nouvelles = new Map();
    const ajouter = (cle, a) => {
      const ancienne = alertesActives.get(cle);
      nouvelles.set(cle, { cle, depuis: ancienne ? ancienne.depuis : maintenant, ...a });
    };
    const figes = new Set(gpsFiges().map((x) => x.num));
    for (const n of qAlertes.all()) {
      const nom = n.nom_long || n.nom_court || n.id;
      const surveille = estSurveille(n);
      const ageMin = (maintenant - (n.dernier_vu || 0)) / 60000;
      const telemRecente = n.heure_telemetrie && maintenant - n.heure_telemetrie < 24 * 3600000;

      if (surveille && ageMin > s.muetMinutes) {
        ajouter('muet:' + n.num, {
          num: n.num, type: 'muet', niveau: 'critique', nom,
          message: `${nom} n'a pas été entendu depuis ${formaterDuree(ageMin)}`,
        });
      }
      const gf = gps.get(n.num);
      if (gf && figes.has(n.num)) {
        ajouter('gps:' + n.num, {
          num: n.num, type: 'gps', niveau: 'attention', nom,
          message: `${nom} : GPS figé, il renvoie une position mesurée il y a ${formaterDuree((maintenant - gf.fix) / 60000)}${gf.sats != null ? ` (${gf.sats} satellite${gf.sats > 1 ? 's' : ''})` : ''}`,
        });
      }
      // Passerelle muette : toujours entendue en radio, mais elle ne remonte plus rien au broker depuis un moment
      // (coupure internet ou Wi-Fi sur le site, MQTT désactivé…) ; si elle n'est plus entendue du tout, l'alerte
      // « muet » ci-dessus s'en charge
      const silenceMin = n.dernier_vu_passerelle ? (maintenant - n.dernier_vu_passerelle) / 60000 : null;
      if (n.est_passerelle && n.etat_passerelle !== 'offline' && silenceMin != null && silenceMin > s.muetMinutes && silenceMin < 7 * 1440 && ageMin <= s.muetMinutes) {
        ajouter('mqtt-muet:' + n.num, {
          num: n.num, type: 'passerelle', niveau: 'attention', nom,
          message: `Passerelle ${nom} : plus rien remonté au broker depuis ${formaterDuree(silenceMin)} (toujours entendue en radio : internet ou Wi-Fi du site ?)`,
        });
      }
      if (n.est_passerelle && n.etat_passerelle === 'offline') {
        ajouter('mqtt:' + n.num, {
          num: n.num, type: 'passerelle', niveau: 'attention', nom,
          message: `Passerelle ${nom} déconnectée du broker MQTT`,
        });
      }
      if (telemRecente) {
        const surBatterie = n.batterie == null || n.batterie <= 100;
        const sansAlerte = sansAlerteBatterie(n.num);
        if (!sansAlerte && surBatterie && ((n.tension > 0 && n.tension < s.tensionVolts) || (n.batterie > 0 && n.batterie <= s.batteriePourcent))) {
          const critique = n.tension > 0 && n.tension < s.tensionVolts - 0.2;
          ajouter('batterie:' + n.num, {
            num: n.num, type: 'batterie', niveau: critique ? 'critique' : 'attention', nom,
            message: `Batterie faible sur ${nom} : ${n.tension ? n.tension.toFixed(2) + ' V' : ''}${n.batterie != null ? ' (' + n.batterie + ' %)' : ''}`,
          });
        }
        // Charge solaire insuffisante : même mesure de tension que ci-dessus, donc sans objet si l'alerte
        // batterie est désactivée pour ce nœud (capteur externe)
        if (surveille && surBatterie && !sansAlerte) {
          const t = q.tension24h.get(n.num, maintenant - 24 * 3600000);
          if (t && t.nb >= 6 && t.max < s.chargeSolaireVolts) {
            ajouter('solaire:' + n.num, {
              num: n.num, type: 'solaire', niveau: 'attention', nom,
              message: `Charge solaire insuffisante sur ${nom} : maximum ${t.max.toFixed(2)} V sur 24 h`,
            });
          }
        }
        const recente2h = maintenant - n.heure_telemetrie < 2 * 3600000;
        if (recente2h && n.canal != null && n.canal >= s.canalPourcent) {
          const critique = n.canal >= s.canalCritiquePourcent;
          ajouter('canal:' + n.num, {
            num: n.num, type: 'canal', niveau: critique ? 'critique' : 'attention', nom,
            message: `Canal ${critique ? 'saturé' : 'chargé'} autour de ${nom} : ${n.canal.toFixed(1)} % d'occupation`,
          });
        }
        if (recente2h && n.emission != null && n.emission >= s.emissionPourcent) {
          ajouter('emission:' + n.num, {
            num: n.num, type: 'emission', niveau: 'attention', nom,
            message: `${nom} émet ${n.emission.toFixed(1)} % du temps (limite réglementaire 10 % en 869,4–869,65 MHz)`,
          });
        }
      }
    }
    alertesActives.clear();
    for (const [k, v] of nouvelles) alertesActives.set(k, v);
    const ordre = { critique: 0, attention: 1 };
    return [...alertesActives.values()].sort((a, b) => ordre[a.niveau] - ordre[b.niveau] || a.depuis - b.depuis);
  }

  // Statistiques calculées par la base (comptes, moyennes) au lieu de relire chaque nœud en JavaScript
  const qStats = stockage.db.prepare(`SELECT COUNT(*) AS noeuds,
      SUM(CASE WHEN dernier_vu >= @actif THEN 1 ELSE 0 END) AS actifs,
      SUM(CASE WHEN est_passerelle THEN 1 ELSE 0 END) AS passerelles,
      SUM(CASE WHEN est_passerelle AND COALESCE(etat_passerelle, '') <> 'offline' AND COALESCE(dernier_vu_passerelle, 0) > @muet THEN 1 ELSE 0 END) AS enLigne,
      AVG(CASE WHEN canal IS NOT NULL AND heure_telemetrie >= @canal THEN canal END) AS canalMoyen,
      MAX(CASE WHEN canal IS NOT NULL AND heure_telemetrie >= @canal THEN canal END) AS canalMax
    FROM noeuds`);
  const qNbLiens = stockage.db.prepare('SELECT COUNT(*) AS nb FROM liens WHERE dernier_vu >= ?');
  function statistiques() {
    const maintenant = Date.now();
    const r = qStats.get({ actif: maintenant - s.actifMinutes * 60000, muet: maintenant - s.muetMinutes * 60000, canal: maintenant - 2 * 3600000 });
    const parPort = {};
    for (const x of q.compteParPort.all(maintenant - 3600000)) parPort[x.port] = x.nb;
    return {
      noeuds: r.noeuds || 0,
      actifs: r.actifs || 0,
      passerelles: r.passerelles || 0,
      passerellesEnLigne: r.enLigne || 0,
      liens: qNbLiens.get(maintenant - 24 * 3600000).nb,
      paquetsMinute: Math.round((q.compteMinute.get(maintenant - 5 * 60000).nb / 5) * 10) / 10,
      paquetsHeure: Object.values(parPort).reduce((a, b) => a + b, 0),
      parPort,
      canalMoyen: r.canalMoyen != null ? Math.round(r.canalMoyen * 10) / 10 : null,
      canalMax: r.canalMax ?? null,
    };
  }

  // Nœuds modifiés depuis une heure donnée (mise à jour incrémentale de la carte : quelques nœuds au lieu de milliers).
  // Repère : l'horloge de modification « modifie » (heure serveur de la dernière écriture, tenue par déclencheur), et non
  // les heures des données (dernier_vu, heure_position…) : une synchronisation du module radio ou de MeshMonitor écrit
  // l'heure du module, une position annulée ou un nœud renuméroté ne changent aucune heure. Renvoie aussi les nœuds
  // supprimés depuis (purge, administrateur) pour qu'ils quittent la carte.
  const qDepuis = stockage.db.prepare('SELECT * FROM noeuds WHERE modifie >= ?');
  const qSupprimes = stockage.db.prepare('SELECT num FROM noeuds_supprimes WHERE heure >= ?');
  function noeudsDepuis(depuis, admin) {
    const maintenant = Date.now();
    const noeuds = qDepuis.all(depuis).map((n) => vueNoeud(n, admin, maintenant));
    const presents = new Set(noeuds.map((n) => n.num));
    return { noeuds, supprimes: qSupprimes.all(depuis).map((r) => r.num).filter((num) => !presents.has(num)) };
  }

  function liens(depuisMs) {
    return q.liens.all(Date.now() - depuisMs).map((l) => ({
      a: l.a, b: l.b, source: l.source, snr: l.snr, rssi: l.rssi, nb: l.nb, dernierVu: l.dernier_vu,
      distanceKm: l.distance_km, suspect: !!l.suspect,
    }));
  }

  function detailNoeud(num, admin) {
    const n = q.noeud.get(num);
    if (!n) return null;
    const maintenant = Date.now();
    const depuis = maintenant - config.retentionJours * 86400000;
    const tousLiens = q.liensNoeud.all(depuis, num, num);
    const totalObs = tousLiens.reduce((t, l) => t + l.nb, 0) || 1;
    const voisins = new Map();
    for (const l of tousLiens) {
      const autre = l.a === num ? l.b : l.a;
      const v = voisins.get(autre) || { num: autre, nb: 0, snrEntendu: null, snrEmis: null, sources: new Set(), dernierVu: 0 };
      v.nb += l.nb;
      v.sources.add(l.source);
      v.dernierVu = Math.max(v.dernierVu, l.dernier_vu);
      if (l.b === num) v.snrEntendu = l.snr; // num a entendu l'autre
      else v.snrEmis = l.snr; // l'autre a entendu num
      voisins.set(autre, v);
    }
    const listeVoisins = [...voisins.values()]
      .map((v) => {
        const o = q.noeud.get(v.num);
        return {
          ...v,
          sources: [...v.sources],
          part: Math.round((v.nb / totalObs) * 1000) / 10,
          nom: o ? o.nom_long || o.nom_court || o.id : idNoeud(v.num),
          distanceKm: o ? distanceKm(n, o) : null,
        };
      })
      .sort((a, b) => b.nb - a.nb);
    return {
      noeud: vueNoeud(n, admin, maintenant),
      voisins: listeVoisins,
      receptions: q.receptionsNoeud.all(num, depuis).map((r) => {
        const g = q.noeud.get(r.passerelle);
        return { ...r, nom: g ? g.nom_long || g.nom_court || g.id : idNoeud(r.passerelle) };
      }),
      telemetrie: q.histoTelemetrieNoeud.all(num, depuis),
      // Badge « autonomie restante » (voir autonomie.js) : seulement sur batterie (n.batterie > 100 = secteur,
      // jamais de compte à rebours dans ce cas) et seulement sur les derniers jours, pas toute la rétention.
      autonomie: n.batterie != null && n.batterie <= 100
        ? estimerAutonomie(q.histoTelemetrieNoeud.all(num, maintenant - 7 * 86400000).filter((t) => t.batterie != null), { maintenant })
        : { jours: null, fiable: false, motif: 'secteur' },
      trajet: admin || estSurveille(n) ? q.histoPositionsNoeud.all(num, depuis) : [],
      paquets: q.paquetsNoeud.all(num, 50).map((p) => vueTrame({ ...p, texte: admin ? p.texte : undefined }, admin)),
    };
  }

  // Nettoyage des données invalides déjà enregistrées : positions (0,0), et liens dont la distance (recalculée
  // avec les positions actuelles des nœuds, qui ont pu bouger ou être corrigées depuis) dépasse la vraisemblance.
  // Ces liens ne sont plus supprimés (une liaison invraisemblable reste une information utile, voir evaluerLien)
  // mais seulement marqués « suspects » ou remis à jour (un nœud renuméroté ou repositionné peut redevenir
  // plausible) pour que la carte les signale au lieu de les faire disparaître.
  function nettoyer() {
    const db = stockage.db;
    const pos = db.prepare('UPDATE noeuds SET lat = NULL, lon = NULL WHERE lat IS NOT NULL AND ABS(lat) < 1 AND ABS(lon) < 1').run().changes;
    db.prepare('DELETE FROM positions WHERE ABS(lat) < 1 AND ABS(lon) < 1').run();
    // Positions lues une seule fois (avant : deux lectures de nœud par lien, plus d'une seconde sur une grosse base)
    const positions = new Map(db.prepare('SELECT num, lat, lon FROM noeuds WHERE lat IS NOT NULL AND lon IS NOT NULL').raw(true).all().map((r) => [r[0], { lat: r[1], lon: r[2] }]));
    const borne = borneVraisemblance();
    const aMettreAJour = [];
    for (const [a, b, source, distanceActuelle, suspectActuel] of db.prepare('SELECT a, b, source, distance_km, suspect FROM liens').raw(true).iterate()) {
      const na = positions.get(a), nb = positions.get(b);
      if (!na || !nb) continue;
      const d = distanceKm(na, nb);
      const suspect = d > borne ? 1 : 0;
      if (suspect !== (suspectActuel || 0) || Math.abs((distanceActuelle ?? -1) - d) > 0.5) aMettreAJour.push([d, suspect, a, b, source]);
    }
    const maj = db.prepare('UPDATE liens SET distance_km = ?, suspect = ? WHERE a = ? AND b = ? AND source = ?');
    if (aMettreAJour.length) db.transaction(() => { for (const l of aMettreAJour) maj.run(...l); })();
    return { positions: pos, liens: aMettreAJour.filter((l) => l[1]).length };
  }
  return { nettoyer, integrer, vueNoeud, vueTrame, calculerAlertes, statistiques, noeudsDepuis, liens, detailNoeud, estSurveille, gpsFiges, ROLES_FR };
}

function formaterDuree(minutes) {
  if (minutes < 60) return Math.round(minutes) + ' min';
  if (minutes < 48 * 60) return Math.round(minutes / 60) + ' h';
  return Math.round(minutes / 1440) + ' jours';
}

module.exports = { creerReseau, distanceKm, ROLES_FR };

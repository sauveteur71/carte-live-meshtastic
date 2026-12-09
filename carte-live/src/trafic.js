'use strict';
// Contrôle du trafic : nœuds trop bavards (positions, télémétrie, fiches) et paquets réinjectés depuis MQTT.
// Sert à repérer ce qui encombre le canal radio et à le corriger (programmation à distance, « Ignorer MQTT »).

const { PORTS: PORTS_DECODEUR } = require('./decodeur');

const FIXES = new Set(['ROUTER', 'ROUTER_LATE', 'CLIENT_BASE', 'REPEATER', 'ROUTER_CLIENT']);
// Libellé lisible par type de paquet (clé « port » telle que stockée en base) : on réutilise la table de
// decodeur.js (la même que celle que lit infoPort()), plutôt que d'en recopier une autre à côté.
const NOMS_PAR_PORT = { chiffre: 'Chiffré', autre: 'Autre' };
for (const p of Object.values(PORTS_DECODEUR)) NOMS_PAR_PORT[p.cle] = p.nom;
// Répartition du trafic par grande famille (Traffic Mix). Un port absent de cette table tombe dans « autre »
// (ce qui couvre aussi bien un port du protocole non classé ici qu'un paquet jamais déchiffré, cle « chiffre »).
const FAMILLE_PAR_PORT = {
  position: 'annonces', nodeinfo: 'annonces', voisinage: 'annonces', mapreport: 'annonces',
  texte: 'messages', waypoint: 'messages', alerte: 'messages',
  telemetrie: 'telemetrie', capteur: 'telemetrie', pax: 'telemetrie', rangetest: 'telemetrie',
};
const NOMS_FAMILLES = { annonces: 'Annonces', messages: 'Messages', telemetrie: 'Télémétrie', autre: 'Autre' };
const ORDRE_FAMILLES = ['annonces', 'messages', 'telemetrie', 'autre'];
// Ports « flood » (diffusés à tout le maillage, sans destinataire précis) : mêmes catégories que la famille
// « annonces » du Traffic Mix, réutilisées telles quelles pour les Flood Stats (point 4 de la spec).
const DIFFUSION = 0xffffffff;
// Intervalles minimaux conseillés (secondes)
const SEUILS = {
  positionFixe: 14400, // relais et points fixes : 4 h au moins
  position: 300, // autres : 5 min (un mobile peut descendre en « smart position », pas en dessous)
  telemetrie: 1800, // 30 min (valeur par défaut du firmware)
  nodeinfo: 3600, // 1 h (défaut 3 h)
};
const PORTS = ['position', 'telemetrie', 'nodeinfo'];

function creerControleTrafic({ stockage, config, administration }) {
  const db = stockage.db;
  const q = {
    paquets: db.prepare(`SELECT p.de, p.port, p.heure FROM paquets p WHERE p.heure >= ? AND p.port IN ('position', 'telemetrie', 'nodeinfo') ORDER BY p.de, p.port, p.heure`),
    // Nœuds entendus par une passerelle de la zone (le reste n'arrive que par le broker). Une passerelle qui publie
    // ses propres paquets ne compte pas : sa télémétrie « locale » (toutes les 60 s vers l'appli) ne passe pas en radio.
    passerelles: db.prepare('SELECT num, lat, lon FROM noeuds WHERE est_passerelle = 1'),
    entendus: db.prepare(`SELECT DISTINCT p.de, p.port FROM paquets p JOIN receptions r ON r.paquet = p.rowid WHERE p.heure >= ? AND r.passerelle <> p.de AND r.passerelle IN (SELECT value FROM json_each(?))`),
    noeud: db.prepare('SELECT num, nom_long, nom_court, role, lat, lon, firmware FROM noeuds WHERE num = ?'),
    // Paquets réinjectés depuis MQTT (drapeau via_mqtt) puis entendus en radio
    reinjectes: db.prepare(`SELECT p.de, p.port, r.relais_num AS injecteur, r.passerelle, r.sauts, COUNT(*) AS nb FROM paquets p JOIN receptions r ON r.paquet = p.rowid
      WHERE p.heure >= ? AND p.via_mqtt = 1 GROUP BY p.de, p.port, r.relais_num, r.passerelle`),
    totalRadio: db.prepare(`SELECT COUNT(DISTINCT p.rowid) AS n FROM paquets p JOIN receptions r ON r.paquet = p.rowid WHERE p.heure >= ? AND r.passerelle IN (SELECT value FROM json_each(?))`),
    // Traffic Mix (point 3) : comptage brut par type de paquet sur la fenêtre choisie. Deux variantes, choisies
    // par l'utilisateur dans l'interface (voir melange() plus bas) : tout ce que la carte a vu (radio + MQTT),
    // ou radio seule (COALESCE(via_mqtt, 0) = 0, même filtre que couverture-mesuree.js pour « radio pur »).
    melangeParPort: db.prepare(`SELECT port, COUNT(*) AS nb FROM paquets WHERE heure >= ? GROUP BY port`),
    melangeParPortRadio: db.prepare(`SELECT port, COUNT(*) AS nb FROM paquets WHERE heure >= ? AND COALESCE(via_mqtt, 0) = 0 GROUP BY port`),
    // Flood Stats horaire (point 4) : paquets de diffusion (vers = 0xffffffff) des ports « flood », par heure UTC et par nœud.
    floodParHeure: db.prepare(`SELECT strftime('%Y-%m-%dT%H:00:00Z', heure / 1000, 'unixepoch') AS heureUtc, de, COUNT(*) AS nb
      FROM paquets WHERE heure >= ? AND vers = ? AND port IN ('position', 'nodeinfo', 'voisinage', 'mapreport') GROUP BY heureUtc, de`),
  };
  const dansZone = (n) => { const z = config.zone; return n && n.lat != null && n.lat >= z[0] && n.lat <= z[2] && n.lon >= z[1] && n.lon <= z[3]; };
  const id = (num) => '!' + (num >>> 0).toString(16).padStart(8, '0');

  function analyser(heures = 24) {
    const depuis = Date.now() - heures * 3600000;
    const gwZone = q.passerelles.all().filter(dansZone).map((g) => g.num);
    const entendus = new Set(gwZone.length ? q.entendus.all(depuis, JSON.stringify(gwZone)).map((x) => `${x.de >>> 0}|${x.port}`) : []);
    const admin = administration ? administration.administrables() : {};
    // Intervalle médian entre deux paquets du même type (doublons d'un même paquet déjà fusionnés en base)
    const groupes = new Map();
    for (const p of q.paquets.iterate(depuis)) {
      const k = `${p.de >>> 0}|${p.port}`;
      const g = groupes.get(k) || { de: p.de >>> 0, port: p.port, heures: [] };
      g.heures.push(p.heure);
      groupes.set(k, g);
    }
    const parNoeud = new Map();
    for (const g of groupes.values()) {
      if (g.heures.length < 4) continue;
      const ecarts = [];
      for (let i = 1; i < g.heures.length; i++) ecarts.push((g.heures[i] - g.heures[i - 1]) / 1000);
      ecarts.sort((a, b) => a - b);
      const median = ecarts[Math.floor(ecarts.length / 2)];
      const n = q.noeud.get(g.de) || { num: g.de };
      const fixe = FIXES.has(n.role);
      const seuil = g.port === 'position' ? (fixe ? SEUILS.positionFixe : SEUILS.position) : SEUILS[g.port];
      if (median >= seuil) continue;
      // Ce type de paquet est-il vraiment passé en radio (entendu par une autre passerelle de la zone) ?
      const enRadio = entendus.has(`${g.de}|${g.port}`);
      const e = parNoeud.get(g.de) || {
        num: g.de, id: id(g.de), nom: n.nom_long || n.nom_court || id(g.de), role: n.role || null, fixe,
        zone: dansZone(n), radio: false, administrable: !!(admin[String(g.de)] && admin[String(g.de)].ok), problemes: [], paquetsJour: 0,
      };
      const parJour = Math.round((g.heures.length * 24) / heures);
      e.paquetsJour += parJour;
      e.problemes.push({ port: g.port, nb: g.heures.length, parJour, medianS: Math.round(median), conseilS: seuil, radio: enRadio });
      if (enRadio) e.radio = true;
      parNoeud.set(g.de, e);
    }
    const bavards = [...parNoeud.values()].sort((a, b) => (b.radio - a.radio) || b.paquetsJour - a.paquetsJour);

    // Réinjection MQTT → radio : qui l'émet (injecteur = dernier relais vu par la passerelle), et de qui viennent les paquets
    const inj = new Map(), orig = new Map();
    let totalReinjectes = 0;
    for (const r of q.reinjectes.all(depuis)) {
      totalReinjectes += r.nb;
      const k = r.injecteur != null ? r.injecteur >>> 0 : 'inconnu';
      const x = inj.get(k) || { num: r.injecteur != null ? r.injecteur >>> 0 : null, nb: 0, origines: new Set(), ports: {} };
      x.nb += r.nb; x.origines.add(r.de >>> 0); x.ports[r.port] = (x.ports[r.port] || 0) + r.nb;
      inj.set(k, x);
      const o = orig.get(r.de >>> 0) || { num: r.de >>> 0, nb: 0 };
      o.nb += r.nb; orig.set(r.de >>> 0, o);
    }
    const nomDe = (num) => { const n = num != null && q.noeud.get(num); return n ? n.nom_long || n.nom_court || id(num) : num != null ? id(num) : 'non identifié'; };
    const radioTotal = gwZone.length ? q.totalRadio.get(depuis, JSON.stringify(gwZone)).n : 0;
    return {
      heures, seuils: SEUILS, genere: Date.now(), passerellesZone: gwZone.length,
      bavards,
      reinjection: {
        total: totalReinjectes, partPct: radioTotal ? Math.round((totalReinjectes / radioTotal) * 1000) / 10 : null,
        injecteurs: [...inj.values()].map((x) => ({ num: x.num, nom: nomDe(x.num), nb: x.nb, origines: x.origines.size, ports: x.ports, administrable: !!(x.num != null && admin[String(x.num)] && admin[String(x.num)].ok) })).sort((a, b) => b.nb - a.nb).slice(0, 20),
        origines: [...orig.values()].map((x) => ({ ...x, nom: nomDe(x.num) })).sort((a, b) => b.nb - a.nb).slice(0, 15),
      },
    };
  }

  // Réglages correctifs pour un nœud trop bavard (appliqués par une tâche « modifier »)
  function correctifs(e) {
    const p = {};
    for (const pb of e.problemes) {
      if (pb.port === 'position') p.position = { ...(p.position || {}), positionBroadcastSecs: e.fixe ? 43200 : 900, ...(e.fixe ? { positionBroadcastSmartEnabled: false } : {}) };
      if (pb.port === 'telemetrie') p.telemetrie = { deviceUpdateInterval: 1800 };
      if (pb.port === 'nodeinfo') p.device = { ...(p.device || {}), nodeInfoBroadcastSecs: 10800 };
    }
    return p;
  }

  // Intervalles MESURÉS avant la correction (médiane sur la fenêtre d'analyse), par réglage du firmware.
  // Sert uniquement à écrire « mesuré sur 24 h : toutes les 4 min » dans le résumé de l'opération :
  // ce n'est pas le réglage lu dans le nœud, et ces valeurs ne sont jamais envoyées au module.
  const CHAMP_DU_PORT = { position: 'position.positionBroadcastSecs', telemetrie: 'telemetrie.deviceUpdateInterval', nodeinfo: 'device.nodeInfoBroadcastSecs' };
  function mesures(e, heures = 24) {
    const valeurs = {};
    for (const pb of (e && e.problemes) || []) if (CHAMP_DU_PORT[pb.port] && pb.medianS > 0) valeurs[CHAMP_DU_PORT[pb.port]] = pb.medianS;
    return Object.keys(valeurs).length ? { heures, valeurs } : null;
  }

  // ---- Traffic Mix (point 3 de la spec) : répartition du trafic par grande famille -----------------------
  // radioSeul : false (par défaut) = tout ce que la carte a vu (radio + MQTT) ; true = radio pure uniquement
  // (COALESCE(via_mqtt, 0) = 0). Choix laissé à l'utilisateur dans l'interface plutôt que figé dans le code.
  function melange(heures = 24, radioSeul = false) {
    const depuis = Date.now() - heures * 3600000;
    const lignes = (radioSeul ? q.melangeParPortRadio : q.melangeParPort).all(depuis);
    const total = lignes.reduce((s, l) => s + l.nb, 0);
    const parFamille = new Map();
    for (const f of ORDRE_FAMILLES) parFamille.set(f, { cle: f, nom: NOMS_FAMILLES[f], nb: 0, details: [] });
    for (const l of lignes) {
      const f = parFamille.get(FAMILLE_PAR_PORT[l.port] || 'autre');
      f.nb += l.nb;
      f.details.push({ port: l.port, nom: NOMS_PAR_PORT[l.port] || l.port, nb: l.nb });
    }
    const familles = [...parFamille.values()]
      .map((f) => ({ ...f, pct: total ? Math.round((f.nb / total) * 1000) / 10 : 0, details: f.details.sort((a, b) => b.nb - a.nb) }))
      .sort((a, b) => b.nb - a.nb);
    return { heures, radioSeul, genere: Date.now(), total, familles };
  }

  // ---- Flood Stats horaire (point 4 de la spec) : annonces de diffusion (position/nodeinfo/voisinage/mapreport,
  // vers = 0xffffffff) groupées par heure UTC et par nœud. Complémentaire des « bavards » d'analyser() ci-dessus
  // (fenêtre glissante + médiane d'intervalle) : ici, un histogramme horaire pour repérer un pic ponctuel (ex.
  // redémarrage en boucle) plutôt qu'un réglage mal choisi en continu — les deux vues ne sont pas fusionnées.
  function floodHoraire(heures = 48) {
    const depuis = Date.now() - heures * 3600000;
    const lignes = q.floodParHeure.all(depuis, DIFFUSION);
    const parHeure = new Map();
    const parNoeud = new Map();
    for (const l of lignes) {
      parHeure.set(l.heureUtc, (parHeure.get(l.heureUtc) || 0) + l.nb);
      const num = l.de >>> 0;
      const n = parNoeud.get(num) || { num, nb: 0 };
      n.nb += l.nb;
      parNoeud.set(num, n);
    }
    const histogramme = [...parHeure.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([heureUtc, nb]) => ({ heureUtc, nb }));
    const classement = [...parNoeud.values()]
      .map((n) => { const noeud = q.noeud.get(n.num); return { ...n, id: id(n.num), nom: noeud ? noeud.nom_long || noeud.nom_court || id(n.num) : id(n.num) }; })
      .sort((a, b) => b.nb - a.nb)
      .slice(0, 20);
    return { heures, genere: Date.now(), histogramme, classement };
  }

  return { analyser, correctifs, mesures, melange, floodHoraire, SEUILS };
}

module.exports = { creerControleTrafic, SEUILS };

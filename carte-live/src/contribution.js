'use strict';
// Score de contribution par nœud (spec « 8 fonctionnalités inspirées de meshrank.net », point 1) : pour chaque
// nœud ayant servi de relais, combien de paquets d'AUTRES nœuds il a réellement fait passer, et pour combien de
// pairs distincts — pour remplacer un simple statut actif/inactif par une vraie mesure d'utilité du relais.
//
// Donnée source : reseau.js désambiguïse déjà, au moment de l'intégration d'un paquet, le relais probable à
// partir du seul dernier octet connu (champ relay_node de Meshtastic) et de la position plausible des candidats
// (voir reseau.js::trouverRelais) ; le numéro complet retenu est écrit dans receptions.relais_num. On agrège ici
// cette colonne déjà désambiguïsée, on ne retente jamais une désambiguïsation sur le seul octet.
//
// Estimation, pas une certitude (à documenter tel quel dans l'interface, comme couverture-mesuree.js le fait déjà
// pour ses propres limites) : deux relais distincts peuvent partager le même dernier octet et être confondus
// malgré le filtre de distance plausible.
//
// Stockage : table SQLite contribution_noeud (num, jour, paquets_relayes, pairs_distincts), une ligne par nœud et
// par jour UTC, jamais purgée (comme itineraires_etats) — l'historique doit survivre à la purge des tables brutes
// (paquets/receptions, retention courte). Recalculée toutes les heures (comme trafic.js), mais seulement pour le
// jour en cours (et la veille, par sécurité si le serveur redémarre à cheval sur minuit) : les jours précédents
// sont déjà définitifs et ne coûtent rien à relire.
//
// Limite assumée du cumul sur plusieurs jours : paquets_relayes se cumule normalement (addition), mais
// pairs_distincts est un compte journalier (un ensemble, pas un nombre qu'on peut additionner sans compter deux
// fois le même pair vu deux jours de suite) ; faute de garder l'ensemble complet en base durable, le score sur
// plusieurs jours retient le MAXIMUM observé un seul jour dans la fenêtre, pas l'union exacte des pairs sur toute
// la période. C'est une approximation volontaire (jamais une sous-estimation trompeuse d'un relais actif tous les
// jours), documentée ici et dans la réponse de l'API (champ « pairsDistinctsApprox »).

const INTERVALLE_CALCUL_MIN = 60;

function jourDe(t) {
  const d = new Date(t);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}
function debutJourUtc(t) {
  const d = new Date(t);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function creerContribution({ stockage, config, journal = () => {} }) {
  const db = stockage.db;
  db.exec(`
    CREATE TABLE IF NOT EXISTS contribution_noeud (
      num INTEGER, jour TEXT, paquets_relayes INTEGER, pairs_distincts INTEGER,
      PRIMARY KEY (num, jour)
    );
    CREATE INDEX IF NOT EXISTS idx_contribution_jour ON contribution_noeud(jour);
  `);
  const qEcrire = db.prepare(`INSERT INTO contribution_noeud (num, jour, paquets_relayes, pairs_distincts) VALUES (@num, @jour, @paquets, @pairs)
      ON CONFLICT(num, jour) DO UPDATE SET paquets_relayes = excluded.paquets_relayes, pairs_distincts = excluded.pairs_distincts`);
  // Paquets d'AUTRES nœuds relayés (p.de != r.relais_num), avec le pair d'origine de chaque paquet, sur l'intervalle
  // [debut, fin) donné. r.relais_num est déjà désambiguïsé par reseau.js (voir en-tête de ce fichier).
  const qRelais = db.prepare(`SELECT r.relais_num AS num, p.de AS pair FROM receptions r JOIN paquets p ON p.rowid = r.paquet
      WHERE r.heure >= ? AND r.heure < ? AND r.relais_num IS NOT NULL AND r.relais_num != p.de`);
  const qJours = db.prepare('SELECT jour, paquets_relayes AS paquets, pairs_distincts AS pairs FROM contribution_noeud WHERE num = ? AND jour >= ? ORDER BY jour');
  const qTousDepuis = db.prepare('SELECT num, paquets_relayes AS paquets, pairs_distincts AS pairs FROM contribution_noeud WHERE jour >= ?');
  const qNoeud = db.prepare('SELECT nom_long, nom_court, id, lat, lon FROM noeuds WHERE num = ?');

  function calculerJour(jourStr, debutMs, finMs) {
    const parNum = new Map();
    for (const l of qRelais.iterate(debutMs, finMs)) {
      const num = l.num >>> 0;
      const e = parNum.get(num) || { paquets: 0, pairs: new Set() };
      e.paquets++;
      e.pairs.add(l.pair >>> 0);
      parNum.set(num, e);
    }
    const ecrire = db.transaction(() => {
      for (const [num, e] of parNum) qEcrire.run({ num, jour: jourStr, paquets: e.paquets, pairs: e.pairs.size });
    });
    ecrire();
    return parNum.size;
  }

  // Recalcule le jour en cours et la veille (reprise propre si le serveur était arrêté à cheval sur minuit) :
  // jamais toute l'historique, qui resterait valide même si cette tâche échoue une fois (base occupée, etc.).
  function recalculer() {
    const maintenant = Date.now();
    for (let delta = 1; delta >= 0; delta--) {
      const debut = debutJourUtc(maintenant) - delta * 86400000;
      calculerJour(jourDe(debut), debut, debut + 86400000);
    }
  }

  const dansZone = (n) => { const z = config.zone; return !!n && n.lat != null && n.lat >= z[0] && n.lat <= z[2] && n.lon >= z[1] && n.lon <= z[3]; };
  const idDe = (num) => '!' + (num >>> 0).toString(16).padStart(8, '0');
  const nomDe = (n, num) => (n ? n.nom_long || n.nom_court || n.id : idDe(num));

  // Classement sur une fenêtre de « jours » jours (zone de la carte uniquement : sur l'édition Monde, évite de
  // mélanger dans un même classement des réseaux mesh sans rapport entre eux si la carte affiche plusieurs zones
  // disjointes — voir la note « divergences France/Monde » de la spec, à revoir avec Olivier si le Monde doit un
  // jour afficher plusieurs zones disjointes côte à côte plutôt qu'une bbox large).
  function classement(jours = 7, limite = 30) {
    jours = Math.min(Math.max(Number(jours) || 7, 1), 30);
    const depuis = jourDe(Date.now() - (jours - 1) * 86400000);
    const parNum = new Map();
    for (const l of qTousDepuis.all(depuis)) {
      const e = parNum.get(l.num) || { num: l.num, paquets: 0, pairsMax: 0 };
      e.paquets += l.paquets;
      e.pairsMax = Math.max(e.pairsMax, l.pairs);
      parNum.set(l.num, e);
    }
    const liste = [...parNum.values()]
      .map((e) => { const n = qNoeud.get(e.num); return { ...e, n }; })
      .filter((e) => dansZone(e.n))
      .sort((a, b) => b.paquets - a.paquets)
      .slice(0, limite)
      .map((e) => ({
        num: e.num, id: idDe(e.num), nom: nomDe(e.n, e.num),
        paquetsRelayesParJour: Math.round((e.paquets / jours) * 10) / 10,
        pairsDistinctsApprox: e.pairsMax,
      }));
    return { jours, genere: Date.now(), classement: liste };
  }

  // Score d'un seul nœud (badge sur sa fiche) : null si jamais vu comme relais sur la fenêtre.
  function pourNoeud(num, jours = 7) {
    jours = Math.min(Math.max(Number(jours) || 7, 1), 30);
    const depuis = jourDe(Date.now() - (jours - 1) * 86400000);
    const lignes = qJours.all(num >>> 0, depuis);
    if (!lignes.length) return null;
    const paquets = lignes.reduce((t, l) => t + l.paquets, 0);
    const pairsMax = lignes.reduce((m, l) => Math.max(m, l.pairs), 0);
    return { jours, paquetsRelayesParJour: Math.round((paquets / jours) * 10) / 10, pairsDistinctsApprox: pairsMax };
  }

  // Première évaluation tout de suite, puis toutes les INTERVALLE_CALCUL_MIN minutes. Une évaluation qui échoue
  // (base occupée, etc.) ne doit jamais empêcher la suivante.
  try { recalculer(); } catch (e) { journal('[Contribution]', e.message); }
  const minut = setInterval(() => { try { recalculer(); } catch (e) { journal('[Contribution]', e.message); } }, INTERVALLE_CALCUL_MIN * 60000);
  minut.unref();

  return { classement, pourNoeud, recalculerMaintenant: () => { recalculer(); return classement(); } };
}

module.exports = { creerContribution };

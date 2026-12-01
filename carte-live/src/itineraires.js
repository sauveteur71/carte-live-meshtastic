'use strict';
// Itinéraires radio : un itinéraire déclare une chaîne ORDONNÉE de nœuds censés se relayer
// (ex. PC de crise -> relais A -> relais B -> mairie d'une commune). Chaque tronçon (paire de nœuds
// consécutifs) est évalué à intervalle régulier à partir des liaisons RF réellement mesurées (table
// « liens », déjà tenue par reseau.js : a->b = « b a entendu a directement »), et son état (vert/orange/
// rouge) est enregistré jour après jour dans itineraires_etats. Objectif : prouver qu'une liaison de
// secours déclarée tient réellement dans la durée, pas seulement au moment où on la teste.
//
// - Déclaration (nom, description, liste ordonnée de nœuds) : fichier itineraires.json, comme equipes.json
//   (pas de secret dedans, pas de chiffrement nécessaire) ; sauvegardé avec les réglages de la carte.
// - Historique quotidien : table SQLite itineraires_etats, jamais purgée (comme historique_heure/jour :
//   elle ne grossit que d'une poignée de lignes par itinéraire et par jour).
// - Fenêtres de vraisemblance : un tronçon est vert si une liaison (dans un sens ou l'autre, quelle que
//   soit la source : rf, voisinage ou traceroute) a été vue il y a moins de FENETRE_VERT_H, orange à moins
//   de FENETRE_ORANGE_H, rouge au-delà ou si on n'a jamais vu cette paire se parler.
// - Un nœud muet, une base qui redémarre en cours d'évaluation, une liaison purgée (elle sort de la table
//   « liens » après la rétention radio normale) : tout retombe naturellement sur « rouge », jamais une
//   exception qui romprait l'évaluation des autres itinéraires.

const path = require('path');
const crypto = require('crypto');
const { ecrireSur, lireJson } = require('./fichiers');

const FENETRE_VERT_H = 26; // un peu plus qu'un jour : une évaluation légèrement en retard ne fait pas basculer à tort
const FENETRE_ORANGE_H = 72;
const INTERVALLE_EVALUATION_MIN = 15;
const MAX_NOEUDS = 20;
const PRIORITE_ETAT = { rouge: 0, orange: 1, vert: 2 };

function jourDe(t) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function normaliserNoeuds(noeuds) {
  const n = (Array.isArray(noeuds) ? noeuds : []).map((x) => Number(x) >>> 0).filter((x) => Number.isInteger(x) && x > 0);
  if (n.length < 2) throw new Error('Un itinéraire a besoin d’au moins deux nœuds (donc un tronçon)');
  if (n.length > MAX_NOEUDS) throw new Error(`${MAX_NOEUDS} nœuds au maximum par itinéraire`);
  return n;
}
// Logique pure (testée sans base ni horloge système) : état d'un tronçon d'après la dernière fois qu'une
// liaison a été vue entre ses deux nœuds (quel que soit le sens), comparée à l'instant de l'évaluation.
// dernierVu == null (jamais vu, ou purgé depuis) => rouge, sans exception possible.
function etatDepuisDernierVu(dernierVu, maintenant) {
  if (dernierVu == null) return 'rouge';
  const h = (maintenant - dernierVu) / 3600000;
  if (h <= FENETRE_VERT_H) return 'vert';
  if (h <= FENETRE_ORANGE_H) return 'orange';
  return 'rouge';
}
// État global d'un itinéraire : le pire état de ses tronçons (rouge > orange > vert), vert si aucun tronçon
// (ne devrait pas arriver, un itinéraire a toujours au moins un tronçon, mais reste défini ici par sécurité)
function etatItineraire(etatsTroncons) {
  if (!etatsTroncons.length) return 'rouge';
  return etatsTroncons.reduce((p, e) => (PRIORITE_ETAT[e] < PRIORITE_ETAT[p] ? e : p), 'vert');
}

function validerNom(nom, liste, actuel) {
  const v = String(nom || '').trim();
  if (!v || v.length > 60) throw new Error('Nom d’itinéraire : 1 à 60 caractères');
  if (liste.some((x) => x !== actuel && x.nom.toLowerCase() === v.toLowerCase())) throw new Error('Un itinéraire porte déjà ce nom');
  return v;
}

function creerItineraires(db, dossier, { journal = () => {}, nomDe = () => null } = {}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS itineraires_etats (
      itineraire TEXT, troncon INTEGER, jour TEXT, etat TEXT, dernier_vu INTEGER, heure INTEGER,
      PRIMARY KEY (itineraire, troncon, jour)
    );
    CREATE INDEX IF NOT EXISTS idx_itineraires_etats_jour ON itineraires_etats(jour);
  `);
  const qEtat = db.prepare(`INSERT INTO itineraires_etats (itineraire, troncon, jour, etat, dernier_vu, heure)
      VALUES (@itineraire, @troncon, @jour, @etat, @dernierVu, @heure)
      ON CONFLICT(itineraire, troncon, jour) DO UPDATE SET etat = excluded.etat, dernier_vu = excluded.dernier_vu, heure = excluded.heure`);
  const qHisto = db.prepare('SELECT jour, troncon, etat, dernier_vu AS dernierVu FROM itineraires_etats WHERE itineraire = ? AND jour >= ? ORDER BY jour');
  const qSupprimerEtats = db.prepare('DELETE FROM itineraires_etats WHERE itineraire = ?');
  // Meilleure liaison connue entre deux nœuds, quel que soit le sens (a a entendu b, ou b a entendu a) ou la source
  const qLiaison = db.prepare('SELECT MAX(dernier_vu) AS dernierVu, AVG(snr) AS snr FROM liens WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)');

  const fichier = path.join(dossier, 'itineraires.json');
  let liste = [];
  try { liste = lireJson(fichier).itineraires || []; } catch { /* aucun itinéraire déclaré */ }

  let minuterie = null;
  function sauver(tout = false) {
    clearTimeout(minuterie);
    const ecrire = () => { try { ecrireSur(fichier, JSON.stringify({ itineraires: liste })); } catch (e) { journal('[Itinéraires] sauvegarde impossible :', e.message); } };
    if (tout) ecrire(); else minuterie = setTimeout(ecrire, 300);
  }
  const trouver = (id) => liste.find((x) => x.id === id);
  function exiger(id) { const it = trouver(id); if (!it) throw new Error('Itinéraire inconnu'); return it; }
  const nomNoeud = (num) => nomDe(num) || '!' + (num >>> 0).toString(16).padStart(8, '0');

  function troncons(it) {
    const r = [];
    for (let i = 0; i < it.noeuds.length - 1; i++) r.push([it.noeuds[i], it.noeuds[i + 1]]);
    return r;
  }

  // État d'un tronçon à l'instant « maintenant » : jamais vu => rouge direct (pas d'exception possible ici,
  // qLiaison.get() renvoie toujours une ligne, éventuellement avec dernierVu null).
  function etatTroncon(a, b, maintenant) {
    let l;
    try { l = qLiaison.get(a, b, b, a); } catch (e) { journal('[Itinéraires] lecture des liaisons :', e.message); l = null; }
    const dernierVu = l && l.dernierVu != null ? l.dernierVu : null;
    return { etat: etatDepuisDernierVu(dernierVu, maintenant), dernierVu, snr: l && l.snr != null ? Math.round(l.snr * 10) / 10 : null };
  }

  function vue(it, maintenant = Date.now()) {
    const t = troncons(it).map(([a, b], i) => ({ index: i, a, b, nomA: nomNoeud(a), nomB: nomNoeud(b), ...etatTroncon(a, b, maintenant) }));
    return { id: it.id, nom: it.nom, description: it.description || '', noeuds: it.noeuds, cree: it.cree, auteur: it.auteur, troncons: t, etat: etatItineraire(t.map((x) => x.etat)) };
  }

  // Évaluation de tous les itinéraires et enregistrement du jour courant (un enregistrement répété le même
  // jour met à jour la même ligne : « aujourd'hui » reflète toujours la dernière évaluation, les jours passés
  // restent figés dès que la date change).
  function evaluerEtEnregistrer(maintenant = Date.now()) {
    const jour = jourDe(maintenant);
    for (const it of liste) {
      troncons(it).forEach(([a, b], i) => {
        const e = etatTroncon(a, b, maintenant);
        try { qEtat.run({ itineraire: it.id, troncon: i, jour, etat: e.etat, dernierVu: e.dernierVu, heure: maintenant }); }
        catch (x) { journal(`[Itinéraires] enregistrement impossible pour « ${it.nom} » tronçon ${i} :`, x.message); }
      });
    }
  }

  // Historique « case par jour » d'un itinéraire, un tableau de tronçons chacun avec sa liste de jours
  function historique(id, jours = 90) {
    const it = exiger(id);
    const depuis = jourDe(Date.now() - Math.max(1, Math.min(366, Number(jours) || 90)) * 86400000);
    const lignes = qHisto.all(id, depuis);
    const parTroncon = new Map();
    for (const l of lignes) {
      if (!parTroncon.has(l.troncon)) parTroncon.set(l.troncon, []);
      parTroncon.get(l.troncon).push({ jour: l.jour, etat: l.etat, dernierVu: l.dernierVu });
    }
    return troncons(it).map(([a, b], i) => ({ index: i, a, b, nomA: nomNoeud(a), nomB: nomNoeud(b), jours: parTroncon.get(i) || [] }));
  }

  function creer({ nom, description, noeuds }, auteur) {
    const n = normaliserNoeuds(noeuds);
    const v = validerNom(nom, liste, null);
    const it = { id: crypto.randomBytes(6).toString('hex'), nom: v, description: String(description || '').slice(0, 200), noeuds: n, cree: Date.now(), auteur };
    liste.push(it);
    sauver(true);
    evaluerEtEnregistrer();
    journal(`[Itinéraires] itinéraire « ${v} » créé par ${auteur} (${n.length} nœuds, ${n.length - 1} tronçon(s))`);
    return vue(it);
  }

  function modifier(id, { nom, description, noeuds }, auteur) {
    const it = exiger(id);
    if (nom != null) it.nom = validerNom(nom, liste, it);
    if (description != null) it.description = String(description).slice(0, 200);
    if (noeuds != null) it.noeuds = normaliserNoeuds(noeuds);
    sauver(true);
    evaluerEtEnregistrer();
    journal(`[Itinéraires] itinéraire « ${it.nom} » modifié par ${auteur}`);
    return vue(it);
  }

  function supprimer(id, auteur) {
    const it = exiger(id);
    liste = liste.filter((x) => x !== it);
    sauver(true);
    try { qSupprimerEtats.run(id); } catch (e) { journal('[Itinéraires] nettoyage de l’historique :', e.message); }
    journal(`[Itinéraires] itinéraire « ${it.nom} » supprimé par ${auteur}`);
  }

  // Première évaluation tout de suite (y compris s'il n'y a encore aucun itinéraire : boucle vide, sans coût),
  // puis toutes les INTERVALLE_EVALUATION_MIN minutes. Une évaluation qui échoue (base occupée, etc.) ne doit
  // jamais arrêter la suivante.
  try { evaluerEtEnregistrer(); } catch (e) { journal('[Itinéraires]', e.message); }
  const minut = setInterval(() => { try { evaluerEtEnregistrer(); } catch (e) { journal('[Itinéraires]', e.message); } }, INTERVALLE_EVALUATION_MIN * 60000);
  minut.unref();

  return {
    liste: () => liste.map((it) => vue(it)),
    itineraire: (id) => vue(exiger(id)),
    creer, modifier, supprimer, historique,
    evaluerMaintenant: () => { evaluerEtEnregistrer(); return liste.map((it) => vue(it)); },
    // Nœuds utilisés par au moins un itinéraire (pour prévenir avant une suppression ou une renumérotation) ;
    // renvoie les id MeshCore (chaîne) tels quels et les numéros Meshtastic en nombre
    noeudsUtilises: () => [...new Set(liste.flatMap((it) => it.noeuds))],
    // Nœud renuméroté (firmware Meshtastic 2.8) : il reste dans ses itinéraires sous son nouveau numéro
    renumeroter(ancien, nouveau) {
      const a = ancien >>> 0, n = nouveau >>> 0;
      let nb = 0;
      for (const it of liste) { const i = it.noeuds.indexOf(a); if (i !== -1 && !it.noeuds.includes(n)) { it.noeuds[i] = n; nb++; } }
      if (nb) sauver(true);
      return nb;
    },
  };
}

module.exports = { creerItineraires, etatDepuisDernierVu, etatItineraire, FENETRE_VERT_H, FENETRE_ORANGE_H, MAX_NOEUDS };

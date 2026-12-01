// Itinéraires radio : suivi dans la durée de chaînes de relais déclarées (voir src/itineraires.js côté
// serveur). Écran autonome dans le panneau #fiche, comme les secteurs d'alerte (crise.js) : pas de dessin sur
// la carte ici, juste une liste et, par itinéraire, un historique « case par jour » façon graphe de contributions.
// Lecture : tout gestionnaire. Création, modification, suppression : administrateur seulement.
// S'appuie sur app.js (etat, api, postJson, esc, idHex, ilYa, annonce, confirmer, lireNumsSaisis).
'use strict';

const itin = { liste: [] };
const ITIN_ETAT_LIB = { vert: '🟢 tient', orange: '🟠 dégradée', rouge: '🔴 coupée' };
const ITIN_JOURS_GRILLE = 60; // ~2 mois de recul affichés, comme un graphe de contributions

function itinJourDe(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

// Grille « case par jour » d'un tronçon : un carré par jour sur ITIN_JOURS_GRILLE jours, coloré d'après
// l'historique renvoyé par le serveur ; un jour sans ligne (pas encore d'itinéraire à l'époque, ou base
// redémarrée) reste gris, jamais confondu avec un jour rouge (coupure constatée).
function itinGrille(jours, index) {
  const parJour = new Map((jours || []).map((j) => [j.jour, j]));
  const cases = [];
  const auj = new Date();
  for (let i = ITIN_JOURS_GRILLE - 1; i >= 0; i--) {
    const d = new Date(auj.getFullYear(), auj.getMonth(), auj.getDate() - i);
    const cle = itinJourDe(d);
    const j = parJour.get(cle);
    const cls = j ? 'itin-' + j.etat : 'itin-inconnu';
    const titre = j ? `${cle} : ${ITIN_ETAT_LIB[j.etat] || j.etat}` : `${cle} : pas encore de donnée`;
    cases.push(`<span class="itin-case ${cls}" title="${esc(titre)}"></span>`);
  }
  return `<div class="itin-grille" data-grille="${index}">${cases.join('')}</div>`;
}

function champsItineraire(it = {}) {
  const noeuds = (it.noeuds || []).map(idHex).join(', ');
  return `<div class="parametres compact">
      <label>Nom <input data-c="nom" maxlength="60" value="${esc(it.nom || '')}" placeholder="PC de crise → Mézenc → Mairie de Vorey"></label>
      <label>Description (facultative) <input data-c="description" maxlength="200" value="${esc(it.description || '')}"></label>
    </div>
    <label>Nœuds, dans l’ordre du relais <input data-c="noeuds" value="${esc(noeuds)}" placeholder="!a1b2c3d4, !11223344, !55667788…"></label>
    <small class="note">Deux nœuds au moins, vingt au maximum, séparés par des virgules. Chaque paire de nœuds qui se suivent forme un tronçon, évalué séparément à partir des liaisons radio réellement mesurées entre eux.</small>`;
}
function lireChampsItineraire(bloc) {
  const v = (c) => { const x = bloc.querySelector(`[data-c="${c}"]`); return x ? x.value : undefined; };
  const bruts = String(v('noeuds') || '').split(/[,;]+/).map((x) => x.trim()).filter(Boolean);
  const noeuds = bruts.map((t) => { const n = lireNumsSaisis(t)[0]; if (n == null) throw new Error(`Identifiant de nœud non reconnu : ${t}`); return n; });
  return { nom: v('nom'), description: v('description'), noeuds };
}

async function chargerItineraires() {
  try { const r = await api('/api/itineraires'); itin.liste = r.itineraires || []; } catch { itin.liste = []; }
}

function ligneTroncon(t) {
  const lib = ITIN_ETAT_LIB[t.etat] || t.etat;
  const detail = t.dernierVu ? `vu ${ilYa(t.dernierVu)}${t.snr != null ? `, ${fmt(t.snr, 1, ' dB SNR')}` : ''}` : 'jamais vu se parler directement';
  return `<div class="itin-troncon itin-${t.etat}">
    <div class="itin-troncon-entete"><b>${esc(t.nomA)}</b> → <b>${esc(t.nomB)}</b> <span class="badge">${lib}</span></div>
    <small class="note">${esc(detail)}</small>
    <div class="itin-grille-attente" data-grille="${t.index}">chargement de l’historique…</div>
  </div>`;
}

async function ficheItineraires(opts = {}) {
  $('#fiche').hidden = false;
  etat.selection = null;
  const z = $('#fiche-contenu');
  if (!z.querySelector('.itineraires')) z.innerHTML = '<div class="vide">Chargement des itinéraires…</div>';
  if (!opts.garder) await chargerItineraires();
  const mod = !!etat.admin;
  z.innerHTML = `<div class="itineraires"><h2>🛤️ Itinéraires radio</h2>
    <p class="note">Déclarez une chaîne de relais censée tenir dans la durée (PC de crise, relais, mairie…). La carte évalue chaque tronçon toutes les 15 min à partir des liaisons radio réellement mesurées (onglet Réseau) et garde un historique jour après jour, pour prouver qu’une liaison de secours tient — pas seulement au moment où on la teste.</p>
    ${itin.liste.length ? itin.liste.map((it) => `<details class="proposition itin-${it.etat}" data-itin="${esc(it.id)}" ${opts.ouvert === it.id || itin.liste.length === 1 ? 'open' : ''}>
      <summary class="entete-prop"><b>${esc(it.nom)}</b><span class="marge">${ITIN_ETAT_LIB[it.etat] || it.etat} · ${it.troncons.length} tronçon(s)</span></summary>
      ${it.description ? `<div class="meta-longue">${esc(it.description)}</div>` : ''}
      <div class="itin-troncons">${it.troncons.map(ligneTroncon).join('')}</div>
      ${mod ? `<div class="actions-prop"><button data-supprimer class="danger">🗑 Supprimer</button></div>
      <details class="modif-itin"><summary>Modifier</summary>${champsItineraire(it)}
        <div class="actions-prop"><button class="principal" data-enregistrer>Enregistrer</button></div></details>` : ''}
      <p class="erreur" data-retour></p>
    </details>`).join('') : '<div class="vide">Aucun itinéraire déclaré pour l’instant.</div>'}
    ${mod ? `<h3>Nouvel itinéraire</h3><div class="nouveau-itin">${champsItineraire()}
      <div class="actions-prop"><button class="principal" data-creer>Créer l’itinéraire</button></div>
      <p class="erreur" id="itin-retour"></p></div>` : '<p class="note">Seul un administrateur déclare, modifie ou supprime un itinéraire.</p>'}
    </div>`;

  // Historique de chaque itinéraire ouvert : chargé à part (évite de tout récupérer si rien n'est déplié)
  z.querySelectorAll('details.proposition[open]').forEach((d) => chargerHistoriqueItineraire(d.dataset.itin));
  z.querySelectorAll('details.proposition').forEach((d) => (d.ontoggle = () => { if (d.open) chargerHistoriqueItineraire(d.dataset.itin); }));

  z.querySelectorAll('[data-supprimer]').forEach((b) => (b.onclick = async () => {
    const d = b.closest('[data-itin]'), it = itin.liste.find((x) => x.id === d.dataset.itin);
    if (!(await confirmer(`Supprimer l’itinéraire « ${it.nom} » ? Son historique sera perdu.`, { ok: 'Supprimer' }))) return;
    try { await postJson(`/api/itineraires/${it.id}`, {}, 'DELETE'); ficheItineraires(); } catch (e) { d.querySelector('[data-retour]').textContent = e.message; }
  }));
  z.querySelectorAll('.modif-itin').forEach((det) => {
    const d = det.closest('[data-itin]'), it = itin.liste.find((x) => x.id === d.dataset.itin);
    det.querySelector('[data-enregistrer]').onclick = async () => {
      const r = d.querySelector('[data-retour]');
      try { lireChampsItineraire(det); await postJson(`/api/itineraires/${it.id}`, lireChampsItineraire(det), 'PATCH'); ficheItineraires({ ouvert: it.id }); }
      catch (e) { r.textContent = e.message; }
    };
  });
  const zCreer = z.querySelector('.nouveau-itin');
  if (zCreer) zCreer.querySelector('[data-creer]').onclick = async () => {
    const r = $('#itin-retour');
    try { const champs = lireChampsItineraire(zCreer); const it = await postJson('/api/itineraires', champs); ficheItineraires({ ouvert: it.id }); }
    catch (e) { r.textContent = e.message; }
  };
}
async function chargerHistoriqueItineraire(id) {
  const z = $(`#fiche-contenu [data-itin="${CSS.escape(id)}"]`);
  if (!z) return;
  let r;
  try { r = await api(`/api/itineraires/${id}/historique?jours=${ITIN_JOURS_GRILLE}`); } catch { return; }
  for (const t of r.troncons || []) {
    const g = z.querySelector(`[data-grille="${t.index}"]`);
    if (g) g.outerHTML = itinGrille(t.jours, t.index);
  }
}

'use strict';
// Ergonomie de la carte : rubriques (5 au lieu de 8 onglets), accueil en tuiles, niveaux d'affichage
// (simple / opérateur / expert), réglages regroupés, aide intégrée, visite guidée, bouton « ＋ » sur la carte,
// raccourcis favoris, confirmations dans l'interface, clavier et lecteurs d'écran.
// Chargé après app.js et meshcore.js : s'appuie sur leurs fonctions, sans changer leur fonctionnement
// (les 8 onglets d'origine existent toujours, rangés en sous-rubriques).

// Confirmation et saisie dans l'interface (confirmer, saisir) et rendu de l'aide (markdownSimple) : dans commun.js,
// partagé avec les pages /secours et /adrasec.
// Annonce avec un bouton « Annuler » pendant 6 secondes (actions réversibles)
function annonceAnnulable(texte, annuler) {
  let z = document.getElementById('annonces');
  if (!z) { annonce(texte); z = document.getElementById('annonces'); z.lastChild.remove(); }
  const d = document.createElement('div');
  d.className = 'annonce ok';
  d.innerHTML = `<span></span> <button type="button" class="mini">↩ Annuler</button>`;
  d.querySelector('span').textContent = texte;
  d.querySelector('button').onclick = async () => { d.remove(); try { await annuler(); } catch (e) { annonce('⚠ ' + e.message, 'erreur'); } };
  z.appendChild(d);
  setTimeout(() => d.remove(), 6000);
}
// Les messages d'erreur ou d'information passent par les annonces en bas de l'écran
window.alert = (t) => { try { annonce(String(t), /^\d+ |✔|envoy|enregistr|copi/i.test(String(t)) ? 'ok' : 'erreur'); } catch { console.warn(t); } };

// ---- Fenêtres : élargir d'un clic, et fermer en cliquant à côté ----------------------------------------------
// Toutes les fenêtres de la carte (<dialog>) qui ont une croix de fermeture reçoivent le même traitement :
//   · un bouton ⤢ qui les élargit (choix gardé pour la prochaine visite, un seul réglage pour toutes) ;
//   · un clic en dehors de la fenêtre la ferme, comme la croix ou la touche Échap.
// Exclues : les confirmations (.dlg-confirmer, qui gèrent déjà le clic à côté) et la fenêtre d'installation
// (pas de croix : elle doit être remplie).
const CLE_FENETRES_LARGES = 'carte_live_fenetres_larges';
let fenetresLarges = lireLs(CLE_FENETRES_LARGES, false) === true;
// Champs de saisie libre : une fenêtre où l'on a commencé à taper ne se ferme pas sur un clic maladroit.
// Les cases à cocher et les listes ne comptent pas : dans cette carte, elles s'enregistrent au changement.
const CHAMPS_SAISIE = 'textarea,input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=reset]):not([type=file]):not([type=hidden]):not([type=range]):not([type=color])';
// Référence : ce que contenaient les champs à l'ouverture de la fenêtre (plusieurs fenêtres gardent les
// valeurs d'une fois sur l'autre : se fier à la valeur d'origine du HTML les déclarerait « en saisie » pour
// toujours). Refaite quand la fenêtre réécrit son contenu.
function noterSaisie(d) { for (const c of d.querySelectorAll(CHAMPS_SAISIE)) c.valeurOuverture = c.value; }
function saisieEnCours(d) {
  if (d.dataset.fermerDehors === 'toujours') return false; // fenêtre de recherche : rien à perdre
  for (const c of d.querySelectorAll(CHAMPS_SAISIE)) {
    if (c.disabled || c.readOnly) continue;
    const ref = c.valeurOuverture === undefined ? (c.defaultValue || '') : c.valeurOuverture;
    if ((c.value || '') !== ref) return true;
  }
  return false;
}
// Vrai si le point du clic tombe hors du cadre de la fenêtre (donc sur le fond assombri, qui remonte les
// clics comme s'ils venaient de l'élément <dialog> lui-même : la position est le seul moyen de les distinguer).
function clicHorsFenetre(d, e) {
  const r = d.getBoundingClientRect();
  if (!r.width || !r.height) return false;
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
}
function fermerFenetre(d) {
  const croix = d.querySelector(':scope > .fermer, :scope > [data-fermer]');
  if (croix) croix.click(); else d.close();
}
function appliquerLargeurFenetre(d) { d.classList.toggle('elargie', fenetresLarges); }
// Bouton ⤢ posé à côté de la croix. Plusieurs fenêtres réécrivent tout leur contenu (innerHTML) après
// l'ouverture : un observateur le repose dès qu'il disparaît.
function poserBoutonElargir(d) {
  // Seules les fenêtres de contenu (large / très large) gagnent à être élargies : une boîte de connexion
  // ou une petite fiche n'a rien à y gagner.
  if (!d.classList.contains('large') && !d.classList.contains('tres-large')) return;
  const croix = d.querySelector(':scope > .fermer, :scope > [data-fermer]');
  if (!croix || d.querySelector(':scope > .elargir')) return;
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'elargir';
  b.onclick = () => {
    fenetresLarges = !fenetresLarges;
    ecrireLs(CLE_FENETRES_LARGES, fenetresLarges);
    document.querySelectorAll('dialog').forEach(appliquerLargeurFenetre);
    document.querySelectorAll('dialog > .elargir').forEach(libelleElargir);
  };
  croix.insertAdjacentElement('afterend', b);
  libelleElargir(b);
}
function equiperFenetre(d) {
  const croix = d.querySelector(':scope > .fermer, :scope > [data-fermer]');
  if (!croix || d.classList.contains('dlg-confirmer')) return; // rien à fermer, ou fenêtre qui gère déjà tout
  poserBoutonElargir(d);
  appliquerLargeurFenetre(d);
  noterSaisie(d);
  if (d.dataset.fenetreEquipee) return; // gestionnaires de clic et observateur : une seule fois par fenêtre
  d.dataset.fenetreEquipee = '1';
  new MutationObserver(() => { if (d.open) { poserBoutonElargir(d); appliquerLargeurFenetre(d); noterSaisie(d); } }).observe(d, { childList: true });
  // Un glissement commencé dans la fenêtre et relâché dehors (sélection de texte) ne doit pas fermer :
  // on exige que l'appui ET le relâchement soient tous les deux sur le fond, en dehors du cadre.
  let appuiDehors = false;
  d.addEventListener('mousedown', (e) => { appuiDehors = e.target === d && clicHorsFenetre(d, e); });
  d.addEventListener('click', (e) => {
    const dehors = appuiDehors; appuiDehors = false;
    if (!dehors || e.target !== d || !clicHorsFenetre(d, e)) return;
    if (saisieEnCours(d)) { annonce('✍️ Fenêtre gardée ouverte : une saisie est commencée. Fermez avec la croix ✕ ou la touche Échap.', 'info'); return; }
    fermerFenetre(d);
  });
}
function libelleElargir(b) {
  b.textContent = fenetresLarges ? '⤡' : '⤢';
  b.title = fenetresLarges ? 'Réduire la fenêtre' : 'Élargir la fenêtre';
  b.setAttribute('aria-label', b.title);
}
// Les fenêtres sont créées à des moments très différents (certaines à la volée) : on équipe chacune à son ouverture
for (const nom of ['showModal', 'show']) {
  const natif = HTMLDialogElement.prototype[nom];
  HTMLDialogElement.prototype[nom] = function (...a) {
    const r = natif.apply(this, a);
    try { equiperFenetre(this); } catch { /* fenêtre inhabituelle : elle s'ouvre quand même */ }
    return r;
  };
}

// ---- Niveaux d'affichage -------------------------------------------------------------------------------------
const NIVEAUX = { simple: 'Simple', operateur: 'Opérateur', expert: 'Expert' };
const ergo = { niveau: 'simple', groupe: 'reseau', favoris: [], recents: [] };
function niveauParDefaut() { return etat.admin ? 'expert' : etat.gestion ? 'operateur' : 'simple'; }
function appliquerNiveau(n, memoriser) {
  if (!NIVEAUX[n]) n = niveauParDefaut();
  ergo.niveau = n;
  document.body.dataset.niveau = n;
  if (memoriser) ecrireLs('carte_live_niveau', n);
  // Titres de menu dont toutes les entrées sont masquées
  document.querySelectorAll('.menu-outils .titre-outils').forEach((t) => {
    let e = t.nextElementSibling, visible = false;
    while (e && !e.classList.contains('titre-outils')) { if (!e.hidden && e.tagName !== 'SMALL' && getComputedStyle(e).display !== 'none') visible = true; e = e.nextElementSibling; }
    t.classList.toggle('titre-vide', !visible);
  });
  majGroupes();
  rendreAccueil();
  if (document.querySelector('.vue.actif[data-vue="reglages"]')) rendreHubReglages();
}
// Ce qui n'apparaît qu'à partir d'un niveau (op = opérateur, exp = expert). Les entrées du menu Outils portent leur
// niveau dans index.html (data-niveau) : rien à ajouter ici pour une nouvelle entrée. Restent ici les onglets, les
// boutons et les couches créés ailleurs.
function etiqueterNiveaux() {
  const op = ['.onglets [data-onglet="trafic"]', '.onglets [data-onglet="analyse"]', '#btn-couv-mesuree', '#btn-couvrir', '#btn-relier', '#btn-simulation', '#btn-plan-menu', '#btn-rejeu',
    '[data-couche="voisinage"]', '[data-couche="traceroute"]', '[data-couche="federation"]', '[data-couche="releves"]', '[data-couche="routiers"]'];
  for (const s of op) document.querySelectorAll(s).forEach((e) => e.classList.add('niv-op'));
}

// ---- Rubriques : 5 groupes au-dessus des onglets d'origine ---------------------------------------------------
const GROUPES = { reseau: ['reseau', 'noeuds', 'trafic', 'analyse', 'meshcore'], operations: ['operations'], messages: ['messages', 'meshcore'], couverture: ['sites'], gerer: ['gestion', 'meshcore'], reglages: ['reglages'] };
// Vague 3, point 8 : Mode urgence, Secteurs d’alerte, Espaces Secours et section ADRASEC ne sont plus des lignes
// perdues dans le menu Outils (25 entrées) ; ce sont les 4 sources d’#operations-sources (index.html), montrées
// ou non selon le rôle du compte (déjà réglé ailleurs : etat.gestion, etat.admin, accès ADRASEC). La rubrique
// Opérations n’apparaît elle-même que si au moins une de ces 4 fonctions est ouverte à ce compte.
const SOURCES_OPERATIONS = [
  { id: 'outil-urgence', ic: '🚨' },
  { id: 'outil-secteurs', ic: '🗺️' },
  { id: 'outil-secours', ic: '⛑️' },
  { id: 'outil-adrasec', ic: '🛰️' },
];
const operationsDisponibles = () => SOURCES_OPERATIONS.some(({ id }) => { const e = document.getElementById(id); return e && !e.hidden; });
const LIBELLES = {
  reseau: { reseau: 'Vue d’ensemble', meshcore: 'MeshCore' },
  messages: { messages: 'Meshtastic', meshcore: 'MeshCore' },
  gerer: { gestion: 'Meshtastic', meshcore: 'MeshCore' },
};
const VUE_MC = { messages: 'messages', gerer: 'gestion' };
const bOnglet = (o) => document.querySelector(`.onglets button[data-onglet="${o}"]`);
const ongletVisible = (o) => { const b = bOnglet(o); return !!b && (o === 'reglages' || !b.hidden) && !(b.classList.contains('niv-op') && ergo.niveau === 'simple'); };
function groupeDe(onglet) {
  if (onglet === 'meshcore') { const v = typeof mc !== 'undefined' ? mc.vue : ''; return v === 'messages' ? 'messages' : v === 'gestion' ? 'gerer' : 'reseau'; }
  return Object.keys(GROUPES).find((g) => GROUPES[g].includes(onglet)) || 'reseau';
}
function majGroupes() {
  const actif = (document.querySelector('.onglets button[data-onglet].actif') || {}).dataset;
  if (actif && actif.onglet) { const g = groupeDe(actif.onglet); if (actif.onglet !== 'meshcore' || !GROUPES[ergo.groupe].includes('meshcore')) ergo.groupe = g; }
  const nav = document.querySelector('.onglets');
  let visibles = 0;
  document.querySelectorAll('.onglets button[data-onglet]').forEach((b) => {
    const o = b.dataset.onglet, dans = GROUPES[ergo.groupe].includes(o) && o !== 'reglages';
    b.classList.toggle('hors-groupe', !dans);
    if (dans && ongletVisible(o)) visibles++;
    // Libellé selon la rubrique (le compteur de nouveaux messages est gardé)
    const lib = (LIBELLES[ergo.groupe] || {})[o];
    if (!b.dataset.libelle) b.dataset.libelle = b.firstChild && b.firstChild.nodeType === 3 ? b.firstChild.textContent : b.textContent;
    const texte = lib || b.dataset.libelle;
    if (b.firstChild && b.firstChild.nodeType === 3) { if (b.firstChild.textContent.trim() !== texte.trim()) b.firstChild.textContent = texte + (b.childNodes.length > 1 ? ' ' : ''); } else if (!b.children.length) b.textContent = texte;
  });
  nav.classList.toggle('seul', visibles <= 1);
  document.querySelectorAll('.groupes button[data-groupe]').forEach((b) => {
    const g = b.dataset.groupe;
    b.classList.toggle('actif', g === ergo.groupe);
    b.setAttribute('aria-selected', g === ergo.groupe ? 'true' : 'false');
    b.hidden = g === 'operations' ? !operationsDisponibles() : g !== 'reglages' && !GROUPES[g].some((o) => ongletVisible(o) && (o !== 'meshcore' || g === 'reseau' || (g === 'messages' && etat.membre) || (g === 'gerer' && etat.gestion)));
    // Nouveaux messages : la pastille de l'onglet Messages remonte sur la rubrique
    if (g === 'messages') { const p = (bOnglet('messages') || document).querySelector('.pastille, .badge, span'); let c = b.querySelector('.pastille-groupe'); const n = p ? p.textContent.trim() : ''; if (n && n !== '0') { if (!c) { c = document.createElement('span'); c.className = 'pastille-groupe'; b.appendChild(c); } c.textContent = n; } else if (c) c.remove(); }
  });
  // La disponibilité des 4 fonctions arrive parfois après coup (accès ADRASEC validé par l'API) : le hub se
  // retient à jour tant qu'il est à l'écran.
  if (ergo.groupe === 'operations' && document.querySelector('.vue.actif[data-vue="operations"]')) rendreHubOperations();
  majFilPositionCarte();
}
// Fil de position (Vague 3, point 9) : « Rubrique › Onglet », cliquable pour remonter à la rubrique. Couvre la
// carte ; les pages séparées (Espaces Secours, section ADRASEC) ont le leur, posé par installerSocle (commun.js).
function majFilPositionCarte() {
  const f = document.getElementById('fil-position');
  if (!f) return;
  const bg = document.querySelector(`.groupes button[data-groupe="${ergo.groupe}"]`);
  if (!bg || bg.hidden) { f.innerHTML = ''; return; }
  const trad = (t) => (window.LANGUE && window.LANGUE !== 'fr' && typeof tr === 'function' ? tr(t) : t);
  const nomRub = trad((bg.textContent || '').trim());
  const bo = document.querySelector('.onglets button[data-onglet].actif');
  const onglets = GROUPES[ergo.groupe] || [];
  const nomOnglet = bo && onglets.includes(bo.dataset.onglet) && bo.dataset.onglet !== 'reglages' && bo.dataset.onglet !== 'operations' && onglets.length > 1 ? trad((bo.dataset.libelle || bo.textContent || '').trim()) : '';
  f.innerHTML = `<button type="button" data-fil-rubrique>${esc(nomRub)}</button>${nomOnglet && nomOnglet !== nomRub ? ' › <span translate="no">' + esc(nomOnglet) + '</span>' : ''}`;
  const br = f.querySelector('[data-fil-rubrique]'); if (br) br.onclick = () => allerGroupe(ergo.groupe);
}
function allerGroupe(g) {
  ergo.groupe = g;
  if (g === 'reglages') { bOnglet('reglages').click(); majGroupes(); if ($('#panneau').classList.contains('replie')) { const r = $('#deplier'); if (r) r.click(); } return; }
  if (g === 'operations') { bOnglet('operations').click(); rendreHubOperations(); majGroupes(); if ($('#panneau').classList.contains('replie')) { const r = $('#deplier'); if (r) r.click(); } return; }
  const premier = GROUPES[g].find((o) => ongletVisible(o));
  if (!premier) { majGroupes(); return; }
  cliquerOnglet(premier, g);
}
// ---- Rubrique Opérations : les 4 fonctions du jour J, reprises en tuiles --------------------------------------
function rendreHubOperations() {
  const z = $('#hub-operations');
  if (!z) return;
  const ligne = (ic, nom, aide, id) => `<button type="button" class="ligne-reglage" data-go="${id}"><span class="ic" aria-hidden="true">${ic}</span><span><b>${esc(nom)}</b><small>${esc(aide)}</small></span><span class="chevron" aria-hidden="true">›</span></button>`;
  const actions = {};
  const lignes = [];
  for (const { id, ic } of SOURCES_OPERATIONS) {
    const el = document.getElementById(id);
    if (!el || el.hidden) continue;
    const a = 'o' + lignes.length;
    actions[a] = () => el.click();
    lignes.push(ligne(ic, (el.textContent || '').trim(), el.title || '', a));
  }
  z.innerHTML = lignes.length
    ? `<div class="hub-reglages"><h3>🚨 Opérations</h3><p class="note">Ce qui sert le jour J, réuni ici plutôt que perdu dans le menu Outils.</p><div class="liste-reglages">${lignes.join('')}</div></div>`
    : `<div class="hub-reglages"><p class="note">Aucune de ces fonctions n’est ouverte à ce compte pour l’instant.</p></div>`;
  z.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => actions[b.dataset.go]()));
}
function cliquerOnglet(o, g) {
  const b = bOnglet(o);
  if (!b) return;
  ergo.groupe = g || ergo.groupe;
  b.click();
  if (o === 'meshcore' && VUE_MC[ergo.groupe]) setTimeout(() => { const s = document.querySelector(`.sous-onglets-mc button[data-mc-vue="${VUE_MC[ergo.groupe]}"]`); if (s && !s.hidden) s.click(); majGroupes(); }, 60);
  majGroupes();
  if ($('#panneau').classList.contains('replie')) { const r = $('#deplier'); if (r) r.click(); }
}
function installerGroupes() {
  const g = document.querySelector('.groupes');
  const rep = $('#replier'); if (rep) g.appendChild(rep);
  g.querySelectorAll('button[data-groupe]').forEach((b) => (b.onclick = () => allerGroupe(b.dataset.groupe)));
  // L'onglet « Réglages » n'a pas de chargement propre : il affiche le regroupement des réglages
  const br = bOnglet('reglages');
  br.addEventListener('click', () => { ergo.groupe = 'reglages'; rendreHubReglages(); });
  // Tout changement d'onglet (clic direct, recherche, clic droit…) met la rubrique à jour
  document.querySelector('.onglets').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-onglet]');
    if (!b) return;
    if (e.isTrusted && b.dataset.onglet === 'meshcore' && VUE_MC[ergo.groupe]) setTimeout(() => { const s = document.querySelector(`.sous-onglets-mc button[data-mc-vue="${VUE_MC[ergo.groupe]}"]`); if (s && !s.hidden) s.click(); }, 60);
    if (!e.isTrusted && b.dataset.onglet !== 'meshcore') ergo.groupe = groupeDe(b.dataset.onglet);
    setTimeout(majGroupes, 0); setTimeout(majGroupes, 150);
  });
  document.addEventListener('click', (e) => { if (e.target.closest('.sous-onglets-mc button, .choix-reseau button')) { setTimeout(() => { const a = document.querySelector('.onglets button[data-onglet].actif'); if (a && a.dataset.onglet === 'meshcore') ergo.groupe = groupeDe('meshcore'); majGroupes(); }, 80); } });
  setInterval(majGroupes, 5000); // onglets affichés ou masqués par le reste de l'application (connexion, réseau choisi)
  majGroupes();
}

// Bouton unique thème clair / thème sombre (icône seule, soleil ↔ lune), posé juste à côté du sélecteur de
// langue partout où celui-ci apparaît (accueil, hub des réglages). Un seul bouton, pas une case à cocher à part :
// reflète l'état courant au rendu, et appliquerTheme() (app.js) le tient à jour à chaque bascule, où qu'il soit.
function boutonTheme(id) {
  const clair = document.body.classList.contains('theme-clair');
  const libelle = clair ? 'Passer au thème sombre' : 'Passer au thème clair (plein soleil)';
  return `<button type="button" class="mini bouton-theme" id="${id}" title="${libelle}" aria-label="${libelle}">${clair ? '🌙' : '☀️'}</button>`;
}

// ---- Accueil : « Que voulez-vous faire ? » -------------------------------------------------------------------
function choisirPointPuis(texte, action) {
  annonce(texte);
  if (matchMedia('(max-width: 700px)').matches && typeof etat.tiroir !== 'undefined') { const p = document.querySelector('.poignee-tiroir'); if (p && etat.tiroir === 'plein') p.click(); }
  document.body.classList.add('choix-point');
  carte.once('click', (e) => { document.body.classList.remove('choix-point'); action(e.latlng); });
}
function tuilesAccueil() {
  const t = [
    { ic: '👀', nom: 'Voir le réseau', aide: 'Qui est en ligne, alertes, relais', go: () => { const d = $('#pli-tableau'); if (d) { d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'start' }); } } },
    { ic: '✉️', nom: 'Lire et écrire', aide: 'Messages des canaux', go: () => (etat.membre ? allerGroupe('messages') : $('#btn-admin').click()) },
    { ic: '🚩', nom: 'Signaler', aide: 'Route inondée, arbre, accident…', go: () => (etat.membre ? choisirPointPuis('Touchez la carte à l’endroit à signaler.', (ll) => formSignalement(ll.lat, ll.lng)) : $('#btn-admin').click()) },
    { ic: '📡', nom: 'Étudier la couverture', aide: 'Où ça passe, où poser un relais', go: () => allerGroupe('couverture') },
  ];
  // Signalements masqués par l'administrateur : la tuile mène à la vigilance météo
  if (typeof masquee === 'function' && masquee('signalements')) t[2] = { ic: '🌦️', nom: 'Alertes météo', aide: 'Vigilance Météo-France en cours', go: () => ficheAlertesOff() };
  if (etat.gestion) t.push({ ic: '🛠', nom: 'Gérer mes nœuds', aide: 'Programmer, équipes, positions', go: () => allerGroupe('gerer') });
  t.push({ ic: '⚙️', nom: etat.membre ? 'Régler la carte' : 'Se connecter, affichage', aide: etat.admin ? 'Tous les réglages au même endroit' : 'Compte, affichage, aide', go: () => allerGroupe('reglages') });
  return t;
}
function rendreAccueil() {
  const z = $('#accueil');
  if (!z) return;
  const tuiles = tuilesAccueil();
  const index = typeof indexReglages === 'function' ? indexReglages() : [];
  const favoris = ergo.favoris.map((n) => index.find((e) => e.t === n)).filter(Boolean);
  z.innerHTML = `<h2 class="titre-accueil">Que voulez-vous faire ?</h2>
    <div class="tuiles-accueil">${tuiles.map((x, i) => `<button type="button" class="tuile-accueil" data-i="${i}"><span class="ic" aria-hidden="true">${x.ic}</span><b>${esc(x.nom)}</b><small>${esc(x.aide)}</small></button>`).join('')}</div>
    ${favoris.length ? `<div class="raccourcis"><span class="note">⭐ Mes raccourcis</span>${favoris.map((e) => `<button type="button" class="mini" data-fav="${esc(e.t)}">${esc(e.t)}</button>`).join('')}</div>` : ''}
    <div class="pied-accueil"><button type="button" class="mini" id="acc-chercher">🔎 Chercher une fonction</button><label class="note">Affichage <select id="acc-niveau" aria-label="Niveau d’affichage">${Object.entries(NIVEAUX).map(([k, v]) => `<option value="${k}" ${k === ergo.niveau ? 'selected' : ''}>${v}</option>`).join('')}</select></label><label class="note" translate="no">🌐 Langue · Language <select id="acc-langue" aria-label="Langue · Language">${window.optionsLangues ? window.optionsLangues() : ''}</select></label>${boutonTheme('acc-theme')}</div>`;
  z.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => tuiles[Number(b.dataset.i)].go()));
  z.querySelectorAll('[data-fav]').forEach((b) => (b.onclick = () => { const e = index.find((x) => x.t === b.dataset.fav); if (e) e.go(); }));
  $('#acc-chercher').onclick = () => ouvrirRechercheReglages();
  $('#acc-niveau').onchange = (e) => appliquerNiveau(e.target.value, true);
  $('#acc-langue').onchange = (e) => choisirLangue(e.target.value);
  $('#acc-theme').onclick = () => appliquerTheme(!document.body.classList.contains('theme-clair'));
}
// Le tableau de bord d'origine devient repliable sous l'accueil (ouvert par défaut hors niveau simple)
function installerPliTableau() {
  const t = $('#tableau-reseau');
  if (!t || $('#pli-tableau')) return;
  const d = document.createElement('details');
  d.id = 'pli-tableau'; d.className = 'pli-tableau';
  d.innerHTML = '<summary>📊 Tableau de bord du réseau</summary>';
  t.parentNode.insertBefore(d, t);
  d.appendChild(t);
  const memo = lireLs('carte_live_pli_tableau', null);
  d.open = memo === null ? ergo.niveau !== 'simple' : !!memo;
  d.addEventListener('toggle', () => ecrireLs('carte_live_pli_tableau', d.open));
}

// ---- Réglages : tout au même endroit -------------------------------------------------------------------------
function rendreHubReglages() {
  const z = $('#hub-reglages');
  if (!z) return;
  const ligne = (ic, nom, aide, id) => `<button type="button" class="ligne-reglage" data-go="${id}"><span class="ic" aria-hidden="true">${ic}</span><span><b>${esc(nom)}</b><small>${esc(aide)}</small></span><span class="chevron" aria-hidden="true">›</span></button>`;
  const actions = {};
  const bloc = (titre, lignes) => (lignes.length ? `<h3>${titre}</h3><div class="liste-reglages">${lignes.map(([ic, nom, aide, go]) => { const id = 'r' + Object.keys(actions).length; actions[id] = go; return ligne(ic, nom, aide, id); }).join('')}</div>` : '');
  const compte = etat.consultation ? [] : etat.membre
    ? [['👤', 'Mon compte', 'Mot de passe, double authentification, déconnexion', () => ouvrirDlg('moncompte')]]
    : [['🔑', 'Se connecter', 'Messages, signalements et gestion demandent un compte', () => $('#btn-admin').click()]];
  const carteL = !etat.admin ? [] : [
    ['🗺️', 'Carte et réseau', 'Nom, département, canaux Meshtastic à déchiffrer, conservation', () => ouvrirDlg('reglages', '[name=titre]')],
    ['📶', 'Serveur MQTT', 'Adresse, identifiants, sujets', () => ouvrirDlg('reglages', '[name=mqttUrl]')],
    ['📡', 'Broker MQTT : état et brokers supplémentaires', 'Connexion, test, autres brokers écoutés en même temps (bulle voisine)', () => ouvrirBroker()],
    ['👥', 'Comptes des utilisateurs', 'Créer, valider, rôles, secteurs', () => ouvrirDlg('comptes')],
    ['🤝', 'Page « Rejoindre le réseau »', 'Page publique pour les nouveaux venus : QR du canal, preset et rôles conseillés, règles, antennes, relais et dons', () => ficheRejoindre()],
    ['🗂️', 'Registre des relais', 'Sites, autorisations, dernières visites, énergie et firmware de chaque relais, avec export CSV', () => ficheRegistreRelais()],
    ['📣', 'Nœuds à inviter', 'Nœuds d’un autre preset (LongFast…) autour du réseau : les repérer sur la carte et leur envoyer une invitation', () => ficheAutresPresets()],
    ['🩺', 'Diagnostic', 'Pourquoi ça ne marche pas ? Vérifie MQTT, canaux, modules, MeshCore, passerelle', () => ficheDiagnostic()],
    ['🧩', 'Réglages avancés', 'Seuils d’alerte, fond de carte, MeshMonitor, exports, feux Meteosat… tout ce qui était dans le fichier .env', () => ficheReglagesAvances()],
    ['💾', 'Sauvegardes des réglages', 'Sauvegarder ou restaurer les réglages et les comptes', () => ouvrirDlg('sauvegardes')],
    ['🎚️', 'Fonctions de la carte', 'Activer la section ADRASEC et Winlink ; afficher ou masquer signalements, Vigipirate, FR-Alert, main courante, Bipper, feux', () => dlgFonctionsCarte()],
    ['📦', 'Sauvegarde complète', 'Tout télécharger en un fichier (base, réglages, comptes) pour changer de serveur', async () => { if (await confirmer('Télécharger la sauvegarde complète ? Le fichier contient les comptes et les clés des canaux : gardez-le en lieu sûr.', { ok: 'Télécharger' })) location.href = '/api/sauvegarde-complete'; }],
    ['♻️', 'Restaurer une sauvegarde complète', 'Reprendre tout depuis le fichier .tar.gz d’un autre serveur (remplace la base, les réglages et les comptes)', () => choisirEtRestaurer()],
    ['📜', 'Journal du serveur', 'Ce que fait la carte, erreurs', () => ouvrirDlg('journal')],
    ['⬆️', 'Mise à jour de la carte', 'Version installée, nouvelle version, mise à jour en un clic', () => ficheMaj()],
    ['🇫🇷', 'Toute la France', 'Télécharger et installer le relief de tous les départements', () => ficheFrance()],
  ];
  // Réglages propres à un réseau : seulement quand ce réseau est affiché (Meshtastic, MeshCore ou les deux)
  const vue = etat.vueReseau || 'les-deux', voitMc = vue !== 'meshtastic', lesDeux = vue === 'les-deux';
  const modules = !etat.membre ? [] : [
    ['🔌', 'Connecter un module', vue === 'meshtastic' ? 'Bluetooth, USB ou adresse IP' : vue === 'meshcore' ? 'Companion MeshCore : Bluetooth, USB ou Wi-Fi' : 'Bluetooth, USB ou adresse IP, Meshtastic ou MeshCore', () => { const b = $('#outil-connecter'); if (b) b.click(); }],
    ...(etat.admin && etat.config.meshcore && voitMc ? [['🟠', 'MeshCore', 'Module (companion), code de zone, canaux, périmètre', () => ouvrirMcVue('companion')]] : []),
    ...(etat.admin && etat.config.passerelleDispo && lesDeux ? [['⇄', 'Passerelle Meshtastic ⇄ MeshCore', 'Activer, choisir les canaux reliés, filtres', () => ouvrirPasserelle()]] : []),
    ...(etat.admin && vue !== 'meshcore' ? [['🔐', 'Équipes', 'Canal chiffré par équipe sur les nœuds des intervenants', () => ouvrirOutilProgrammer('voir-equipes')]] : []),
  ];
  z.innerHTML = `<div class="hub-reglages">
    <p class="note">Tous les réglages sont rangés ici. Vous cherchez autre chose ? <button type="button" class="mini" id="hub-chercher">🔎 Chercher</button></p>
    <h3>Affichage</h3>
    <div class="liste-reglages bloc-affichage">
      <label>Niveau d’affichage <select id="hub-niveau">${Object.entries(NIVEAUX).map(([k, v]) => `<option value="${k}" ${k === ergo.niveau ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <small class="note">Simple : l’essentiel. Opérateur : couverture avancée, trafic, outils de terrain. Expert : tout.</small>
      <label class="case"><input type="checkbox" id="hub-grand" ${document.body.classList.contains('grand-texte') ? 'checked' : ''}> Grand texte</label>
      <div class="ligne-langue-theme"><label translate="no">🌐 Langue · Language <select id="hub-langue" aria-label="Langue · Language">${window.optionsLangues ? window.optionsLangues() : ''}</select></label>${boutonTheme('hub-theme')}</div>
      <div class="actions-prop"><button type="button" class="mini" id="hub-visite">🧭 Revoir la visite guidée</button><button type="button" class="mini" id="hub-aide">❓ Aide</button></div>
    </div>
    ${bloc('Compte', compte)}${bloc('Modules et réseaux', modules)}${etat.admin && etat.config.meshcore && !lesDeux ? `<p class="note">${vue === 'meshtastic' ? 'Réglages MeshCore et passerelle : choisissez « MeshCore » ou « Les deux » en haut du panneau.' : 'Réglages Meshtastic (équipes) et passerelle : choisissez « Meshtastic » ou « Les deux » en haut du panneau.'}</p>` : ''}${bloc('La carte (administrateur)', carteL)}
    <p class="note a-propos">Carte live Meshtastic / MeshCore v${esc((etat.config.version && etat.config.version.version) || '')} · créée par F4GLD · <a href="https://www.helloasso.com/associations/radioclub-du-velay/formulaires/2" target="_blank" rel="noopener">♥ Soutenir le projet</a> (Radio-club du Velay) · <a href="https://github.com/sauveteur71/carte-live-meshtastic" target="_blank" rel="noopener">code source</a></p></div>`;
  z.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => { try { actions[b.dataset.go](); } catch (e) { annonce('⚠ ' + e.message, 'erreur'); } }));
  $('#hub-chercher').onclick = () => ouvrirRechercheReglages();
  $('#hub-niveau').onchange = (e) => appliquerNiveau(e.target.value, true);
  $('#hub-grand').onchange = (e) => { document.body.classList.toggle('grand-texte', e.target.checked); ecrireLs('carte_live_grand_texte', e.target.checked); };
  $('#hub-langue').onchange = (e) => choisirLangue(e.target.value);
  $('#hub-theme').onclick = () => appliquerTheme(!document.body.classList.contains('theme-clair'));
  $('#hub-visite').onclick = () => visiteGuidee(true);
  $('#hub-aide').onclick = () => ouvrirAide('Home');
}

// ---- Diagnostic « Pourquoi ça ne marche pas ? » ----------------------------------------------------------------
// ---- Réglages avancés : les variables du fichier .env, réglables ici (enregistrées sur le serveur, priment sur le .env) ----
async function ficheReglagesAvances(groupeOuvert = null) {
  $('#fiche').hidden = false; etat.selection = null;
  const z = $('#fiche-contenu');
  z.innerHTML = '<div class="vide">Chargement…</div>';
  let r;
  try { r = await api('/api/reglages/variables'); } catch (x) { z.innerHTML = `<div class="vide">${esc(x.message)}</div>`; return; }
  const groupes = [...new Set(r.variables.map((v) => v.groupe))];
  const ORIGINES = { carte: 'réglé ici', env: 'fichier .env', defaut: 'par défaut' };
  const champ = (v) => {
    const id = 'va-' + v.nom;
    let saisie;
    if (v.type === 'choix') saisie = `<select id="${id}" data-va="${v.nom}">${v.choix.map(([c, t]) => `<option value="${esc(c)}" ${String(v.valeur) === c ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
    else if (v.type === 'secret') saisie = `<input id="${id}" data-va="${v.nom}" type="password" autocomplete="new-password" placeholder="${v.defini ? '(défini, inchangé)' : '(vide)'}">`;
    else saisie = `<input id="${id}" data-va="${v.nom}" ${v.type === 'nombre' ? `inputmode="decimal" placeholder="${v.defaut ?? ''}"` : ''} value="${esc(v.valeur || '')}" spellcheck="false" autocomplete="off">`;
    return `<div class="va-ligne" data-ligne="${v.nom}"><label for="${id}"><b>${esc(v.libelle)}</b> <small class="va-origine va-${v.origine}" translate="no">${esc(v.nom)}</small> <small class="va-origine va-${v.origine}">${ORIGINES[v.origine]}</small></label>
      ${saisie}${v.aide ? `<small class="note">${esc(v.aide)}</small>` : ''}${v.origine === 'carte' ? `<button type="button" class="mini" data-va-env="${v.nom}" title="Oublier la valeur réglée ici et reprendre celle du fichier .env (ou la valeur par défaut)">↺ Revenir au .env</button>` : ''}</div>`;
  };
  z.innerHTML = `<h2>🧩 Réglages avancés</h2>
    <p class="note">Les réglages qu’on ne trouvait jusqu’ici que dans le fichier <span class="mono">.env</span>. Une valeur réglée ici prime sur le fichier ; « ↺ Revenir au .env » l’oublie. Champ vide = valeur par défaut. Enregistrer redémarre le service (quelques secondes). Seuls le port, la base, le code d’installation et le secret de session restent dans le fichier, car une erreur rendrait la carte injoignable.</p>
    <form id="f-avances" class="form-edit">
      ${groupes.map((g) => `<details class="va-groupe" data-va-groupe="${esc(g)}" ${g === (groupeOuvert || groupes[0]) ? 'open' : ''}><summary>${esc(g)} <small>(${r.variables.filter((v) => v.groupe === g).length})</small></summary>${r.variables.filter((v) => v.groupe === g).map(champ).join('')}</details>`).join('')}
      <div class="actions-prop"><button type="submit" class="principal">Enregistrer et redémarrer</button><span class="note" id="va-nb"></span></div>
      <p class="erreur" id="va-retour"></p>
    </form>`;
  const f = $('#f-avances');
  if (groupeOuvert) { const g = [...f.querySelectorAll('[data-va-groupe]')].find((x) => x.dataset.vaGroupe === groupeOuvert); if (g) setTimeout(() => g.scrollIntoView({ block: 'start', behavior: 'smooth' }), 50); }
  const initial = Object.fromEntries(r.variables.map((v) => [v.nom, v.type === 'secret' ? '' : String(v.valeur ?? '')]));
  const modifs = {};
  const compter = () => { const n = Object.keys(modifs).length; $('#va-nb').textContent = n ? `${n} réglage(s) modifié(s)` : ''; };
  f.querySelectorAll('[data-va]').forEach((el) => (el.oninput = el.onchange = () => { const n = el.dataset.va; if (el.value !== initial[n]) modifs[n] = el.value; else delete modifs[n]; compter(); }));
  f.querySelectorAll('[data-va-env]').forEach((b) => (b.onclick = () => { modifs[b.dataset.vaEnv] = null; b.textContent = '↺ au prochain enregistrement'; b.disabled = true; compter(); }));
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (!Object.keys(modifs).length) { $('#va-retour').textContent = 'Aucun changement.'; return; }
    if (!(await confirmer(`Enregistrer ${Object.keys(modifs).length} réglage(s) ? Le service redémarre (quelques secondes).`, { ok: 'Enregistrer' }))) return;
    try { await postJson('/api/reglages/variables', { variables: modifs }); $('#va-retour').textContent = ''; f.innerHTML = '<div class="alerte info-lecture">Enregistré : redémarrage du service… la page se recharge.</div>'; setTimeout(() => location.reload(), 9000); }
    catch (x) { $('#va-retour').textContent = x.message; }
  };
}
async function ficheDiagnostic() {
  $('#fiche').hidden = false; etat.selection = null;
  const z = $('#fiche-contenu');
  z.innerHTML = '<div class="vide">Vérifications en cours…</div>';
  let r;
  try { r = await api('/api/diagnostic?reseau=' + encodeURIComponent(etat.vueReseau || 'les-deux')); } catch (x) { z.innerHTML = `<div class="vide">${esc(x.message)}</div>`; return; }
  const ACTIONS = {
    mqtt: ['Régler le serveur MQTT', () => ouvrirDlg('reglages', '[name=mqttUrl]')], canaux: ['Régler les canaux', () => ouvrirDlg('reglages', '[name=canaux]')],
    module: ['Connecter un module', () => { const b = $('#outil-connecter'); if (b) b.click(); }], companion: ['Relier le module MeshCore', () => ouvrirMcVue('companion', '#mc-f-wifi')],
    meshcore: ['Régler MeshCore', () => ouvrirMcVue('companion', '#mc-f-reglages [name=iata]')], passerelle: ['Ouvrir la passerelle', () => ouvrirPasserelle()], maj: ['Mise à jour', () => ficheMaj()],
  };
  const IC = { ok: '✅', attention: '⚠️', ko: '❌', info: 'ℹ️' };
  const pb = r.controles.filter((c) => c.etat === 'ko' || c.etat === 'attention').length;
  const groupes = [...new Set(r.controles.map((c) => c.groupe))];
  z.innerHTML = `<div class="diagnostic"><h2>🩺 Diagnostic</h2>
    <p class="note"><b>${pb ? pb + ' point(s) à regarder' : 'Tout va bien'}</b> · <span>vérifié à ${new Date(r.heure).toLocaleTimeString(window.LOCALE || 'fr-FR')}</span> <button type="button" class="mini" id="diag-relancer">↻ Revérifier</button></p>
    ${groupes.map((g) => `<h3>${esc(g)}</h3>${r.controles.filter((c) => c.groupe === g).map((c) => `<div class="controle ${c.etat}"><span class="ic" aria-hidden="true">${IC[c.etat]}</span><div><b>${esc(c.titre)}</b>${c.detail ? `<small>${esc(c.detail)}</small>` : ''}${c.action && ACTIONS[c.action] && c.etat !== 'ok' ? `<button type="button" class="mini principal" data-diag="${c.action}"><span>${esc(ACTIONS[c.action][0])}</span> ›</button>` : ''}</div></div>`).join('')}`).join('')}</div>`;
  $('#diag-relancer').onclick = ficheDiagnostic;
  z.querySelectorAll('[data-diag]').forEach((b) => (b.onclick = () => ACTIONS[b.dataset.diag][1]()));
}

// ---- Aide intégrée (pages du wiki) ---------------------------------------------------------------------------
const AIDE_PAR_ONGLET = { reseau: 'La-carte', noeuds: 'La-carte', trafic: 'Contrôle-du-trafic', analyse: 'La-carte', sites: 'Couverture-et-sites', gestion: 'Programmation-à-distance', messages: 'Messages', meshcore: 'MeshCore', reglages: 'Home' };
async function ouvrirAide(page) {
  if (!page) { const a = document.querySelector('.onglets button[data-onglet].actif'); page = AIDE_PAR_ONGLET[a ? a.dataset.onglet : 'reseau'] || 'Home'; }
  $('#fiche').hidden = false; etat.selection = null;
  const z = $('#fiche-contenu');
  z.innerHTML = '<div class="vide">Chargement de l’aide…</div>';
  let r;
  try { r = await api('/api/aide/' + encodeURIComponent(page) + (window.LANGUE && window.LANGUE !== 'fr' ? '?langue=en' : '')); } catch (e) { z.innerHTML = `<div class="vide">Aide indisponible sur ce serveur (${esc(e.message)}).</div>`; return; }
  z.innerHTML = `<div class="aide"><div class="actions-prop"><button type="button" class="mini" data-aide="Home">📚 Sommaire</button><button type="button" class="mini" id="aide-chercher">🔎 Chercher une fonction</button></div><div ${r.langue === window.LANGUE ? '' : 'translate="no"'}>${markdownSimple(r.texte)}</div></div>`;
  z.scrollTop = 0;
  z.querySelectorAll('[data-aide]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); ouvrirAide(a.dataset.aide); }));
  $('#aide-chercher').onclick = () => ouvrirRechercheReglages();
}

// ---- Visite guidée (première visite, ou Réglages › Revoir la visite) ------------------------------------------
function visiteGuidee(forcer) {
  if (!forcer && (lireLs('carte_live_visite', false) || etat.config.installation || new URLSearchParams(location.search).has('panneau'))) return;
  const etapes = [
    ['.groupes', 'Les 5 rubriques', 'Réseau, Messages, Couverture, Gérer et Réglages : tout part d’ici. Les sous-rubriques s’affichent juste dessous.'],
    ['#accueil', 'Que voulez-vous faire ?', 'Les grandes tuiles mènent à l’essentiel. Le tableau de bord complet est replié en dessous.'],
    ['#recherche-lieu', 'Une seule recherche', 'Un lieu, un nœud, des coordonnées… ou une fonction : tapez « mqtt », « équipes », « mise à jour ». Raccourci : Ctrl+K.'],
    ['#fab-plus', 'Le bouton ＋', 'Touchez ＋ puis la carte : signaler un événement, voir la couverture depuis ce point, le partager, tracer un profil.'],
    ['#btn-aide', 'L’aide, sur chaque écran', 'Le « ? » ouvre l’aide de l’écran affiché. Le niveau d’affichage (simple, opérateur, expert) se règle dans Réglages.'],
  ];
  let i = 0;
  let b = document.getElementById('bulle-visite');
  if (!b) { b = document.createElement('div'); b.id = 'bulle-visite'; b.className = 'bulle-visite'; b.setAttribute('role', 'dialog'); b.setAttribute('aria-live', 'polite'); document.body.appendChild(b); }
  const finir = () => { document.querySelectorAll('.cible-visite').forEach((x) => x.classList.remove('cible-visite')); b.remove(); ecrireLs('carte_live_visite', true); };
  const montrer = () => {
    document.querySelectorAll('.cible-visite').forEach((x) => x.classList.remove('cible-visite'));
    const [sel, titre, texte] = etapes[i];
    if (i === 1) allerGroupe('reseau');
    const c = document.querySelector(sel);
    if (c) { c.classList.add('cible-visite'); c.scrollIntoView({ block: 'nearest' }); }
    b.innerHTML = `<b>${esc(titre)}</b><p>${esc(texte)}</p><div class="actions-confirmer"><span class="note">${i + 1}/${etapes.length}</span><button type="button" data-v="fin">Passer</button>${i ? '<button type="button" data-v="prec">‹ Précédent</button>' : ''}<button type="button" class="principal" data-v="suiv">${i === etapes.length - 1 ? 'Terminer' : 'Suivant ›'}</button></div>`;
    b.querySelector('[data-v="fin"]').onclick = finir;
    const p = b.querySelector('[data-v="prec"]'); if (p) p.onclick = () => { i--; montrer(); };
    b.querySelector('[data-v="suiv"]').onclick = () => { if (i === etapes.length - 1) finir(); else { i++; montrer(); } };
    b.querySelector('[data-v="suiv"]').focus();
  };
  montrer();
}

// ---- Bouton ＋ : agir sur un point de la carte sans clic droit ------------------------------------------------
function installerFab() {
  const f = $('#fab-plus');
  if (!f) return;
  f.onclick = () => choisirPointPuis('Touchez la carte à l’endroit voulu : le menu des actions s’ouvrira.', (ll) => carte.fire('contextmenu', { latlng: ll, containerPoint: carte.latLngToContainerPoint(ll), layerPoint: carte.latLngToLayerPoint(ll), originalEvent: { preventDefault() {}, stopPropagation() {} } }));
}

// ---- Favoris et fonctions récentes dans la recherche ⚙️🔎 ------------------------------------------------------
function installerFavoris() {
  ergo.favoris = lireLs('carte_live_favoris_fonctions', []) || [];
  ergo.recents = lireLs('carte_live_fonctions_recentes', []) || [];
  const zr = $('#resultats-reglage');
  if (!zr) return;
  const decorer = () => {
    zr.querySelectorAll('.res-reglage').forEach((b) => {
      if (b.querySelector('.etoile')) return;
      const nom = (b.querySelector('b') || {}).textContent;
      const e = document.createElement('span');
      e.className = 'etoile'; e.setAttribute('role', 'button'); e.tabIndex = 0;
      const maj = () => { const f = ergo.favoris.includes(nom); e.textContent = f ? '⭐' : '☆'; e.title = f ? 'Retirer de mes raccourcis' : 'Ajouter à mes raccourcis (affichés sur l’accueil)'; e.setAttribute('aria-label', e.title); };
      maj();
      const basculer = (ev) => { ev.stopPropagation(); ev.preventDefault(); ergo.favoris = ergo.favoris.includes(nom) ? ergo.favoris.filter((x) => x !== nom) : [...ergo.favoris, nom].slice(-8); ecrireLs('carte_live_favoris_fonctions', ergo.favoris); maj(); rendreAccueil(); };
      e.onclick = basculer;
      e.onkeydown = (ev) => { if (ev.key === 'Enter' || ev.key === ' ') basculer(ev); };
      b.appendChild(e);
    });
  };
  new MutationObserver(decorer).observe(zr, { childList: true });
  // Mémorise les dernières fonctions ouvertes par la recherche (proposées en premier, champ vide)
  zr.addEventListener('click', (ev) => { const b = ev.target.closest('.res-reglage'); if (!b || ev.target.closest('.etoile')) return; const nom = (b.querySelector('b') || {}).textContent; ergo.recents = [nom, ...ergo.recents.filter((x) => x !== nom)].slice(0, 6); ecrireLs('carte_live_fonctions_recentes', ergo.recents); });
}

// ---- Clavier et lecteurs d'écran -----------------------------------------------------------------------------
function installerAccessibilite() {
  document.body.classList.toggle('grand-texte', !!lireLs('carte_live_grand_texte', false));
  const CLIQUABLES = '.ligne[data-num], .ligne[data-cle], .ligne[data-sig], .sig-ligne, .pp-canal, .tuile, .carte-tableau, .message[data-de], tr[data-num], .non-lu, li[data-i]';
  const etiqueter = (racine) => {
    racine.querySelectorAll(CLIQUABLES).forEach((e) => { if (!e.hasAttribute('tabindex')) { e.tabIndex = 0; if (!e.getAttribute('role')) e.setAttribute('role', 'button'); } });
    // Boutons sans texte lisible : le titre sert d'étiquette
    racine.querySelectorAll('button[title]:not([aria-label]), a[title]:not([aria-label])').forEach((b) => { if (b.textContent.trim().length <= 2) b.setAttribute('aria-label', b.title); });
    racine.querySelectorAll('dialog:not([aria-label]):not([aria-labelledby])').forEach((d) => { const t = d.querySelector('h2, h3'); if (t) d.setAttribute('aria-label', t.textContent.trim()); });
  };
  etiqueter(document);
  let attente = null;
  new MutationObserver(() => { clearTimeout(attente); attente = setTimeout(() => etiqueter(document), 400); }).observe(document.body, { childList: true, subtree: true });
  // Entrée ou Espace sur un élément cliquable au clavier
  document.addEventListener('keydown', (e) => {
    if ((e.key !== 'Enter' && e.key !== ' ') || !e.target.matches || !e.target.matches('[role="button"][tabindex]') || e.target.matches('button, a, input, select, textarea')) return;
    e.preventDefault(); e.target.click();
  });
  // Échap : ferme la fiche de droite quand rien d'autre n'est ouvert
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || document.querySelector('dialog[open]') || etat.modeCarte) return;
    const f = $('#fiche'); if (f && !f.hidden) { const x = f.querySelector('.fermer, #fermer-fiche'); if (x) x.click(); else f.hidden = true; }
  });
  const carteEl = $('#carte'); if (carteEl && !carteEl.getAttribute('aria-label')) carteEl.setAttribute('aria-label', 'Carte du réseau');
}

// ---- Démarrage (appelé par app.js une fois la carte prête) ---------------------------------------------------
function demarrerErgonomie() {
  etiqueterNiveaux();
  ergo.niveau = lireLs('carte_live_niveau', null) || niveauParDefaut();
  document.body.dataset.niveau = ergo.niveau;
  installerPliTableau();
  installerGroupes();
  installerFavoris();
  installerFab();
  installerAccessibilite();
  appliquerNiveau(ergo.niveau, false);
  $('#btn-aide').onclick = () => ouvrirAide();
  { const b = $('#outil-affichage'); if (b) b.onclick = () => { const m = b.closest('details'); if (m) m.open = false; allerGroupe('reglages'); }; }
  // La recherche ⚙️🔎 propose d'abord les fonctions récentes (champ vide)
  const origine = window.indexReglages;
  if (typeof origine === 'function') {
    window.indexReglages = function () { const l = origine(); const tete = ergo.recents.map((n) => l.find((e) => e.t === n)).filter(Boolean); return [...tete, ...l.filter((e) => !tete.includes(e))]; };
  }
  setTimeout(() => visiteGuidee(false), 1800);
}

// Réglages › Fonctions de la carte : un seul écran, avec des interrupteurs, pour activer les modules (section
// ADRASEC, Winlink) et choisir les fonctions affichées. Ouvert aussi depuis le menu Outils (administrateurs).
async function dlgFonctionsCarte() {
  let d = document.getElementById('dlg-fonctions-carte');
  if (!d) { d = document.createElement('dialog'); d.id = 'dlg-fonctions-carte'; d.className = 'dlg-fonctions-carte'; d.classList.add('large'); document.body.appendChild(d); }
  d.innerHTML = '<button class="fermer" type="button" data-fermer title="Fermer">×</button><h3>🎚️ Fonctions de la carte</h3><div class="vide">Lecture…</div>';
  d.querySelector('[data-fermer]').onclick = () => d.close();
  if (!d.open) d.showModal();
  // Section ADRASEC (édition française) : absente ailleurs, le bloc ne s'affiche pas
  const ad = await api('/api/adrasec/acces').catch(() => null);
  const wl = ad ? await api('/api/adrasec/winlink/etat').catch(() => null) : null;
  const vars = await api('/api/reglages/variables').then((r) => Object.fromEntries(r.variables.map((v) => [v.nom, v]))).catch(() => ({}));
  const m = (etat.config && etat.config.fonctionsMasquees) || [];
  const LISTE = [
    ['signalements', '🚩 Signalements', 'Événements signalés sur la carte (route inondée…), leur couche et « Signaler un événement ici »'],
    ['vigipirate', '🛡️ Vigipirate', 'Niveau affiché dans le bandeau et dans les alertes officielles'],
    ['fr-alert', '📢 FR-Alert', 'Relais manuel des alertes reçues sur les téléphones'],
    ['main-courante', '📋 Main courante des signalements', 'Page imprimable des signalements'],
    ['bipper', '📟 Alertes Bipper / GerMaCrise', 'Envoi d’alertes aux pagers'],
    ['feux', '🔥 Feux actifs (satellite)', 'Couche des foyers NASA FIRMS, alertes sur la zone et envoi radio'],
    ['fiche-papier', '🖨️ Fiche papier de secours', 'Page imprimable : annuaire des canaux et nœuds connus (positions arrondies, comme la carte publique)'],
  ];
  const inter = (attr, coche, titre, texte, extra = '') => `<div class="carte-fonction"><label class="interrupteur"><input type="checkbox" ${attr} ${coche ? 'checked' : ''}><span class="glissiere"></span></label><div class="texte-fonction"><b>${titre}</b><small>${texte}</small>${extra}</div></div>`;
  const patUrl = (vars.PAT_URL && vars.PAT_URL.valeur) || '';
  const wlBloc = !ad ? '' : `
    <div class="carte-fonction"><span class="icone-fonction">✉️</span><div class="texte-fonction"><b>Winlink</b><small>Messagerie radioamateur dans la section ADRASEC, par Pat (client Winlink libre). Rédiger et lancer une session : radioamateurs licenciés seulement.</small>
      ${wl && wl.configure ? `<div class="etat-fonction">${wl.joignable ? '<span class="pastille ok">✔ Pat joignable</span>' : `<span class="pastille critique">✖ Pat injoignable</span> <small>${esc(wl.erreur || '')}</small>`}</div>` : '<div class="etat-fonction"><span class="pastille">Pas encore activé</span></div>'}
      <ol class="etapes-fonction">
        <li>Sur le serveur, dans le dossier de la carte : <span class="mono">docker compose --profile winlink up -d</span> (lance Pat).</li>
        <li>Réglez la station dans Pat (indicatif, mot de passe Winlink, locator) : <span class="mono">http://127.0.0.1:8081/ui/config</span> sur le serveur. La carte ne voit jamais ce mot de passe.</li>
        <li>Ici : <label class="ligne-mini">Adresse de Pat <input data-pat-url value="${esc(patUrl || 'http://pat:8080')}" placeholder="http://pat:8080"></label> <label class="ligne-mini">Indicatif de la station <input data-notion="indicatif" data-pat-ind value="${esc((vars.PAT_INDICATIF && vars.PAT_INDICATIF.valeur) || '')}" placeholder="F4ABC" size="9"></label>
          <button type="button" data-wl-activer class="principal">${patUrl ? 'Enregistrer' : 'Activer Winlink'}</button>${patUrl ? ' <button type="button" data-wl-couper>Désactiver</button>' : ''}<br><small>La carte redémarre (quelques secondes) pour prendre le réglage.</small></li>
      </ol></div></div>`;
  d.innerHTML = `<button class="fermer" type="button" data-fermer title="Fermer">×</button><h3>🎚️ Fonctions de la carte</h3>
    <p class="note">Activez ou masquez une fonction d’un clic. Les changements valent pour tous les utilisateurs de cette carte.</p>
    ${ad ? `<h4>Modules</h4>
    ${inter('data-adrasec', ad.actif, `🛰️ Section ${esc(ad.nom || 'ADRASEC')}`, 'Espace réservé aux membres de l’ADRASEC : main courante, radiogoniométrie (recherche de balise), équipes, Winlink. Une fois activée, ajoutez les membres dans la section, onglet ⚙️ Gestion.', '<div class="actions-fonction"><a class="bouton" href="adrasec" target="_blank" rel="noopener">Ouvrir la section ↗</a></div>')}
    ${wlBloc}` : ''}
    <h4>Fonctions affichées</h4>
    <div class="grille-fonctions">${LISTE.map(([k, t, x]) => inter(`data-f="${k}"`, !m.includes(k), t, esc(x))).join('')}</div>
    <p class="note">La vigilance Météo-France reste toujours affichée.</p>
    <p class="erreur" data-retour></p>`;
  d.querySelector('[data-fermer]').onclick = () => d.close();
  const retour = (t) => { d.querySelector('[data-retour]').textContent = t; };
  const ca = d.querySelector('[data-adrasec]');
  if (ca) ca.onchange = async () => {
    try { await postJson('/api/adrasec/reglages', { actif: ca.checked }, 'PUT'); annonce(ca.checked ? '✔ Section ADRASEC activée : ajoutez les membres dans la section, onglet Gestion' : 'Section ADRASEC désactivée', 'ok'); const l = $('#outil-adrasec'); if (l) l.hidden = false; } catch (e) { ca.checked = !ca.checked; retour(e.message); }
  };
  for (const c of d.querySelectorAll('[data-f]')) c.onchange = async () => {
    const masquees = [...d.querySelectorAll('[data-f]')].filter((x) => !x.checked).map((x) => x.dataset.f);
    try { const r = await postJson('/api/fonctions-masquees', { masquees }); etat.config.fonctionsMasquees = r.masquees; appliquerFonctionsMasquees(); annonce('✔ Fonctions affichées enregistrées', 'ok'); } catch (e) { c.checked = !c.checked; retour(e.message); }
  };
  const ba = d.querySelector('[data-wl-activer]'), bc = d.querySelector('[data-wl-couper]');
  const enregistrerWl = async (variables) => {
    try { await postJson('/api/reglages/variables', { variables }); d.querySelector('.etapes-fonction').innerHTML = '<div class="alerte info-lecture">Enregistré : redémarrage de la carte… la page se recharge.</div>'; setTimeout(() => location.reload(), 9000); } catch (e) { retour(e.message); }
  };
  if (ba) ba.onclick = () => { const u = d.querySelector('[data-pat-url]').value.trim(); if (!/^https?:\/\/[^\s]+$/.test(u)) { retour('Adresse de Pat : http://pat:8080 (service du docker-compose) ou http://adresse:port'); return; } enregistrerWl({ PAT_URL: u, PAT_INDICATIF: d.querySelector('[data-pat-ind]').value.trim().toUpperCase() || null }); };
  if (bc) bc.onclick = () => enregistrerWl({ PAT_URL: null });
}

// Réglages › Fonctions affichées : l'administrateur masque des fonctions pour tous les utilisateurs de la carte
function dlgFonctionsMasquees() {
  const LISTE = [
    ['signalements', '🚩 Signalements', 'événements signalés sur la carte (route inondée…), leur couche et « Signaler un événement ici »'],
    ['vigipirate', '🛡️ Vigipirate', 'niveau affiché dans le bandeau et dans les alertes officielles'],
    ['fr-alert', '📢 FR-Alert', 'relais manuel des alertes reçues sur les téléphones'],
    ['main-courante', '📋 Main courante', 'page imprimable des signalements'],
    ['bipper', '📟 Alertes Bipper / GerMaCrise', 'envoi d’alertes aux pagers'],
    ['feux', '🔥 Feux actifs (satellite)', 'couche des foyers NASA FIRMS, alertes sur la zone et envoi radio'],
    ['fiche-papier', '🖨️ Fiche papier de secours', 'page imprimable : annuaire des canaux et nœuds connus (positions arrondies, comme la carte publique)'],
  ];
  let d = document.getElementById('dlg-fonctions');
  if (!d) { d = document.createElement('dialog'); d.id = 'dlg-fonctions'; d.className = 'large'; document.body.appendChild(d); }
  const m = (etat.config && etat.config.fonctionsMasquees) || [];
  d.innerHTML = `<button class="fermer" type="button" data-fermer title="Fermer">×</button><h3>👁️ Fonctions affichées</h3>
    <p class="note">Décochez ce que les utilisateurs de cette carte ne doivent pas voir. La vigilance Météo-France reste toujours affichée. Valeur de départ possible dans le .env : <span class="mono">FONCTIONS_MASQUEES=signalements,vigipirate,fr-alert,main-courante,bipper</span>.</p>
    <div class="parametres">${LISTE.map(([k, t, x]) => `<label class="case ligne-entiere"><input type="checkbox" data-f="${k}" ${m.includes(k) ? '' : 'checked'}> <b>${t}</b> <small>${esc(x)}</small></label>`).join('')}</div>
    <div class="actions-prop"><button type="button" class="principal" data-ok>Enregistrer</button></div><p class="erreur" data-retour></p>`;
  d.querySelector('[data-fermer]').onclick = () => d.close();
  d.querySelector('[data-ok]').onclick = async () => {
    const masquees = [...d.querySelectorAll('[data-f]')].filter((x) => !x.checked).map((x) => x.dataset.f);
    try { const r = await postJson('/api/fonctions-masquees', { masquees }); etat.config.fonctionsMasquees = r.masquees; appliquerFonctionsMasquees(); d.close(); annonce('✔ Fonctions affichées enregistrées'); } catch (e) { d.querySelector('[data-retour]').textContent = e.message; }
  };
  d.showModal();
}

'use strict';
// Responsable d'un nœud : la personne qui en répond (nom ou indicatif libre, ou un compte de la carte), avec un
// contact facultatif. Visible des membres connectés seulement (jamais sur la carte publique) ; le contact, des
// seuls gestionnaires. Modifiable par qui peut gérer le nœud. Un administrateur peut en plus donner au compte
// choisi le droit de régler ce nœud (le nœud entre alors dans le secteur du compte).
const path = require('path');
const { ecrireSur, lireJson } = require('./fichiers');

function creerResponsables({ config, comptes, journal = () => {} }) {
  const fichier = path.join(path.dirname(config.fichierBase), 'noeuds-responsables.json');
  let table = {};
  try { const d = lireJson(fichier); if (d && typeof d === 'object') table = d; } catch { /* aucun */ }
  const sauver = () => ecrireSur(fichier, JSON.stringify(table));
  const cle = (id) => (/^[0-9a-f]{64}$/i.test(String(id)) ? String(id).toUpperCase() : String(Number(id) >>> 0));
  const texte = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

  function nomCompte(id) {
    const c = comptes.lister().find((x) => x.id === Number(id));
    return c ? (c.indicatif ? `${c.identifiant} (${c.indicatif})` : c.identifiant) : null;
  }
  // Vue pour un membre (sans contact) ou un gestionnaire (avec contact). « preuve » (méthode + heure) est un badge
  // de confiance, jamais sensible : visible de tous les membres, pas seulement des gestionnaires (contrairement au
  // contact), pour qu'une entrée prouvée par radio se distingue visuellement d'une entrée simplement déclarée.
  function liste({ avecContact = false } = {}) {
    const o = {};
    for (const [k, r] of Object.entries(table)) {
      o[k] = { personne: r.personne || nomCompte(r.compteId) || null, compte: r.compteId ? nomCompte(r.compteId) : null, compteId: r.compteId || null, depuis: r.heure, par: r.par, preuve: r.preuve || null };
      if (avecContact && r.contact) o[k].contact = r.contact;
    }
    return o;
  }
  // « preuve » n'est JAMAIS lu depuis un corps de requête (voir server.js, la route publique ne le transmet pas) :
  // seul un appelant interne de confiance (ex. revendication.js, après vérification de l'émetteur radio réel) peut
  // le fixer, via ce troisième paramètre d'options et non via les champs utilisateur du deuxième paramètre.
  function definir(id, { personne, compteId, contact, droit } = {}, { auteur, admin, preuve } = {}) {
    const k = cle(id);
    const p = texte(personne, 60), c = texte(contact, 120);
    const cid = compteId ? Number(compteId) : null;
    if (cid && !comptes.lister().some((x) => x.id === cid)) throw new Error('Compte inconnu : il a peut-être été supprimé, rechargez la page');
    if (!p && !cid) {
      if (table[k]) { delete table[k]; sauver(); journal(`[Responsables] ${k} : responsable retiré par ${auteur}`); }
      return null;
    }
    // Le badge « prouvé par radio » ne survit que si la personne associée ne change pas (ex. un gestionnaire qui
    // corrige juste le contact) : un changement de personne ou de compte est une nouvelle association, jamais
    // prouvée tant qu'une nouvelle revendication radio n'a pas réussi.
    const ancien = table[k];
    const memePersonne = ancien && (ancien.personne || null) === (p || null) && (ancien.compteId || null) === (cid || null);
    table[k] = { personne: p || null, compteId: cid, contact: c || null, heure: Date.now(), par: auteur, preuve: preuve || (memePersonne && ancien.preuve) || null };
    sauver();
    let droitDonne = false;
    if (droit && cid) {
      if (!admin) throw new Error('Seul un administrateur peut donner le droit de régler un nœud');
      const compte = comptes.lister().find((x) => x.id === cid);
      if (compte.role !== 'admin') {
        const l = new Set(compte.noeuds || []); l.add(k);
        comptes.changerNoeuds(cid, [...l]);
        droitDonne = true;
      }
    }
    journal(`[Responsables] ${k} : ${p || nomCompte(cid)} par ${auteur}${droitDonne ? ' (droit de réglage donné)' : ''}${table[k].preuve ? ' (preuve radio)' : ''}`);
    return { ...liste({ avecContact: true })[k], droitDonne };
  }
  // Nœud renuméroté : le responsable suit le nouveau numéro
  function remplacerNoeud(ancien, nouveau) {
    const a = cle(ancien), n = cle(nouveau);
    if (table[a] && !table[n]) { table[n] = table[a]; delete table[a]; sauver(); }
  }
  return { liste, definir, remplacerNoeud };
}

module.exports = { creerResponsables };

'use strict';
// Revendication de propriété d'un nœud par preuve radio (spec « 8 fonctionnalités meshrank.net », point 7,
// version simplifiée validée par Olivier lors du cadrage). S'appuie sur responsables.js, qui gère déjà
// l'association nœud ↔ responsable : il ne manquait que l'étape de preuve (aujourd'hui, n'importe quel
// gestionnaire peut écrire n'importe quel nom sur n'importe quel nœud). Ici, un membre connecté — pas forcément
// déjà gestionnaire de ce nœud — peut le revendiquer lui-même, à condition de prouver qu'il émet bien depuis ce
// nœud.
//
// Principe : un code à usage unique est généré, affiché au demandeur, qui l'envoie en texte depuis SON nœud (sur
// n'importe quel canal que la carte déchiffre). La carte valide uniquement si :
//  1. le texte reçu correspond exactement au code en attente pour ce nœud, et
//  2. l'ÉMETTEUR RÉEL du paquet reçu (evt.de, jamais une valeur lue dans le texte lui-même) est bien ce nœud.
// Le point 2 est la seule chose qui empêche un tiers à portée radio du nœud revendiqué de simplement entendre le
// code sur le canal et de le renvoyer depuis son propre nœud pour usurper la revendication (rejeu) : ne jamais
// affaiblir cette vérification par la suite, même pour « simplifier » le code.
//
// Jeton à usage unique, à courte durée de vie : gardé EN MÉMOIRE SEULEMENT, jamais écrit en base durable ni dans
// un journal persistant (ce n'est pas un secret au sens PSK/clé, mais autant éviter qu'il traîne). Un redémarrage
// du serveur pendant la fenêtre perd la revendication en cours : le demandeur la relance, ce n'est pas plus grave
// qu'un rechargement de page.
//
// Un nœud dont le canal n'est pas déchiffré par la carte (clé inconnue) ne pourra jamais être prouvé ainsi : le
// paquet n'arrivera jamais jusqu'au pipeline texte (voir server.js, evt.port === 'texte'). C'est un repli silencieux
// mais attendu, pas une anomalie à corriger ici ; l'écran du demandeur doit l'expliquer clairement.

const DUREE_MS = 20 * 60 * 1000; // 20 min pour envoyer le code depuis le nœud
const MAX_ACTIFS = 200; // garde-fou mémoire : une revendication par nœud, mais jamais un nombre illimité de nœuds en attente
// Alphabet sans caractères ambigus à la voix/au clavier radio (pas de 0/O, 1/I/L)
const CARACTERES = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function genererCode(longueur = 7) {
  let c = '';
  for (let i = 0; i < longueur; i++) c += CARACTERES[Math.floor(Math.random() * CARACTERES.length)];
  return c;
}

function creerRevendication({ responsables, journal = () => {}, notifier = () => {} }) {
  const enCours = new Map(); // num -> { code, pseudo, contact, debut, expire, demandePar, confirme }

  function purgerExpires() {
    const maintenant = Date.now();
    for (const [num, r] of enCours) if (maintenant > r.expire + 3600000) enCours.delete(num); // gardé 1 h après expiration (affichage « expiré »), puis oublié
  }

  function demarrer(num, { pseudo, contact } = {}, { auteur } = {}) {
    purgerExpires();
    const p = String(pseudo || '').trim().slice(0, 60);
    if (!p) throw new Error('Indiquez un nom ou un indicatif pour cette revendication');
    if (!enCours.has(num) && enCours.size >= MAX_ACTIFS) throw new Error('Trop de revendications en attente sur la carte, réessayez plus tard');
    const debut = Date.now();
    const r = { code: genererCode(), pseudo: p, contact: String(contact || '').trim().slice(0, 120) || null, debut, expire: debut + DUREE_MS, demandePar: auteur || null, confirme: false };
    enCours.set(num, r);
    journal(`[Revendication] code demandé pour le nœud ${num} par ${auteur || '?'}`);
    return etat(num);
  }

  function etat(num) {
    purgerExpires();
    const r = enCours.get(num);
    if (!r) return { enCours: false };
    return { enCours: Date.now() <= r.expire || !r.confirme, code: r.code, pseudo: r.pseudo, debut: r.debut, expire: r.expire, expiree: Date.now() > r.expire && !r.confirme, confirme: !!r.confirme };
  }

  function annuler(num) { enCours.delete(num); }

  // Écouteur sur le pipeline evt.port === 'texte' (même point d'accroche que appel-cq.js, equipes.js, adrasec.js
  // dans server.js) : jamais appelé sur autre chose qu'un paquet texte déjà déchiffré par la carte.
  function texteRecu(evt) {
    if (evt.de == null || !evt.texte) return;
    const num = evt.de >>> 0;
    purgerExpires();
    const r = enCours.get(num);
    if (!r || r.confirme || Date.now() > r.expire) return;
    // Comparaison stricte sur le texte reçu, émetteur réel du paquet déjà garanti par la clé de la Map (num = evt.de) —
    // voir le commentaire de sécurité en tête de ce fichier : ne jamais vérifier sur autre chose que evt.de.
    if (String(evt.texte).trim().toUpperCase() !== r.code) return;
    try {
      responsables.definir(num, { personne: r.pseudo, contact: r.contact }, {
        auteur: r.demandePar || r.pseudo,
        admin: false,
        preuve: { methode: 'radio', heure: Date.now() },
      });
      r.confirme = true;
      journal(`[Revendication] nœud ${num} revendiqué par preuve radio (${r.pseudo})`);
      try { notifier(); } catch { /* diffusion facultative */ }
    } catch (e) {
      journal(`[Revendication] association refusée pour le nœud ${num} :`, e.message);
    }
  }

  return { demarrer, etat, annuler, texteRecu, DUREE_MS };
}

module.exports = { creerRevendication, DUREE_MS };

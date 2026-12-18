'use strict';
// Masquage personnel d'une alerte du tableau de bord : contrairement à l'acquittement (acquittements.js), qui masque
// une alerte pour TOUT LE MONDE sur décision d'un gestionnaire, ce mécanisme permet à N'IMPORTE QUEL compte connecté
// (membre simple inclus) de masquer une alerte qui le gêne, UNIQUEMENT pour lui-même. Les autres comptes (y compris
// les gestionnaires) continuent de voir l'alerte normalement ; un acquittement global reste, lui, inchangé.
// Stockage persistant côté serveur (pas localStorage), indexé par (compte, clé), pour suivre le compte d'un appareil
// à l'autre. Même sémantique de réapparition que l'acquittement : un changement de « depuis » (nouvel épisode) rend
// le masquage caduc, même s'il était « toujours ».
const { ecrireSur, lireJson } = require('./fichiers');
const path = require('path');

// correction (sécurité) : sans plafond, un seul compte membre pouvait créer des milliers de masquages (clés
// inventées, « depuis » de plusieurs Ko) : le fichier, réécrit en entier et de façon synchrone à chaque appel,
// atteignait 25 Mo en 2 minutes et bloquait tout le serveur. Plafond par compte (les plus anciens sont oubliés, rien
// n'est refusé à l'utilisateur) et « depuis » limité à une date en millisecondes.
const MAX_PAR_COMPTE = 300;
const dateOuNull = (v) => { const n = Number(v); return v != null && v !== '' && Number.isFinite(n) && n > 0 ? n : null; };

function cleCompte(compteId, cle) {
  return `${compteId}::${String(cle || '').trim().slice(0, 120)}`;
}

function creerMasquagesPersonnels(dossier) {
  const fichier = path.join(dossier, 'masquages-personnels.json');
  let donnees = {};
  try { donnees = lireJson(fichier); } catch { /* premier démarrage */ }
  const sauver = () => { try { ecrireSur(fichier, JSON.stringify(donnees)); } catch { /* disque plein */ } };
  // Ménage : masquages expirés, ou « toujours » oubliés depuis très longtemps (6 mois) — même règle que acquittements.js
  const purger = () => {
    const maintenant = Date.now();
    for (const [k, m] of Object.entries(donnees)) {
      if ((m.jusqua && m.jusqua < maintenant) || maintenant - m.le > 180 * 86400000) delete donnees[k];
    }
  };

  return {
    // Masque une alerte pour un seul compte (compteId), pour « duree » heures (vide/0/null = toujours, jusqu'au
    // prochain épisode). depuis = la date « depuis » actuelle de l'alerte, pour détecter plus tard un nouvel épisode.
    masquer(compteId, cle, depuis, duree) {
      compteId = Number(compteId);
      cle = String(cle || '').trim().slice(0, 120);
      if (!compteId || !Number.isFinite(compteId)) throw new Error('Compte manquant');
      if (!cle) throw new Error('Clé d’alerte manquante');
      const h = duree === undefined || duree === null || duree === '' ? null : Number(duree);
      if (h != null && (!Number.isFinite(h) || h <= 0 || h > 24 * 90)) throw new Error('Durée invalide (en heures, ou vide pour « toujours »)');
      const k = cleCompte(compteId, cle);
      // Plafond atteint : on oublie le masquage le plus ancien de CE compte (jamais celui d'un autre)
      const miens = Object.entries(donnees).filter(([kk, m]) => m.compteId === compteId && kk !== k);
      if (miens.length >= MAX_PAR_COMPTE) {
        miens.sort((x, y) => (x[1].le || 0) - (y[1].le || 0));
        for (const [kk] of miens.slice(0, miens.length - MAX_PAR_COMPTE + 1)) delete donnees[kk];
      }
      donnees[k] = { compteId, cle, depuis: dateOuNull(depuis), jusqua: h ? Date.now() + h * 3600000 : null, le: Date.now() };
      sauver();
      return donnees[k];
    },
    // Annule le masquage personnel d'un compte : l'alerte lui réapparaît tout de suite
    annuler(compteId, cle) {
      const k = cleCompte(compteId, cle);
      if (!donnees[k]) return false;
      delete donnees[k]; sauver();
      return true;
    },
    // true si l'alerte (clé + date de début d'épisode) est actuellement masquée pour CE compte précisément
    estMasquee(compteId, cle, depuis) {
      const m = donnees[cleCompte(compteId, cle)];
      if (!m) return false;
      if (m.jusqua && m.jusqua < Date.now()) return false;
      if (m.depuis && depuis && m.depuis !== depuis) return false; // nouvel épisode : masquage caduc
      return true;
    },
    // Sépare une liste d'alertes (chacune avec .cle et .depuis) en visibles / masquées, pour UN compte donné.
    // N'affecte jamais les autres comptes : chaque appel est propre au compteId passé.
    filtrer(compteId, alertes) {
      purger();
      const visibles = [], masquees = [];
      for (const a of alertes || []) {
        if (a.cle && this.estMasquee(compteId, a.cle, a.depuis)) masquees.push(a);
        else visibles.push(a);
      }
      return { visibles, masquees };
    },
    // Liste des clés actuellement masquées pour un compte (pour l'envoyer au navigateur à la connexion, et filtrer
    // côté client sans dépendre de la diffusion WebSocket, qui est la même pour tous les comptes connectés)
    deCompte(compteId) {
      purger();
      const r = {};
      for (const m of Object.values(donnees)) if (m.compteId === Number(compteId)) r[m.cle] = { depuis: m.depuis, jusqua: m.jusqua };
      return r;
    },
  };
}
module.exports = { creerMasquagesPersonnels };

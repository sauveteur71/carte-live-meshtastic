'use strict';
// Acquittement (accusé de réception) d'une alerte du tableau de bord : masque l'alerte pour tout le monde,
// pour une durée choisie (expiration) ou « toujours » — c'est-à-dire jusqu'à ce qu'un nouvel épisode démarre.
// Une alerte garde la même clé stable tant qu'elle dure (ex. « batterie:123 », « mc-capteur-retard:abcd ») mais
// porte aussi une date « depuis » qui revient à « maintenant » quand elle réapparaît après avoir disparu : c'est
// ce changement de « depuis » qui rend caduc un acquittement « toujours » sans qu'il faille y repenser à la main.
const { ecrireSur, lireJson } = require('./fichiers');
const path = require('path');

// correction (sécurité) : « depuis » limité à une date en millisecondes (un texte de plusieurs Ko était gardé tel
// quel) et nombre total d'acquittements plafonné (les plus anciens sont oubliés), comme masquages-personnels.js.
const MAX_ACQUITTEMENTS = 2000;
const dateOuNull = (v) => { const n = Number(v); return v != null && v !== '' && Number.isFinite(n) && n > 0 ? n : null; };

function creerAcquittements(dossier) {
  const fichier = path.join(dossier, 'acquittements.json');
  let donnees = {};
  try { donnees = lireJson(fichier); } catch { /* premier démarrage */ }
  const sauver = () => { try { ecrireSur(fichier, JSON.stringify(donnees)); } catch { /* disque plein */ } };
  // Ménage : acquittements expirés, ou « toujours » oubliés depuis très longtemps (6 mois) — pas de purge sur une
  // simple absence ponctuelle de l'alerte dans la liste, pour ne pas faire réapparaître un acquittement par un
  // creux passager de calcul plutôt qu'une vraie fin d'épisode (qui, elle, change « depuis » et suffit déjà).
  const purger = () => {
    const maintenant = Date.now();
    for (const [cle, a] of Object.entries(donnees)) {
      if ((a.jusqua && a.jusqua < maintenant) || maintenant - a.le > 180 * 86400000) delete donnees[cle];
    }
  };

  return {
    // Acquitte une alerte identifiée par sa clé stable, pour « duree » heures (vide/0/null = toujours, jusqu'au
    // prochain épisode). depuis = la date « depuis » actuelle de l'alerte, pour détecter plus tard un nouvel épisode.
    acquitter(cle, depuis, duree, par) {
      cle = String(cle || '').trim().slice(0, 120);
      if (!cle) throw new Error('Clé d’alerte manquante');
      const h = duree === undefined || duree === null || duree === '' ? null : Number(duree);
      if (h != null && (!Number.isFinite(h) || h <= 0 || h > 24 * 90)) throw new Error('Durée invalide (en heures, ou vide pour « toujours »)');
      const autres = Object.keys(donnees).filter((k) => k !== cle);
      if (autres.length >= MAX_ACQUITTEMENTS) {
        autres.sort((x, y) => (donnees[x].le || 0) - (donnees[y].le || 0));
        for (const k of autres.slice(0, autres.length - MAX_ACQUITTEMENTS + 1)) delete donnees[k];
      }
      donnees[cle] = { depuis: dateOuNull(depuis), jusqua: h ? Date.now() + h * 3600000 : null, par: par ? String(par).slice(0, 80) : null, le: Date.now() };
      sauver();
      return donnees[cle];
    },
    // Annule un acquittement : l'alerte réapparaît tout de suite
    annuler(cle) {
      cle = String(cle || '');
      if (!donnees[cle]) return false;
      delete donnees[cle]; sauver();
      return true;
    },
    // true si l'alerte (clé + date de début d'épisode) est actuellement masquée
    estAcquittee(cle, depuis) {
      const a = donnees[String(cle || '')];
      if (!a) return false;
      if (a.jusqua && a.jusqua < Date.now()) return false;
      if (a.depuis && depuis && a.depuis !== depuis) return false; // nouvel épisode : acquittement caduc
      return true;
    },
    // Sépare une liste d'alertes (chacune avec .cle et .depuis) en visibles / masquées par acquittement
    filtrer(alertes) {
      purger();
      const visibles = [], acquittees = [];
      for (const a of alertes || []) {
        const d = donnees[String(a.cle || '')];
        if (d && this.estAcquittee(a.cle, a.depuis)) acquittees.push({ ...a, acquittement: d });
        else visibles.push(a);
      }
      return { visibles, acquittees };
    },
    toutes: () => donnees,
  };
}
module.exports = { creerAcquittements };

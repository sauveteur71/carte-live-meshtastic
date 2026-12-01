'use strict';
// Détection d'un message « alerte » : quel que soit le canal Meshtastic ou MeshCore d'où il vient, un message
// reconnu comme une alerte doit remonter en priorité dans l'interface (liste des messages), au lieu d'être noyé
// dans le flux normal. Rien dans le projet ne marquait déjà un message ainsi avant cette fonction : on retient
// trois critères cumulables, chacun suffisant à lui seul, choisis pour couvrir aussi bien un message envoyé
// depuis cette carte (bouton « 🆘 balise d'alerte », voir balises.js) qu'un message tapé à la main sur un autre
// client Meshtastic ou MeshCore du réseau :
//
//  1. Marqueur explicite : le message commence par l'émoji 🆘 (SOS), ajouté automatiquement par la carte quand
//     une balise est marquée « alerte » ou quand un expéditeur coche « Marquer comme alerte » en écrivant un
//     message libre. Peu coûteux en octets (4 sur LoRa), visible sur n'importe quel client, sans barrière de
//     langue : c'est le critère le plus fiable, à privilégier.
//  2. Canal dédié : les canaux déjà utilisés par la carte pour diffuser ses propres alertes officielles
//     (vigilance météo, Vigipirate, FR-Alert : voir alertes-officielles.js, réglage « canaux ») sont traités
//     comme des canaux d'alerte pour tout message qui y circule, pas seulement ceux envoyés par la carte.
//  3. Mot-clé en tête de message : un mot de la liste réglable ci-dessous (SOS, URGENCE, SECOURS…), en tout
//     premier mot du message (accents et majuscules ignorés). Volontairement limité au premier mot : un message
//     qui parle d'« urgence » au milieu d'une phrase ordinaire ne doit pas remonter à tort.
//
// Aucun de ces critères n'est scientifique : une estimation raisonnable, documentée, modifiable par l'administrateur
// (réglages dans alertes-messages.json), jamais une certitude. Un message mal classé reste lisible normalement.

const path = require('path');
const { ecrireSur, lireJson } = require('./fichiers');

const MARQUEUR = '🆘';

// Par défaut (édition France) : mots-clés francophones usuels en situation de crise. Modifiable par l'administrateur.
const MOTS_CLES_DEFAUT = ['sos', 'urgence', 'secours', 'danger', 'evacuation', 'evacuez'];

// Sans accents, sans majuscules, lettres et chiffres seulement (même esprit que normaliserRecherche côté interface)
function normaliser(t) {
  return String(t ?? '')
    .normalize('NFD').replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

// Premier mot du texte (après avoir ignoré le marqueur explicite et les espaces), normalisé
function premierMot(texte) {
  const sansMarqueur = String(texte ?? '').replace(new RegExp('^\\s*' + MARQUEUR + '\\s*'), '');
  const n = normaliser(sansMarqueur);
  return n ? n.split(' ')[0] : '';
}

// Un message est-il une alerte ? texte : contenu du message ; canal : son canal (diffusion) ou null (direct).
// motsCles et canauxDedies : réglages actuels (voir creerAlertesMessages ci-dessous).
function estAlerteMessage({ texte, canal } = {}, { motsCles = MOTS_CLES_DEFAUT, canauxDedies = [] } = {}) {
  const t = String(texte ?? '');
  if (t.trimStart().startsWith(MARQUEUR)) return { alerte: true, motif: 'marquage' };
  if (canal && canauxDedies.some((c) => String(c).toLowerCase() === String(canal).toLowerCase())) {
    return { alerte: true, motif: 'canal' };
  }
  const mot = premierMot(t);
  if (mot && motsCles.some((m) => normaliser(m) === mot)) return { alerte: true, motif: 'mot-cle' };
  return { alerte: false, motif: null };
}

function creerAlertesMessages({ config, journal = () => {}, motsClesDefaut = MOTS_CLES_DEFAUT, canauxDediesDefaut = [] }) {
  const fichier = path.join(path.dirname(config.fichierBase), 'alertes-messages.json');
  let r = { motsCles: motsClesDefaut, canauxDedies: canauxDediesDefaut };
  try { r = { ...r, ...lireJson(fichier) }; } catch { /* premier démarrage : valeurs par défaut */ }

  function enregistrer(b) {
    const n = { ...r };
    if (b.motsCles !== undefined) {
      if (!Array.isArray(b.motsCles)) throw new Error('Mots-clés : liste attendue');
      n.motsCles = [...new Set(b.motsCles.map((m) => String(m).slice(0, 40).trim()).filter(Boolean))].slice(0, 40);
    }
    if (b.canauxDedies !== undefined) {
      if (!Array.isArray(b.canauxDedies)) throw new Error('Canaux dédiés : liste attendue');
      n.canauxDedies = [...new Set(b.canauxDedies.map((c) => String(c).slice(0, 40).trim()).filter(Boolean))].slice(0, 20);
    }
    r = n;
    try { ecrireSur(fichier, JSON.stringify(r, null, 1)); } catch (e) { journal('[Alertes messages] enregistrement impossible :', e.message); }
    return { ...r };
  }

  return {
    MARQUEUR,
    lire: () => ({ ...r }),
    enregistrer,
    // reglages() toujours à jour : à passer à estAlerteMessage pour chaque message affiché
    estAlerte: (m) => estAlerteMessage(m, r),
  };
}

module.exports = { creerAlertesMessages, estAlerteMessage, normaliser, premierMot, MARQUEUR, MOTS_CLES_DEFAUT };

'use strict';
// Appel CQ communautaire : un membre connecté lance un appel radio sur un canal ; la carte envoie le message
// (réutilise administration.envoyerTexte tel quel), ouvre une fenêtre de réponse limitée et range au vol, dans
// un journal de QSO, toute réponse texte reçue sur ce canal pendant la fenêtre (même pipeline evt.port ===
// 'texte' que equipes.texteRecu / adrasec.texteRecu dans server.js).
//
// Un seul appel actif à la fois, pour toute la carte (pas par canal) : la structure d'état ne porte qu'un seul
// « enCours », volontairement — sur un canal partagé au duty cycle réglementé (ISM 868 MHz), laisser plusieurs
// appels se chevaucher serait la pire chose à permettre. Le garde-fou anti-réflexe (un bénévole qui reclique)
// est celui déjà en place dans server.js pour les messages-balises (ENVOI_BALISE_COOLDOWN_MS /
// derniereBalisePar) : on le réutilise tel quel plutôt que d'en inventer un second.
const path = require('path');
const { ecrireSur, lireJson } = require('./fichiers');

const FENETRE_MS = 10 * 60 * 1000; // 10 min de réponse après l'appel
const MAX_REPONSES = 200;

function creerAppelCq({ config, administration, journal = () => {} }) {
  const fichier = path.join(path.dirname(config.fichierBase), 'appel-cq.json');
  let etatBrut = { enCours: null, reponses: [] };
  try { const l = lireJson(fichier); if (l && typeof l === 'object') etatBrut = { enCours: l.enCours || null, reponses: Array.isArray(l.reponses) ? l.reponses : [] }; } catch { /* aucun */ }
  // Paquet du message de lancement lui-même (réinjecté localement par administration.envoyerTexte pour
  // apparaître dans l'historique) : à ignorer dans le journal de QSO, ce n'est pas une réponse.
  let idPaquetLance = null;
  let minuterie = null;
  const ecrire = () => { try { ecrireSur(fichier, JSON.stringify(etatBrut)); } catch (e) { journal('[Appel CQ] enregistrement impossible :', e.message); } };
  // Un appel qui se lance est rare et important à retrouver après un redémarrage : écrit tout de suite. Les
  // réponses qui s'accumulent pendant la fenêtre peuvent, elles, arriver en rafale : écriture groupée (500 ms).
  const sauverBientot = () => { clearTimeout(minuterie); minuterie = setTimeout(ecrire, 500); };

  const actif = () => !!(etatBrut.enCours && Date.now() < etatBrut.enCours.fin);
  function etat() {
    return { enCours: actif() ? etatBrut.enCours : null, reponses: etatBrut.reponses.slice(-MAX_REPONSES) };
  }

  function lancer({ canal, auteur }) {
    if (actif()) throw new Error('Un appel est déjà en cours sur ce canal : attendez la fin de la fenêtre avant d’en relancer un.');
    const liste = administration.canaux();
    const index = Number(canal);
    const c = liste.find((x) => x.index === index);
    if (!c) throw new Error('Canal inconnu du module');
    const r = administration.envoyerTexte({ texte: `📻 Appel CQ lancé par ${auteur || 'un membre'} — répondez sur ce canal`, canal: index }, auteur);
    idPaquetLance = r.id;
    const debut = Date.now();
    etatBrut = { enCours: { canal: c.nom, canalIndex: index, debut, auteur: auteur || null, fin: debut + FENETRE_MS }, reponses: [] };
    ecrire();
    journal(`[Appel CQ] lancé sur ${c.nom} par ${auteur || '?'}`);
    return etat();
  }

  // Écouteur sur le pipeline evt.port === 'texte' (même point d'accroche que equipes.texteRecu / adrasec.texteRecu
  // dans server.js) : range la réponse dans le journal de QSO tant que la fenêtre est ouverte sur ce canal.
  function texteRecu(evt) {
    if (!actif() || evt.de == null) return;
    if (evt.idPaquet != null && evt.idPaquet === idPaquetLance) return; // écho local du message de lancement lui-même
    if (evt.canal !== etatBrut.enCours.canal) return;
    const num = evt.de >>> 0;
    etatBrut.reponses.push({ num, heure: evt.heure || Date.now(), snr: evt.snr != null ? evt.snr : null, texte: evt.texte ? String(evt.texte).slice(0, 80) : null });
    if (etatBrut.reponses.length > MAX_REPONSES) etatBrut.reponses = etatBrut.reponses.slice(-MAX_REPONSES);
    sauverBientot();
  }

  return { etat, lancer, texteRecu, FENETRE_MS };
}

module.exports = { creerAppelCq, FENETRE_MS };

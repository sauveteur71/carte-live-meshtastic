// Essais de l'appel CQ communautaire : node --test tests/appel-cq.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { creerAppelCq } = require('../src/appel-cq');

function monter() {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'appelcq-essai-'));
  const config = { fichierBase: path.join(dossier, 'carte-live.db') };
  const envois = [];
  const administration = {
    canaux: () => [{ index: 0, nom: 'LongFast' }, { index: 1, nom: 'Secours' }],
    envoyerTexte: (o, auteur) => { const id = envois.length + 1; envois.push({ ...o, auteur, id }); return { id, dest: 0xffffffff, canal: o.canal }; },
  };
  return { dossier, config, envois, appelCq: creerAppelCq({ config, administration }) };
}

test('aucun appel au départ', () => {
  const { appelCq } = monter();
  assert.equal(appelCq.etat().enCours, null);
  assert.deepEqual(appelCq.etat().reponses, []);
});

test('lancer un appel : envoie le texte sur le bon canal et ouvre une fenêtre', () => {
  const { appelCq, envois } = monter();
  const r = appelCq.lancer({ canal: 1, auteur: 'F4GLD' });
  assert.equal(envois.length, 1);
  assert.equal(envois[0].canal, 1);
  assert.match(envois[0].texte, /Appel CQ/);
  assert.equal(r.enCours.canal, 'Secours');
  assert.equal(r.enCours.auteur, 'F4GLD');
  assert.ok(r.enCours.fin > Date.now());
});

test('canal inconnu refusé', () => {
  const { appelCq } = monter();
  assert.throws(() => appelCq.lancer({ canal: 9, auteur: 'F4GLD' }), /Canal inconnu/);
});

test('un seul appel actif à la fois : un second lancement est refusé pendant la fenêtre', () => {
  const { appelCq } = monter();
  appelCq.lancer({ canal: 0, auteur: 'F4GLD' });
  assert.throws(() => appelCq.lancer({ canal: 0, auteur: 'Quelqu’un d’autre' }), /déjà en cours/);
});

test('une réponse sur le bon canal, hors écho du message de lancement, rejoint le journal de QSO', () => {
  const { appelCq } = monter();
  const r = appelCq.lancer({ canal: 0, auteur: 'F4GLD' });
  // Écho local du message envoyé par la carte elle-même (même idPaquet que l'envoi) : jamais une réponse
  appelCq.texteRecu({ port: 'texte', de: 1, idPaquet: 1, canal: r.enCours.canal, texte: 'écho', heure: Date.now() });
  assert.equal(appelCq.etat().reponses.length, 0);
  // Réponse d'un autre nœud, même canal : acceptée
  appelCq.texteRecu({ port: 'texte', de: 42, idPaquet: 2, canal: r.enCours.canal, texte: 'bien reçu', snr: 6.5, heure: Date.now() });
  assert.equal(appelCq.etat().reponses.length, 1);
  assert.equal(appelCq.etat().reponses[0].num, 42);
  assert.equal(appelCq.etat().reponses[0].snr, 6.5);
});

test('une réponse sur un autre canal que celui de l’appel est ignorée', () => {
  const { appelCq } = monter();
  appelCq.lancer({ canal: 0, auteur: 'F4GLD' }); // canal LongFast
  appelCq.texteRecu({ port: 'texte', de: 42, idPaquet: 2, canal: 'Secours', texte: 'hors canal', heure: Date.now() });
  assert.equal(appelCq.etat().reponses.length, 0);
});

test('hors fenêtre (appel expiré) : un nouvel appel redevient possible, et une réponse tardive est ignorée', () => {
  const { appelCq } = monter();
  const r = appelCq.lancer({ canal: 0, auteur: 'F4GLD' });
  r.enCours.fin = Date.now() - 1000; // fenêtre expirée (état interne, pas d'API publique pour avancer le temps)
  assert.equal(appelCq.etat().enCours, null); // plus actif
  appelCq.texteRecu({ port: 'texte', de: 42, idPaquet: 2, canal: 'LongFast', texte: 'trop tard', heure: Date.now() });
  assert.equal(appelCq.etat().reponses.length, 0);
  assert.doesNotThrow(() => appelCq.lancer({ canal: 0, auteur: 'F4GLD' })); // relancer est de nouveau permis
});

test('reprise après redémarrage : l’appel en cours est relu depuis le fichier JSON', () => {
  // Le lancement d'un appel est écrit sur disque tout de suite (contrairement aux réponses, qui s'accumulent en
  // rafale et sont groupées par une petite minuterie, comme administration.js le fait déjà pour ses accusés
  // d'envoi) : juste après lancer(), un redémarrage retrouve bien l'appel en cours.
  const { config } = monter();
  const envois = [];
  const administration = { canaux: () => [{ index: 0, nom: 'LongFast' }], envoyerTexte: (o, auteur) => { const id = envois.length + 1; envois.push({ ...o, auteur, id }); return { id }; } };
  const a1 = creerAppelCq({ config, administration });
  a1.lancer({ canal: 0, auteur: 'F4GLD' });
  const a2 = creerAppelCq({ config, administration }); // reconstruit comme après un redémarrage du serveur
  assert.equal(a2.etat().enCours.canal, 'LongFast');
  assert.equal(a2.etat().enCours.auteur, 'F4GLD');
});

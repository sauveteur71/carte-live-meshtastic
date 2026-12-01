// Essais du catalogue de messages-balises : node --test tests/balises.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { creerBalises, INTEGREES } = require('../src/balises');

function monter() {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'balises-essai-'));
  return { dossier, balises: creerBalises(dossier) };
}

test('catalogue intégré présent dès le départ, avec son pictogramme', () => {
  const { balises } = monter();
  const l = balises.liste();
  assert.equal(l.length, INTEGREES.length);
  assert.ok(l.every((b) => b.emoji));
  assert.ok(l.some((b) => b.id === 'evacuation' && b.alerte === true));
  assert.ok(l.some((b) => b.id === 'eau' && b.alerte === false));
});

test('ajout d’une balise personnalisée, reprise après redémarrage', () => {
  const { dossier, balises } = monter();
  const b = balises.enregistrer({ texte: 'Pont impraticable', icone: 'route', alerte: true }, 'admin');
  assert.equal(b.integre, false);
  assert.ok(b.id.startsWith('perso-'));
  assert.equal(balises.liste().length, INTEGREES.length + 1);

  const reprise = creerBalises(dossier);
  assert.equal(reprise.liste().length, INTEGREES.length + 1);
  assert.ok(reprise.obtenir(b.id));
});

test('modification d’une balise personnalisée existante (même id, pas de doublon)', () => {
  const { balises } = monter();
  const b = balises.enregistrer({ texte: 'Premier texte', icone: 'ok', alerte: false }, 'admin');
  balises.enregistrer({ id: b.id, texte: 'Texte corrigé', icone: 'ok', alerte: false }, 'admin');
  assert.equal(balises.liste().length, INTEGREES.length + 1);
  assert.equal(balises.obtenir(b.id).texte, 'Texte corrigé');
});

test('une balise intégrée ne peut pas être supprimée', () => {
  const { balises } = monter();
  assert.throws(() => balises.supprimer('evacuation'), /ne peut pas être supprimée/);
});

test('une balise personnalisée peut être supprimée', () => {
  const { balises } = monter();
  const b = balises.enregistrer({ texte: 'À retirer', icone: 'ok', alerte: false }, 'admin');
  balises.supprimer(b.id);
  assert.equal(balises.obtenir(b.id), undefined);
});

test('texte vide refusé', () => {
  const { balises } = monter();
  assert.throws(() => balises.enregistrer({ texte: '  ', icone: 'ok' }, 'admin'), /texte/);
});

test('texte trop long refusé (marge gardée pour le marqueur d’alerte à l’envoi)', () => {
  const { balises } = monter();
  const long = 'x'.repeat(195);
  assert.throws(() => balises.enregistrer({ texte: long, icone: 'ok' }, 'admin'), /trop long/);
});

test('pictogramme inconnu refusé', () => {
  const { balises } = monter();
  assert.throws(() => balises.enregistrer({ texte: 'Test', icone: 'inconnu' }, 'admin'), /Pictogramme inconnu/);
});

// Essais du badge « preuve » ajouté à responsables.js (revendication par preuve radio) : node --test tests/responsables.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { creerResponsables } = require('../src/responsables');

function monter() {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'responsables-essai-'));
  const config = { fichierBase: path.join(dossier, 'carte-live.db') };
  const comptes = { lister: () => [] };
  return creerResponsables({ config, comptes });
}

test('definir sans preuve : le champ preuve reste null', () => {
  const r = monter();
  r.definir(1, { personne: 'F4ABC' }, { auteur: 'Test' });
  assert.equal(r.liste()['1'].preuve, null);
});

test('definir avec preuve (appel interne, ex. revendication.js) : le badge apparaît', () => {
  const r = monter();
  r.definir(1, { personne: 'F4ABC' }, { auteur: 'Test', preuve: { methode: 'radio', heure: 123 } });
  assert.deepEqual(r.liste()['1'].preuve, { methode: 'radio', heure: 123 });
});

test('une correction de contact qui ne change pas la personne conserve le badge « preuve »', () => {
  const r = monter();
  r.definir(1, { personne: 'F4ABC' }, { auteur: 'Radio', preuve: { methode: 'radio', heure: 1 } });
  r.definir(1, { personne: 'F4ABC', contact: 'f4abc@example.org' }, { auteur: 'Gestionnaire' });
  assert.deepEqual(r.liste()['1'].preuve, { methode: 'radio', heure: 1 });
});

test('un changement de personne efface le badge « preuve » (nouvelle association, pas encore prouvée)', () => {
  const r = monter();
  r.definir(1, { personne: 'F4ABC' }, { auteur: 'Radio', preuve: { methode: 'radio', heure: 1 } });
  r.definir(1, { personne: 'F4XYZ' }, { auteur: 'Gestionnaire' });
  assert.equal(r.liste()['1'].preuve, null);
  assert.equal(r.liste()['1'].personne, 'F4XYZ');
});

test('le corps d’une requête utilisateur ne peut jamais fixer « preuve » lui-même (seul le 3e paramètre le peut)', () => {
  const r = monter();
  // Simule exactement ce que fait la route POST /api/noeuds/:num/responsable : req.body passé tel quel en 2e
  // paramètre, un objet d’options construit à la main en 3e paramètre (sans jamais y recopier le corps reçu).
  const corpsRequete = { personne: 'F4ABC', preuve: { methode: 'radio', heure: 999 } }; // tentative de triche
  r.definir(1, corpsRequete, { auteur: 'Gestionnaire', admin: false });
  assert.equal(r.liste()['1'].preuve, null);
});

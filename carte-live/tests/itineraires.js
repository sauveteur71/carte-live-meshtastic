// Itinéraires radio : logique pure de calcul de l'état d'un tronçon et d'un itinéraire complet
// node --test tests/itineraires.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { etatDepuisDernierVu, etatItineraire, FENETRE_VERT_H, FENETRE_ORANGE_H } = require('../src/itineraires');

const H = 3600000;
const MAINTENANT = Date.parse('2026-06-15T12:00:00Z');

test('tronçon jamais vu : rouge, sans dernier_vu', () => {
  assert.equal(etatDepuisDernierVu(null, MAINTENANT), 'rouge');
  assert.equal(etatDepuisDernierVu(undefined, MAINTENANT), 'rouge');
});

test('vert tant que la liaison a été vue dans la fenêtre verte (26 h)', () => {
  assert.equal(etatDepuisDernierVu(MAINTENANT, MAINTENANT), 'vert'); // à l’instant
  assert.equal(etatDepuisDernierVu(MAINTENANT - 1 * H, MAINTENANT), 'vert');
  assert.equal(etatDepuisDernierVu(MAINTENANT - FENETRE_VERT_H * H, MAINTENANT), 'vert'); // pile à la limite : encore vert
});

test('orange entre la fenêtre verte et la fenêtre orange (26 h à 72 h)', () => {
  assert.equal(etatDepuisDernierVu(MAINTENANT - (FENETRE_VERT_H + 0.01) * H, MAINTENANT), 'orange');
  assert.equal(etatDepuisDernierVu(MAINTENANT - 48 * H, MAINTENANT), 'orange');
  assert.equal(etatDepuisDernierVu(MAINTENANT - FENETRE_ORANGE_H * H, MAINTENANT), 'orange'); // pile à la limite : encore orange
});

test('rouge au-delà de la fenêtre orange (plus de 72 h)', () => {
  assert.equal(etatDepuisDernierVu(MAINTENANT - (FENETRE_ORANGE_H + 0.01) * H, MAINTENANT), 'rouge');
  assert.equal(etatDepuisDernierVu(MAINTENANT - 30 * 24 * H, MAINTENANT), 'rouge');
});

test('un dernier_vu dans le futur (horloge d’un nœud en avance) ne casse rien : reste vert', () => {
  assert.equal(etatDepuisDernierVu(MAINTENANT + H, MAINTENANT), 'vert');
});

test('état d’un itinéraire : le pire des tronçons l’emporte', () => {
  assert.equal(etatItineraire(['vert', 'vert', 'vert']), 'vert');
  assert.equal(etatItineraire(['vert', 'orange', 'vert']), 'orange');
  assert.equal(etatItineraire(['vert', 'orange', 'rouge']), 'rouge');
  assert.equal(etatItineraire(['rouge']), 'rouge');
});

test('itinéraire sans tronçon (cas limite, ne devrait pas survenir en pratique) : rouge par défaut', () => {
  assert.equal(etatItineraire([]), 'rouge');
});

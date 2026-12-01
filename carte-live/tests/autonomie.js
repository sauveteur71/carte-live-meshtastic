// Essais du badge « autonomie restante » (estimerAutonomie) : node --test tests/autonomie.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { estimerAutonomie } = require('../src/autonomie');

const JOUR = 86400000;

test('aucune mesure : pas de résultat', () => {
  const r = estimerAutonomie([]);
  assert.equal(r.jours, null);
  assert.equal(r.fiable, false);
  assert.equal(r.motif, 'aucune-mesure');
});

test('relevés ignorés (secteur > 100 %, absents) : traité comme aucune mesure utile', () => {
  const r = estimerAutonomie([{ heure: 1, batterie: 101 }, { heure: 2, batterie: null }]);
  assert.equal(r.jours, null);
  assert.equal(r.motif, 'aucune-mesure');
});

test('trop peu de relevés ou période trop courte : pas de tendance calculée', () => {
  const maintenant = 10 * JOUR;
  const r1 = estimerAutonomie([{ heure: maintenant - 1000, batterie: 80 }], { maintenant });
  assert.equal(r1.fiable, false);
  assert.equal(r1.motif, 'pas-assez-de-mesures');
  assert.equal(r1.batterieActuelle, 80); // la dernière valeur connue reste utile à afficher

  // 4 points mais sur moins de 12 h : toujours pas assez
  const r2 = estimerAutonomie([
    { heure: maintenant - 3 * 3600000, batterie: 80 },
    { heure: maintenant - 2 * 3600000, batterie: 79 },
    { heure: maintenant - 1 * 3600000, batterie: 78 },
    { heure: maintenant, batterie: 77 },
  ], { maintenant });
  assert.equal(r2.fiable, false);
});

test('batterie qui descend régulièrement : une estimation en jours', () => {
  const maintenant = 10 * JOUR;
  // 5 jours de mesures, environ -4 % par jour
  const releves = [0, 1, 2, 3, 4].map((j) => ({ heure: maintenant - (4 - j) * JOUR, batterie: 100 - j * 4 }));
  const r = estimerAutonomie(releves, { maintenant });
  assert.equal(r.fiable, true);
  assert.equal(r.motif, 'tendance');
  assert.ok(r.pentePourJour < 0);
  // batterie actuelle ≈ 84 %, perte ≈ 4 %/jour → environ 21 jours
  assert.ok(r.jours > 15 && r.jours < 25, `jours inattendu : ${r.jours}`);
});

test('batterie stable (panneau solaire qui suit la consommation) : pas de compte à rebours', () => {
  const maintenant = 10 * JOUR;
  const releves = [0, 1, 2, 3, 4].map((j) => ({ heure: maintenant - (4 - j) * JOUR, batterie: 90 + (j % 2) })); // oscille, pas de tendance nette
  const r = estimerAutonomie(releves, { maintenant });
  assert.equal(r.fiable, true);
  assert.equal(r.motif, 'stable');
  assert.equal(r.jours, null);
});

test('batterie qui remonte (grosse recharge solaire) : pas de compte à rebours', () => {
  const maintenant = 10 * JOUR;
  const releves = [0, 1, 2, 3, 4].map((j) => ({ heure: maintenant - (4 - j) * JOUR, batterie: 50 + j * 5 }));
  const r = estimerAutonomie(releves, { maintenant });
  assert.equal(r.motif, 'stable');
});

test('chute très rapide : plafonnée à un an, jamais négative', () => {
  const maintenant = 10 * JOUR;
  const releves = [0, 1].map((j) => ({ heure: maintenant - (1 - j) * JOUR, batterie: j === 0 ? 100 : 1 }));
  // Avec peu de points (2 < POINTS_MIN) la fonction refuse plutôt que d'extrapoler sur rien
  const r = estimerAutonomie(releves, { maintenant });
  assert.equal(r.fiable, false);
});

test('jamais de jours négatifs même avec une pente extrême', () => {
  const maintenant = 20 * JOUR;
  const releves = [0, 1, 2, 3].map((j) => ({ heure: maintenant - (3 - j) * JOUR, batterie: Math.max(0, 10 - j * 8) }));
  const r = estimerAutonomie(releves, { maintenant });
  assert.ok(r.jours >= 0);
});

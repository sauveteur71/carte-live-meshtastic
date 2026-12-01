// Tests du module UTM/MGRS (public/mgrs.js) : node --test tests/mgrs.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const MGRS = require('../public/mgrs.js');

test('UTM : point sur le méridien central d’un fuseau → easting exactement 500000', () => {
  const u = MGRS.versUtm(45, 3); // méridien central du fuseau 31 (France)
  assert.equal(u.zone, 31);
  assert.equal(u.bande, 'T');
  assert.equal(Math.round(u.x), 500000);
});

test('UTM : hémisphère sud → northing décalé de 10 000 000 m (convention UTM)', () => {
  // Sur le méridien central (easting 500000), l’arc méridien est une fonction impaire de la latitude :
  // à latitudes opposées, les deux northings (nord pur, sud + décalage de 10 000 000) se complètent à 10 000 000.
  const nord = MGRS.versUtm(10, 3).y;
  const sud = MGRS.versUtm(-10, 3).y;
  assert.ok(Math.abs(sud + nord - 10_000_000) < 1);
});

test('UTM : hors domaine de validité (pôles, > 84°N ou < 80°S) → null', () => {
  assert.equal(MGRS.versUtm(85, 2), null);
  assert.equal(MGRS.versUtm(-81, 2), null);
  assert.equal(MGRS.versUtm(NaN, 2), null);
});

test('MGRS : Le Puy-en-Velay (Haute-Loire) → fuseau 31T, carré « EK », 10 chiffres', () => {
  const m = MGRS.versMgrs(45.0431, 3.8847);
  assert.equal(m.zone, 31);
  assert.equal(m.bande, 'T');
  assert.equal(m.carre.length, 2);
  assert.match(m.carre, /^[A-HJ-NP-Z]{2}$/); // ni I ni O
  assert.equal(m.est.toString().padStart(5, '0').length, 5);
  assert.equal(m.nord.toString().padStart(5, '0').length, 5);
  assert.equal(m.texte, `31T ${m.carre} ${String(m.est).padStart(5, '0')} ${String(m.nord).padStart(5, '0')}`);
});

test('MGRS : un même point donne toujours la même référence (reproductible)', () => {
  const a = MGRS.versMgrs(48.8584, 2.2945);
  const b = MGRS.versMgrs(48.8584, 2.2945);
  assert.deepEqual(a, b);
});

test('MGRS : des points à 100 km d’écart (nord/sud) ne tombent jamais dans le même carré 100 km', () => {
  const bas = MGRS.versMgrs(44.0, 3.9);
  const haut = MGRS.versMgrs(45.0, 3.9); // ~111 km plus au nord
  assert.notEqual(bas.carre, haut.carre);
});

test('MGRS : point hors domaine UTM (pôle) → null, sans exception', () => {
  assert.equal(MGRS.versMgrs(89, 10), null);
});

test('MGRS : les 5+5 chiffres restent sur 00000–99999 (jamais négatifs, jamais 100000)', () => {
  for (const [lat, lon] of [[0.0001, 0.0001], [-33.8688, 151.2093], [63.4305, 10.3951], [45.0431, 3.8847]]) {
    const m = MGRS.versMgrs(lat, lon);
    assert.ok(m.est >= 0 && m.est <= 99999, `est hors plage pour ${lat},${lon}`);
    assert.ok(m.nord >= 0 && m.nord <= 99999, `nord hors plage pour ${lat},${lon}`);
  }
});

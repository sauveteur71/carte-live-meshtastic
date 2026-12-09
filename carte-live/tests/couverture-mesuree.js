// Essais de la couverture mesurée hexagonale : node --test tests/couverture-mesuree.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { creerCouvertureMesuree } = require('../src/couverture-mesuree');

function monterBase() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE noeuds (num INTEGER PRIMARY KEY, lat REAL, lon REAL, nom_long TEXT, nom_court TEXT, id TEXT, precision_bits INTEGER);
    CREATE TABLE positions (num INTEGER, heure INTEGER, lat REAL, lon REAL);
    CREATE TABLE paquets (rowid INTEGER PRIMARY KEY, de INTEGER, via_mqtt INTEGER);
    CREATE TABLE receptions (paquet INTEGER, passerelle INTEGER, snr REAL, rssi REAL, sauts INTEGER, heure INTEGER);
  `);
  return db;
}
function distanceM(lat1, lon1, lat2, lon2) {
  const dLat = (lat2 - lat1) * 111320, dLon = (lon2 - lon1) * 111320 * Math.cos((lat1 * Math.PI) / 180);
  return Math.sqrt(dLat * dLat + dLon * dLon);
}

test('aucune mesure : résultat vide, pas d’exception', () => {
  const db = monterBase();
  const cm = creerCouvertureMesuree({ db, q: { noeuds: { all: () => [] } } });
  const r = cm.calculer({ jours: 7 });
  assert.deepEqual(r.cellules, []);
  assert.equal(r.mesures, 0);
});

test('chaque cellule est un hexagone régulier (6 sommets à exactement rayonM du centre)', () => {
  const db = monterBase();
  db.prepare('INSERT INTO noeuds (num, lat, lon, nom_long) VALUES (1, 45.043, 3.885, ?)').run('Émetteur');
  db.prepare('INSERT INTO noeuds (num, lat, lon, nom_long) VALUES (2, 45.045, 3.887, ?)').run('Passerelle');
  const heure = Date.now();
  for (let i = 0; i < 10; i++) {
    db.prepare('INSERT INTO paquets (rowid, de, via_mqtt) VALUES (?, 1, 0)').run(i + 1);
    db.prepare('INSERT INTO receptions (paquet, passerelle, snr, rssi, sauts, heure) VALUES (?, 2, 4, -90, 0, ?)').run(i + 1, heure - i * 1000);
  }
  const stockage = { db, q: { noeuds: { all: () => db.prepare('SELECT * FROM noeuds').all() } } };
  const cm = creerCouvertureMesuree(stockage);
  const r = cm.calculer({ jours: 7 });
  assert.equal(r.cellules.length, 1);
  const c = r.cellules[0];
  assert.equal(c.sommets.length, 6);
  for (const [la, lo] of c.sommets) {
    const d = distanceM(c.lat, c.lon, la, lo);
    assert.ok(Math.abs(d - r.rayonM) < 0.5, `sommet à ${d.toFixed(2)} m, attendu ${r.rayonM} m`);
  }
});

test('deux mesures proches tombent dans la même cellule, deux mesures éloignées dans des cellules différentes', () => {
  const db = monterBase();
  db.prepare('INSERT INTO noeuds (num, lat, lon) VALUES (1, 45.0430, 3.8850)').run();
  db.prepare('INSERT INTO noeuds (num, lat, lon) VALUES (2, 45.0431, 3.8851)').run(); // à quelques mètres du premier
  db.prepare('INSERT INTO noeuds (num, lat, lon) VALUES (3, 46.5000, 3.8850)').run(); // à ~160 km
  db.prepare('INSERT INTO noeuds (num, lat, lon) VALUES (9, 45.0432, 3.8852)').run(); // passerelle
  const heure = Date.now();
  db.prepare('INSERT INTO paquets (rowid, de, via_mqtt) VALUES (1, 1, 0)').run();
  db.prepare('INSERT INTO receptions (paquet, passerelle, snr, rssi, sauts, heure) VALUES (1, 9, 4, -90, 0, ?)').run(heure);
  db.prepare('INSERT INTO paquets (rowid, de, via_mqtt) VALUES (2, 2, 0)').run();
  db.prepare('INSERT INTO receptions (paquet, passerelle, snr, rssi, sauts, heure) VALUES (2, 9, 5, -88, 0, ?)').run(heure);
  db.prepare('INSERT INTO paquets (rowid, de, via_mqtt) VALUES (3, 3, 0)').run();
  db.prepare('INSERT INTO receptions (paquet, passerelle, snr, rssi, sauts, heure) VALUES (3, 9, 6, -85, 0, ?)').run(heure);
  const stockage = { db, q: { noeuds: { all: () => db.prepare('SELECT * FROM noeuds').all() } } };
  const cm = creerCouvertureMesuree(stockage);
  const r = cm.calculer({ jours: 7 });
  assert.equal(r.cellules.length, 2); // la mesure lointaine forme sa propre cellule
  const grande = r.cellules.find((c) => c.n === 2);
  assert.ok(grande);
});

test('surfaceKm2 cohérente avec la surface d’un hexagone de rayonM (3√3/2 · r²)', () => {
  const db = monterBase();
  db.prepare('INSERT INTO noeuds (num, lat, lon) VALUES (1, 45.0, 3.9)').run();
  db.prepare('INSERT INTO noeuds (num, lat, lon) VALUES (2, 45.001, 3.901)').run();
  db.prepare('INSERT INTO paquets (rowid, de, via_mqtt) VALUES (1, 1, 0)').run();
  db.prepare('INSERT INTO receptions (paquet, passerelle, snr, rssi, sauts, heure) VALUES (1, 2, 4, -90, 0, ?)').run(Date.now());
  const stockage = { db, q: { noeuds: { all: () => db.prepare('SELECT * FROM noeuds').all() } } };
  const cm = creerCouvertureMesuree(stockage);
  const r = cm.calculer({ jours: 7 });
  const surfaceAttendue = ((3 * Math.sqrt(3)) / 2) * r.rayonM * r.rayonM / 1e6;
  assert.ok(Math.abs(r.surfaceKm2 - surfaceAttendue) < 0.01);
});

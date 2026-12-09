// Essais du score de contribution par nœud : node --test tests/contribution.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { creerContribution } = require('../src/contribution');

// Base minimale : seules les tables/colonnes lues par contribution.js
function monterBase() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE noeuds (num INTEGER PRIMARY KEY, nom_long TEXT, nom_court TEXT, id TEXT, lat REAL, lon REAL);
    CREATE TABLE paquets (rowid INTEGER PRIMARY KEY, de INTEGER);
    CREATE TABLE receptions (paquet INTEGER, relais_num INTEGER, heure INTEGER);
  `);
  return db;
}

function config(zone = [-90, -180, 90, 180]) { return { zone }; }

test('aucune donnée : classement vide, pas d’exception', () => {
  const db = monterBase();
  const c = creerContribution({ stockage: { db }, config: config() });
  const r = c.classement(7);
  assert.deepEqual(r.classement, []);
});

test('un relais qui fait passer les paquets de plusieurs pairs obtient un score', () => {
  const db = monterBase();
  db.prepare('INSERT INTO noeuds (num, nom_long, lat, lon) VALUES (?, ?, ?, ?)').run(100, 'Relais', 45.0, 3.9);
  db.prepare('INSERT INTO noeuds (num, nom_long, lat, lon) VALUES (?, ?, ?, ?)').run(1, 'Pair A', 45.01, 3.91);
  db.prepare('INSERT INTO noeuds (num, nom_long, lat, lon) VALUES (?, ?, ?, ?)').run(2, 'Pair B', 45.02, 3.92);
  const maintenant = Date.now();
  let rowid = 1;
  // Pair A : 3 paquets relayés par 100 ; Pair B : 2 paquets relayés par 100
  for (let i = 0; i < 3; i++) {
    db.prepare('INSERT INTO paquets (rowid, de) VALUES (?, 1)').run(rowid);
    db.prepare('INSERT INTO receptions (paquet, relais_num, heure) VALUES (?, 100, ?)').run(rowid, maintenant - i * 1000);
    rowid++;
  }
  for (let i = 0; i < 2; i++) {
    db.prepare('INSERT INTO paquets (rowid, de) VALUES (?, 2)').run(rowid);
    db.prepare('INSERT INTO receptions (paquet, relais_num, heure) VALUES (?, 100, ?)').run(rowid, maintenant - i * 1000);
    rowid++;
  }
  const c = creerContribution({ stockage: { db }, config: config() });
  const r = c.classement(1);
  assert.equal(r.classement.length, 1);
  assert.equal(r.classement[0].num, 100);
  assert.equal(r.classement[0].pairsDistinctsApprox, 2);
  assert.equal(r.classement[0].paquetsRelayesParJour, 5);
});

test('un nœud qui relaie ses PROPRES paquets (de == relais_num) n’est jamais compté', () => {
  const db = monterBase();
  db.prepare('INSERT INTO noeuds (num, lat, lon) VALUES (1, 45.0, 3.9)').run();
  db.prepare('INSERT INTO paquets (rowid, de) VALUES (1, 1)').run();
  db.prepare('INSERT INTO receptions (paquet, relais_num, heure) VALUES (1, 1, ?)').run(Date.now());
  const c = creerContribution({ stockage: { db }, config: config() });
  assert.equal(c.classement(1).classement.length, 0);
});

test('un relais hors zone n’apparaît pas dans le classement (édition Monde : plusieurs zones distinctes)', () => {
  const db = monterBase();
  db.prepare('INSERT INTO noeuds (num, lat, lon) VALUES (100, 50.0, 10.0)').run(); // hors de la petite zone ci-dessous
  db.prepare('INSERT INTO noeuds (num, lat, lon) VALUES (1, 50.01, 10.01)').run();
  db.prepare('INSERT INTO paquets (rowid, de) VALUES (1, 1)').run();
  db.prepare('INSERT INTO receptions (paquet, relais_num, heure) VALUES (1, 100, ?)').run(Date.now());
  const c = creerContribution({ stockage: { db }, config: config([44, 3, 46, 5]) }); // zone Haute-Loire, ne couvre pas lat 50
  assert.equal(c.classement(1).classement.length, 0);
});

test('pourNoeud : null si le nœud n’a jamais relayé, un objet sinon', () => {
  const db = monterBase();
  db.prepare('INSERT INTO noeuds (num, lat, lon) VALUES (100, 45.0, 3.9)').run();
  db.prepare('INSERT INTO noeuds (num, lat, lon) VALUES (1, 45.0, 3.9)').run();
  const c = creerContribution({ stockage: { db }, config: config() });
  assert.equal(c.pourNoeud(100, 7), null);
  db.prepare('INSERT INTO paquets (rowid, de) VALUES (1, 1)').run();
  db.prepare('INSERT INTO receptions (paquet, relais_num, heure) VALUES (1, 100, ?)').run(Date.now());
  c.recalculerMaintenant();
  const r = c.pourNoeud(100, 7);
  assert.ok(r);
  assert.equal(r.paquetsRelayesParJour > 0, true);
});

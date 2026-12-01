// Tests du flux public Atom (/flux.atom) : node --test tests/flux.js
// Module testé directement (sans passer par Express) : plus rapide, et couvre les mêmes règles de vie privée
// que les routes, puisque server.js ne fait qu'appeler flux.generer()/flux.enregistrer().
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { creerStockage } = require('../src/base');
const { creerReseau } = require('../src/reseau');
const { creerFlux } = require('../src/flux');

const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'flux-essai-'));
const stockage = creerStockage(path.join(dossier, 'carte-live.db'));
const config = {
  fichierBase: path.join(dossier, 'carte-live.db'),
  carte: { titre: 'Carte live Essai' },
  zone: [44.9, 3.8, 45.2, 4.1], // bbox large autour du Mézenc : hors de cette zone = pas « du secteur »
  precisionPublique: 3,
  noeudsSurveilles: [],
  seuils: { actifMinutes: 15, inactifHeures: 24 },
  canaux: [{ nom: 'LongFast', cle: 'AQ==' }, { nom: 'Secret', cle: 'uneCleSecreteNonParDefaut==' }],
};
const canauxPublicsMt = () => config.canaux.filter((c) => !c.cle || c.cle === 'AQ==').map((c) => c.nom);
const reseau = creerReseau(stockage, config);

// Alertes « publiques » : même filtrage que alertesPubliques() dans server.js (jamais secteur/équipe/urgence)
let alertesBrutes = [];
const alertesPubliques = () => alertesBrutes.filter((a) => a.type !== 'service' && a.type !== 'equipe' && a.type !== 'secteur' && a.type !== 'urgence');

const flux = creerFlux({ config, stockage, reseau, alertesPubliques, canauxPublicsMt, journal: () => {} });

const maintenant = Date.now();
// Nœud « du secteur » (dans la zone), vu il y a une heure
stockage.db.prepare('INSERT INTO noeuds (num, id, nom_long, nom_court, role, lat, lon, premier_vu, dernier_vu) VALUES (?,?,?,?,?,?,?,?,?)')
  .run(0x5a1e0005, '!5a1e0005', 'Essai Mézenc', 'EMEZ', 'CLIENT', 45.05123456, 3.90456789, maintenant - 3600000, maintenant - 3600000);
// Nœud hors zone (Paris) : ne doit jamais apparaître dans le flux
stockage.db.prepare('INSERT INTO noeuds (num, id, nom_long, nom_court, role, lat, lon, premier_vu, dernier_vu) VALUES (?,?,?,?,?,?,?,?,?)')
  .run(0x5a1e0006, '!5a1e0006', 'Nœud parisien', 'PARIS', 'CLIENT', 48.8566, 2.3522, maintenant - 1800000, maintenant - 1800000);

// Message sur le canal public (LongFast), avec des caractères à échapper et une tentative d'injection
stockage.db.prepare(`INSERT INTO paquets (id_paquet, de, vers, canal, port, heure, sauts, dechiffre, texte, via_mqtt) VALUES (?,?,?,?,?,?,?,?,?,?)`)
  .run(1, 0x5a1e0005, 4294967295, 'LongFast', 'texte', maintenant - 60000, 1, 1, 'Essai public <script>alert(1)</script> & "citation"', 1);
// Message sur un canal à clé propre (jamais public) : ne doit jamais apparaître même si sélectionné par erreur
stockage.db.prepare(`INSERT INTO paquets (id_paquet, de, vers, canal, port, heure, sauts, dechiffre, texte, via_mqtt) VALUES (?,?,?,?,?,?,?,?,?,?)`)
  .run(2, 0x5a1e0005, 4294967295, 'Secret', 'texte', maintenant - 30000, 1, 1, 'Message du canal restreint, jamais public', 1);
// Message direct (pas une diffusion) sur le canal public : jamais public non plus
stockage.db.prepare(`INSERT INTO paquets (id_paquet, de, vers, canal, port, heure, sauts, dechiffre, texte, via_mqtt) VALUES (?,?,?,?,?,?,?,?,?,?)`)
  .run(3, 0x5a1e0005, 0x5a1e0006, 'LongFast', 'texte', maintenant - 20000, 1, 1, 'Message direct, jamais public', 1);

alertesBrutes = [
  { cle: 'meteo:vigilance', type: 'meteo', niveau: 'attention', depuis: maintenant - 10000, message: 'Vigilance orage' },
  { cle: 'secteur:zoneA', type: 'secteur', niveau: 'critique', depuis: maintenant - 5000, message: 'Intervenant Dupont entré dans la zone A' },
];

test('Flux désactivé par défaut : generer() renvoie null (la route répond 404)', () => {
  assert.equal(flux.actif(), false);
  assert.equal(flux.generer('https://carte.essai'), null);
});

test('Réglages : limite bornée, canaux dédoublonnés et tronqués, titre nettoyé', () => {
  const r = flux.enregistrer({ actif: true, titre: '  Ma carte  ', limite: 500, canaux: ['LongFast', 'LongFast', 'Secret', '  '] });
  assert.equal(r.actif, true);
  assert.equal(r.titre, 'Ma carte');
  assert.equal(r.limite, 100); // borné à 100
  assert.deepEqual(r.canaux, ['LongFast', 'Secret']); // dédoublonné ; la garde « public » s'applique à la génération, pas ici
});

test('Flux activé : format Atom valide (en-tête XML, feed bien formé, autant d’ouvertures que de fermetures)', () => {
  flux.enregistrer({ actif: true, nouveauxNoeuds: true, alertes: true, canaux: ['LongFast', 'Secret'] });
  const xml = flux.generer('https://carte.essai');
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.match(xml, /<feed xmlns="http:\/\/www\.w3\.org\/2005\/Atom">/);
  assert.ok(xml.trim().endsWith('</feed>'));
  for (const balise of ['feed', 'entry', 'title', 'id', 'updated', 'content']) {
    const ouvertures = (xml.match(new RegExp(`<${balise}[ >]`, 'g')) || []).length;
    const fermetures = (xml.match(new RegExp(`</${balise}>`, 'g')) || []).length;
    assert.equal(ouvertures, fermetures, `balise <${balise}> mal fermée`);
  }
});

test('Flux : message public présent, échappé (pas d’injection), jamais le canal restreint ni les messages directs', () => {
  const xml = flux.generer('https://carte.essai');
  assert.match(xml, /Essai public &lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; &quot;citation&quot;/);
  assert.doesNotMatch(xml, /<script>/); // jamais de balise brute injectée
  assert.doesNotMatch(xml, /canal restreint/);
  assert.doesNotMatch(xml, /Message direct/);
});

test('Flux : nouveau nœud du secteur présent avec position arrondie (3 décimales), nœud hors zone absent', () => {
  const xml = flux.generer('https://carte.essai');
  assert.match(xml, /Nouveau nœud vu : Essai Mézenc/);
  assert.match(xml, /45\.051, 3\.905/); // arrondi à 3 décimales (precisionPublique), jamais 45.05123456
  assert.doesNotMatch(xml, /45\.05123/);
  assert.doesNotMatch(xml, /Nœud parisien/); // hors de la zone de la carte : jamais « du secteur »
});

test('Flux : alerte publique présente, alerte de secteur (position d’intervenant) absente', () => {
  const xml = flux.generer('https://carte.essai');
  assert.match(xml, /Vigilance orage/);
  assert.doesNotMatch(xml, /Dupont/);
  assert.doesNotMatch(xml, /zone A/);
});

test('Flux désactivé à nouveau : la route redevient 404 (generer() renvoie null)', () => {
  flux.enregistrer({ actif: false });
  assert.equal(flux.generer('https://carte.essai'), null);
});

test.after(() => { try { fs.rmSync(dossier, { recursive: true, force: true }); } catch { /* ignoré */ } });

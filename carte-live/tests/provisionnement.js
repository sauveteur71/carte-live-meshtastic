// Tests du provisionnement rapide d'un module neuf (src/provisionnement.js) : node --test tests/provisionnement.js
// Ne couvre que la logique pure ajoutée par cette fonction (détection « mise à jour nécessaire », construction
// des réglages envoyés). L'échange radio lui-même (administration.lire / administration.modifier) est inchangé
// et déjà la voie utilisée partout ailleurs dans la carte (modèles, éditeur de réglages) : il n'est pas retesté ici.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { miseAJourNecessaire, construireParams, versionNum, comparerVersions } = require('../src/provisionnement');
const { creerModeles } = require('../src/modeles');
const { racine } = require('../src/decodeur');

const ROLES = Object.keys(racine.lookupEnum('meshtastic.Config.DeviceConfig.Role').values);
const REDIFFUSIONS = Object.keys(racine.lookupEnum('meshtastic.Config.DeviceConfig.RebroadcastMode').values);

function dossierTemp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'provisionnement-'));
}

test('versionNum : extrait a.b.c d’une chaîne de firmware, même avec un suffixe de commit', () => {
  assert.deepEqual(versionNum('2.7.26.54e0d8d'), [2, 7, 26]);
  assert.equal(versionNum(''), null);
  assert.equal(versionNum(undefined), null);
  assert.equal(versionNum('n’importe quoi'), null);
});

test('comparerVersions : ordre classique [majeure, mineure, correctif]', () => {
  assert.ok(comparerVersions([2, 7, 26], [2, 8, 0]) < 0);
  assert.ok(comparerVersions([2, 8, 1], [2, 8, 0]) > 0);
  assert.equal(comparerVersions([2, 7, 26], [2, 7, 26]), 0);
});

test('miseAJourNecessaire : firmware strictement plus ancien que la référence stable → vrai', () => {
  assert.equal(miseAJourNecessaire('2.7.20.abcdef', 'v2.7.26'), true);
});

test('miseAJourNecessaire : firmware déjà à jour ou plus récent → faux', () => {
  assert.equal(miseAJourNecessaire('2.7.26.abcdef', 'v2.7.26'), false);
  assert.equal(miseAJourNecessaire('2.8.0.abcdef', 'v2.7.26'), false);
});

test('miseAJourNecessaire : ne bloque jamais faute d’information (firmware ou référence inconnus)', () => {
  assert.equal(miseAJourNecessaire(null, 'v2.7.26'), false);
  assert.equal(miseAJourNecessaire('2.7.26.abcdef', null), false);
  assert.equal(miseAJourNecessaire(undefined, undefined), false);
});

test('construireParams : modèle « client fixe » + réglages de base du réseau, canal 0 en précision 0', () => {
  const modeles = creerModeles(dossierTemp(), { ROLES, REDIFFUSIONS });
  const base = { region: 'EU_868', preset: 'LONG_FAST', canal: { nom: 'LongFast', cle: 'AQ==' } };
  const p = construireParams(modeles, 'client-fixe', base);
  assert.equal(p.lora.region, 'EU_868');
  assert.equal(p.lora.modemPreset, 'LONG_FAST');
  // Les réglages propres au modèle (device.role, intervalles…) restent présents, non écrasés par la région/preset
  assert.equal(p.device.role, 'CLIENT');
  assert.equal(p.lora.hopLimit, 3);
  assert.equal(p.canaux.length, 1);
  assert.equal(p.canaux[0].index, 0);
  assert.equal(p.canaux[0].nom, 'LongFast');
  assert.equal(p.canaux[0].psk, 'AQ==');
  assert.equal(p.canaux[0].precision, 0); // jamais la valeur par défaut de l’éditeur (17, pleine précision)
  assert.equal(p.canaux[0].montant, false);
  assert.equal(p.canaux[0].descendant, false);
  assert.equal(p.confirmation, 'CANAL 0'); // exigé par administration.modifier() dès que canaux contient l’index 0
});

test('construireParams : un autre modèle (mobile) garde ses propres réglages, région/preset toujours imposés', () => {
  const modeles = creerModeles(dossierTemp(), { ROLES, REDIFFUSIONS });
  const base = { region: 'EU_868', preset: 'LONG_FAST', canal: { nom: 'LongFast', cle: 'AQ==' } };
  const p = construireParams(modeles, 'mobile', base);
  assert.equal(p.device.role, 'CLIENT');
  assert.equal(p.position.positionBroadcastSmartEnabled, true);
  assert.equal(p.lora.region, 'EU_868');
  assert.equal(p.lora.modemPreset, 'LONG_FAST');
});

test('construireParams : modèle inconnu → erreur claire', () => {
  const modeles = creerModeles(dossierTemp(), { ROLES, REDIFFUSIONS });
  assert.throws(() => construireParams(modeles, 'inconnu', { region: 'EU_868', preset: 'LONG_FAST' }), /Modèle inconnu/);
});

test('construireParams : région ou preset manquants → erreur claire (jamais envoyé à moitié réglé)', () => {
  const modeles = creerModeles(dossierTemp(), { ROLES, REDIFFUSIONS });
  assert.throws(() => construireParams(modeles, 'client-fixe', { preset: 'LONG_FAST' }), /Région/);
  assert.throws(() => construireParams(modeles, 'client-fixe', { region: 'EU_868' }), /[Pp]reset/);
});

test('construireParams : sans canal donné, retombe sur LongFast=AQ== (valeur par défaut du projet)', () => {
  const modeles = creerModeles(dossierTemp(), { ROLES, REDIFFUSIONS });
  const p = construireParams(modeles, 'client-fixe', { region: 'EU_868', preset: 'LONG_FAST' });
  assert.equal(p.canaux[0].nom, 'LongFast');
  assert.equal(p.canaux[0].psk, 'AQ==');
});

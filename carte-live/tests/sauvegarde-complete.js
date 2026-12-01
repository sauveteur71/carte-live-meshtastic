// Essais du script de sauvegarde de survie (exporter-sauvegarde-complete.sh, à la racine du dépôt) :
// node --test tests/sauvegarde-complete.js
// On lance le vrai script contre le vrai dépôt (git archive est sans effet de bord), avec un faux dossier de
// données pour vérifier ce qui est repris (relief, fond de carte) et ce qui ne l'est jamais (base, réglages).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', '..', 'exporter-sauvegarde-complete.sh');
const dispo = fs.existsSync(SCRIPT) && process.platform !== 'win32';

function dossierTemp(prefixe) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefixe));
}

// Dossier de données factice : relief, points hauts, fond de carte (à reprendre) + base et réglages (à ignorer)
function donneesFactices() {
  const d = dossierTemp('survie-donnees-');
  for (const f of ['mnt.bin', 'mnt.json', 'sommets-osm.json', 'mnt-25.bin', 'sommets-osm-25.json',
    'acces-sommets.json', 'realisme.json', 'relief-monde-5m.bin', 'relief-monde-5m.json', 'relief-public.json', 'communes-sommets.json']) {
    fs.writeFileSync(path.join(d, f), 'x');
  }
  fs.mkdirSync(path.join(d, 'fonds'));
  fs.writeFileSync(path.join(d, 'fonds', 'fond.pmtiles'), 'x');
  fs.writeFileSync(path.join(d, 'fonds', 'fond.json'), '{}');
  // Ne doivent jamais se retrouver dans l'archive de survie (comptes, secrets, base)
  for (const f of ['carte-live.db', 'reglages.json', 'secret-session.txt', 'equipes.json']) {
    fs.writeFileSync(path.join(d, f), 'x');
  }
  return d;
}

function lancer(args) {
  return spawnSync('bash', [SCRIPT, ...args], { encoding: 'utf8', timeout: 60000 });
}

function contenuArchive(dossierSortie, motif) {
  const fichiers = fs.readdirSync(dossierSortie).filter((f) => f.startsWith('sauvegarde-survie-'));
  assert.equal(fichiers.length, 1, `une seule archive attendue dans ${dossierSortie}, trouvé : ${fichiers.join(', ')}`);
  const archive = path.join(dossierSortie, fichiers[0]);
  const r = spawnSync('tar', ['-tzf', archive], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const noms = r.stdout.split('\n').filter(Boolean);
  if (motif) assert.ok(noms.some((n) => motif.test(n)), `attendu un fichier correspondant à ${motif} parmi : ${noms.join(', ')}`);
  return noms;
}

test('sans --donnees ni conteneur : archive avec le code seul (relief absent, pas d’erreur)', { skip: !dispo && 'script absent' }, () => {
  const sortie = dossierTemp('survie-sortie-');
  const r = lancer(['--sortie', sortie, '--conteneur', 'ce-conteneur-n-existe-pas']);
  assert.equal(r.status, 0, r.stderr);
  const noms = contenuArchive(sortie);
  assert.ok(noms.includes('./code-source.tar.gz'));
  assert.ok(noms.includes('./LISEZ-MOI.txt'));
  assert.ok(!noms.some((n) => n.includes('relief-et-fonds')));
});

test('--donnees : reprend le relief, les points hauts et le fond de carte, jamais la base ni les réglages', { skip: !dispo && 'script absent' }, () => {
  const donnees = donneesFactices();
  const sortie = dossierTemp('survie-sortie-');
  const r = lancer(['--donnees', donnees, '--sortie', sortie]);
  assert.equal(r.status, 0, r.stderr);
  const noms = contenuArchive(sortie);
  for (const attendu of ['mnt.bin', 'mnt-25.bin', 'sommets-osm.json', 'realisme.json', 'relief-monde-5m.bin',
    'relief-public.json', 'communes-sommets.json', 'fonds/fond.pmtiles']) {
    assert.ok(noms.includes(`./relief-et-fonds/${attendu}`), `${attendu} absent de l'archive : ${noms.join(', ')}`);
  }
  for (const interdit of ['carte-live.db', 'reglages.json', 'secret-session.txt', 'equipes.json']) {
    assert.ok(!noms.some((n) => n.endsWith(interdit)), `${interdit} ne doit jamais être repris : ${noms.join(', ')}`);
  }
  // Le code source du dépôt est bien celui du projet (pas une archive vide)
  assert.ok(noms.includes('./code-source.tar.gz'));
});

test('--sans-relief : ignore le dossier de données même fourni', { skip: !dispo && 'script absent' }, () => {
  const donnees = donneesFactices();
  const sortie = dossierTemp('survie-sortie-');
  const r = lancer(['--sans-relief', '--donnees', donnees, '--sortie', sortie]);
  assert.equal(r.status, 0, r.stderr);
  const noms = contenuArchive(sortie);
  assert.ok(!noms.some((n) => n.includes('relief-et-fonds')));
});

test('--donnees sur un dossier inexistant : échoue proprement (pas d’archive à moitié écrite)', { skip: !dispo && 'script absent' }, () => {
  const sortie = dossierTemp('survie-sortie-');
  const r = lancer(['--donnees', path.join(sortie, 'n-existe-pas'), '--sortie', sortie]);
  assert.notEqual(r.status, 0);
  assert.ok(/introuvable/.test(r.stderr));
  assert.deepEqual(fs.readdirSync(sortie).filter((f) => f.startsWith('sauvegarde-survie-')), []);
});

test('--ref sur une référence git inconnue : échoue proprement', { skip: !dispo && 'script absent' }, () => {
  const sortie = dossierTemp('survie-sortie-');
  const r = lancer(['--ref', 'cette-reference-n-existe-pas', '--sortie', sortie]);
  assert.notEqual(r.status, 0);
  assert.ok(/référence git inconnue/.test(r.stderr));
});

test('option inconnue : échoue proprement avec un message utile', { skip: !dispo && 'script absent' }, () => {
  const r = lancer(['--option-inconnue']);
  assert.notEqual(r.status, 0);
  assert.ok(/Option inconnue/.test(r.stderr));
});

test('--help : affiche l’aide sans rien produire', { skip: !dispo && 'script absent' }, () => {
  const r = lancer(['--help']);
  assert.equal(r.status, 0);
  assert.ok(/Usage/.test(r.stdout));
});

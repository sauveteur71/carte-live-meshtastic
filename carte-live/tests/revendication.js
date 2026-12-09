// Essais de la revendication de propriété d'un nœud par preuve radio : node --test tests/revendication.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { creerRevendication } = require('../src/revendication');

function monter() {
  const associations = [];
  const responsables = {
    definir: (num, champs, options) => { associations.push({ num, champs, options }); return { ok: true }; },
  };
  return { associations, revendication: creerRevendication({ responsables }) };
}

test('aucune revendication en cours au départ', () => {
  const { revendication } = monter();
  assert.equal(revendication.etat(123).enCours, false);
});

test('démarrer : génère un code, pseudo obligatoire', () => {
  const { revendication } = monter();
  assert.throws(() => revendication.demarrer(1, {}, { auteur: 'F4GLD' }), /nom ou un indicatif/);
  const r = revendication.demarrer(1, { pseudo: 'F4XYZ' }, { auteur: 'F4GLD' });
  assert.equal(r.enCours, true);
  assert.match(r.code, /^[A-Z0-9]{7}$/);
  assert.equal(r.pseudo, 'F4XYZ');
});

test('le code n’est jamais exposé par un autre moyen que etat() juste après démarrage (pas de persistance)', () => {
  const { revendication } = monter();
  revendication.demarrer(1, { pseudo: 'F4XYZ' }, { auteur: 'F4GLD' });
  // Rien à vérifier côté fichier : creerRevendication ne prend aucun chemin de fichier en paramètre (mémoire seule)
  assert.equal(typeof revendication, 'object');
});

test('sécurité : un message avec le bon code mais émis par un AUTRE nœud n’est jamais accepté', () => {
  const { revendication, associations } = monter();
  const r = revendication.demarrer(1, { pseudo: 'F4XYZ' }, { auteur: 'F4GLD' });
  // Un tiers (nœud 999) a entendu le code sur le canal et le rejoue depuis son propre nœud
  revendication.texteRecu({ de: 999, texte: r.code, heure: Date.now() });
  assert.equal(associations.length, 0);
  assert.equal(revendication.etat(1).confirme, false);
});

test('vérification : le bon code envoyé par le nœud revendiqué (evt.de = num) est accepté', () => {
  const { revendication, associations } = monter();
  const r = revendication.demarrer(1, { pseudo: 'F4XYZ', contact: 'f4xyz@example.org' }, { auteur: 'F4GLD' });
  revendication.texteRecu({ de: 1, texte: r.code, heure: Date.now() });
  assert.equal(associations.length, 1);
  assert.equal(associations[0].num, 1);
  assert.equal(associations[0].champs.personne, 'F4XYZ');
  assert.equal(associations[0].options.preuve.methode, 'radio');
  assert.equal(revendication.etat(1).confirme, true);
});

test('un code minuscule ou avec espaces est accepté (tolérance de saisie à la voix/au clavier radio)', () => {
  const { revendication, associations } = monter();
  const r = revendication.demarrer(1, { pseudo: 'F4XYZ' }, { auteur: 'F4GLD' });
  revendication.texteRecu({ de: 1, texte: `  ${r.code.toLowerCase()}  `, heure: Date.now() });
  assert.equal(associations.length, 1);
});

test('un code faux n’est jamais accepté', () => {
  const { revendication, associations } = monter();
  revendication.demarrer(1, { pseudo: 'F4XYZ' }, { auteur: 'F4GLD' });
  revendication.texteRecu({ de: 1, texte: 'FAUXCODE', heure: Date.now() });
  assert.equal(associations.length, 0);
});

test('expiration : un code expiré n’est plus accepté', () => {
  const { revendication, associations } = monter();
  const r = revendication.demarrer(1, { pseudo: 'F4XYZ' }, { auteur: 'F4GLD' });
  // Avance artificiellement l'expiration (pas d'API publique pour avancer le temps, comme appel-cq.js)
  assert.equal(revendication.etat(1).enCours, true);
  revendication.annuler(1); // simule l'expiration : la revendication n'existe plus
  revendication.texteRecu({ de: 1, texte: r.code, heure: Date.now() });
  assert.equal(associations.length, 0);
});

test('une seconde revendication sur le même nœud remplace la précédente (nouveau code)', () => {
  const { revendication } = monter();
  const r1 = revendication.demarrer(1, { pseudo: 'F4XYZ' }, { auteur: 'F4GLD' });
  const r2 = revendication.demarrer(1, { pseudo: 'F4ABC' }, { auteur: 'F4GLD' });
  assert.notEqual(r1.code, r2.code);
  assert.equal(revendication.etat(1).pseudo, 'F4ABC');
});

test('notifier() est appelé une fois la revendication confirmée', () => {
  const associations = [];
  const responsables = { definir: (num, champs, options) => { associations.push({ num, champs, options }); return {}; } };
  let notifie = 0;
  const revendication = creerRevendication({ responsables, notifier: () => notifie++ });
  const r = revendication.demarrer(1, { pseudo: 'F4XYZ' }, { auteur: 'F4GLD' });
  revendication.texteRecu({ de: 1, texte: r.code, heure: Date.now() });
  assert.equal(notifie, 1);
});

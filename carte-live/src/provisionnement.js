'use strict';
// Provisionnement rapide d'un module Meshtastic neuf : un bénévole non technique branche le module en USB sur
// la machine qui fait tourner la carte, clique sur « Programmer ce module », et la carte enchaîne : détection du
// firmware, mise à jour éventuelle (renvoi vers le flasheur intégré : le module branché devient alors le module
// principal de la carte, voir src/server.js section « Provisionnement »), puis application d'un modèle de réglages
// (src/modeles.js) et des réglages de base du réseau (région, preset, canal principal), en une seule transaction
// administration.modifier() avec relecture de contrôle. Ce fichier ne contient que la logique pure (sans radio ni
// réseau) : elle est testée seule (voir tests/provisionnement.js). L'orchestration (connexion série, tâches de
// fond, relecture) reste dans src/server.js, qui réutilise administration.js et modeles.js sans rien dupliquer.

// Version de firmware « 2.7.26.54e0d8d » → [2, 7, 26] (même convention que administration.js et maintenance.js)
function versionNum(v) {
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(String(v || ''));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
function comparerVersions(a, b) { return (a[0] - b[0]) || (a[1] - b[1]) || (a[2] - b[2]); }

// Vrai seulement si on peut comparer et que le firmware détecté est strictement plus ancien que la référence stable
// connue. Si l'un des deux est inconnu (firmware pas encore lu, ou liste GitHub des versions pas encore récupérée),
// on répond « pas besoin » plutôt que de bloquer le provisionnement sans savoir : l'interface affiche alors
// « version non vérifiée » et laisse le choix à l'utilisateur de continuer quand même.
function miseAJourNecessaire(firmwareActuel, referenceStableTag) {
  const v = versionNum(firmwareActuel), ref = versionNum(referenceStableTag);
  if (!v || !ref) return false;
  return comparerVersions(v, ref) < 0;
}

// Construit les réglages à envoyer en une seule transaction (administration.lancer('modifier', [num], params, auteur)) :
// le modèle choisi (modeles.versParams), PLUS les réglages de base du réseau — région, preset et canal principal —
// qui ne font PAS partie du schéma des modèles (src/modeles.js SCHEMA) et viennent toujours de `base`, jamais du
// modèle : un modèle ne peut donc jamais régler un module sur une mauvaise fréquence ou un mauvais canal.
// base : { region, preset, canal: { nom, cle } } — mêmes valeurs par défaut que le reste du projet
// (presetDuReseau(), config.canaux[0] ; voir src/server.js et le .env : RESEAU_PRESET, CANAUX).
// Précision de position du canal principal : 0 (pas de position publiée sur le canal public), comme le fait déjà
// l'écriture des canaux de la communauté (src/jeux-canaux.js) — jamais la valeur par défaut de l'éditeur de
// réglages (17, pleine précision), qui ne convient qu'à un canal privé choisi exprès par l'utilisateur.
function construireParams(modeles, modeleId, base) {
  const m = modeles.obtenir(modeleId);
  if (!m) throw new Error('Modèle inconnu : ' + modeleId);
  if (!base || !base.region) throw new Error('Région LoRa manquante');
  if (!base.preset) throw new Error('Preset réseau manquant');
  const canal = base.canal && base.canal.nom ? base.canal : { nom: 'LongFast', cle: 'AQ==' };
  const params = modeles.versParams(modeleId); // { device, lora, position, voisinage, telemetrie, modele }
  return {
    ...params,
    lora: { ...(params.lora || {}), region: base.region, modemPreset: base.preset },
    canaux: [{ index: 0, nom: canal.nom, psk: canal.cle, montant: false, descendant: false, precision: 0 }],
    confirmation: 'CANAL 0',
  };
}

module.exports = { versionNum, comparerVersions, miseAJourNecessaire, construireParams };

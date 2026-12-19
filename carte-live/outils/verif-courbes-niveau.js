'use strict';
// Vérification autonome des courbes de niveau hors ligne (src/relief.js, fonction contourTuile), sans réseau :
// on pré-remplit le cache disque du MNT (mnt.bin / mnt.json) avec un relief synthétique en pente régulière
// (connue à l'avance), ce qui fait que creerRelief() charge ce MNT depuis le disque au lieu de l'IGN. On vérifie
// ensuite que contourTuile produit bien une image, et que les tuiles d'ombrage (déjà existantes) continuent de
// fonctionner avec ce même MNT.
//
//   node outils/verif-courbes-niveau.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const { PNG } = (() => { try { return require('pngjs'); } catch { return {}; } })();
const { ecrireSur } = require('../src/fichiers');
const { creerRelief } = require('../src/relief');

const M_PAR_DEG = 111320;

async function main() {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'verif-courbes-'));
  // Petite zone de test (sud, ouest, nord, est), sans rapport avec un vrai département
  const z0 = [45.00, 3.90, 45.10, 4.00];
  const marge = 0.2;
  const emprise = { sud: z0[0] - marge, ouest: z0[1] - marge, nord: z0[2] + marge, est: z0[3] + marge };
  const pasLat = 250 / M_PAR_DEG;
  const latMoy = ((emprise.sud + emprise.nord) / 2) * (Math.PI / 180);
  const pasLon = 250 / (M_PAR_DEG * Math.cos(latMoy));
  const nLat = Math.round((emprise.nord - emprise.sud) / pasLat) + 1;
  const nLon = Math.round((emprise.est - emprise.ouest) / pasLon) + 1;

  // Relief synthétique : pente régulière nord-sud, de 400 m à 1 600 m (1 200 m sur toute la hauteur de la zone,
  // comparable à un vrai relief de moyenne montagne) — assez pour traverser plusieurs courbes de 20 m.
  const z = new Float32Array(nLat * nLon);
  for (let i = 0; i < nLat; i++) {
    const h = 400 + (1200 * i) / (nLat - 1);
    for (let j = 0; j < nLon; j++) z[i * nLon + j] = h;
  }
  const fMnt = path.join(dossier, 'mnt.bin');
  const fMntInfo = path.join(dossier, 'mnt.json');
  ecrireSur(fMnt, Buffer.from(z.buffer));
  ecrireSur(fMntInfo, JSON.stringify({ emprise, pasLat, pasLon, nLat, nLon, source: 'synthétique (test)', date: Date.now() }));

  const config = { fichierBase: path.join(dossier, 'carte-live.db'), zone: z0, zoneNom: 'Zone de test', departement: null };
  const journal = (...a) => console.log(...a);
  const relief = creerRelief(config, journal, {});

  console.log('Attente du chargement du MNT (lecture disque, pas de réseau attendu)…');
  const debut = Date.now();
  while (relief.etat().mnt !== 'pret') {
    if (Date.now() - debut > 15000) throw new Error('MNT non prêt après 15 s : le cache disque n’a probablement pas été accepté (emprise/grille différente du calcul interne)');
    await new Promise((r) => setTimeout(r, 100));
  }
  console.log('MNT prêt.');

  // Tuile au centre de la zone, à un zoom où la tuile recouvre le MNT (cohérent avec maxNativeZoom: 13 côté serveur)
  const zoom = 12;
  const n = 2 ** zoom;
  const latC = (emprise.sud + emprise.nord) / 2, lonC = (emprise.ouest + emprise.est) / 2;
  const x = Math.floor(((lonC + 180) / 360) * n);
  const y = Math.floor(((1 - Math.log(Math.tan((latC * Math.PI) / 180) + 1 / Math.cos((latC * Math.PI) / 180)) / Math.PI) / 2) * n);

  const png = relief.contourTuile(zoom, x, y);
  if (!png) throw new Error('contourTuile a renvoyé null : aucune courbe détectée (relief trop plat pour ce test ?)');
  console.log(`contourTuile(${zoom}, ${x}, ${y}) : PNG de ${png.length} octets`);
  if (png.length < 100 || png.slice(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('la sortie ne ressemble pas à un PNG valide');

  // Compte les pixels non transparents (traits de courbe) pour vérifier qu'il y en a un nombre plausible
  if (PNG) {
    const img = PNG.sync.read(png);
    let traits = 0;
    for (let i = 3; i < img.data.length; i += 4) if (img.data[i] > 0) traits++;
    console.log(`Pixels de trait non transparents : ${traits} / ${img.width * img.height}`);
    if (traits === 0) throw new Error('aucun pixel de trait : la détection de palier ne fonctionne pas');
    // Avec une pente de 1 200 m sur ~224 pixels de grille MNT et une équidistance de 20 m, on attend plusieurs
    // dizaines de lignes horizontales : une fraction de pixels de l'ordre de quelques % est plausible, pas 100 %.
    if (traits > img.width * img.height * 0.5) throw new Error('bien trop de pixels de trait : la détection déclenche sur presque tout');
  } else {
    console.log('(module pngjs absent : vérification du contenu du PNG ignorée, seule la forme du fichier a été vérifiée)');
  }

  // L'estompage (déjà en production) doit continuer de fonctionner sur ce même MNT synthétique
  const ombrage = relief.ombrageTuile(zoom, x, y);
  if (!ombrage) throw new Error('ombrageTuile a renvoyé null sur le même MNT : régression possible');
  console.log(`ombrageTuile(${zoom}, ${x}, ${y}) : PNG de ${ombrage.length} octets (fonctionne toujours)`);

  // Tuile hors zone : doit renvoyer null proprement, sans exception
  const horsZone = relief.contourTuile(zoom, x + 1000, y);
  if (horsZone !== null) throw new Error('une tuile hors zone devrait renvoyer null');
  console.log('Tuile hors zone : null, comme attendu.');

  relief.arreter();
  console.log('\nOK : courbes de niveau hors ligne vérifiées avec succès.');
  process.exit(0);
}

main().catch((e) => { console.error('ÉCHEC :', e.message); process.exit(1); });

'use strict';
// Communes françaises : recherche, et contour administratif pour l'étude de couverture par commune
// (voir relief.js, planZone — cette fonctionnalité réutilise le même algorithme, appliqué au contour d'une commune
// au lieu d'une zone dessinée à la main). Source : API Découpage administratif de l'État (geo.api.gouv.fr,
// gratuite, sans clé). Le contour est mis en cache sur le disque (il ne change presque jamais) ; la recherche ne l'est
// pas (quelques requêtes par saisie, l'API le supporte).

const path = require('path');
const fs = require('fs');
const { ecrireSur, lireJson } = require('./fichiers');

const BASE = 'https://geo.api.gouv.fr';
const CACHE_JOURS = 180; // le contour d'une commune ne change presque jamais (fusions rarissimes)
const RE_CODE = /^(\d{2}|2[ab])\d{3}$/i; // code INSEE commune (métropole : 2A/2B pour la Corse)

function distanceM(a, b) {
  const R = 6371000, r = Math.PI / 180;
  const s = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

// Aire signée d'un anneau [[lat, lon], …] (sert seulement à classer les anneaux par taille, pas à une surface exacte)
function aireAnneau(a) {
  let s = 0;
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) s += (a[j][1] + a[i][1]) * (a[j][0] - a[i][0]);
  return Math.abs(s / 2);
}

// Simplification de Douglas-Peucker (degrés décimaux) : réduit le nombre de points d'un contour administratif
// (souvent plusieurs centaines) tout en gardant sa forme. Ne crée pas d'auto-intersection si l'original n'en a pas.
function douglasPeucker(pts, tolerance) {
  if (pts.length <= 2) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const long2 = dx * dx + dy * dy;
  const distSeg = (p) => {
    if (!long2) return Math.hypot(p[0] - a[0], p[1] - a[1]);
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / long2));
    return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
  };
  let iMax = -1, dMax = 0;
  for (let i = 1; i < pts.length - 1; i++) { const d = distSeg(pts[i]); if (d > dMax) { dMax = d; iMax = i; } }
  if (dMax <= tolerance) return [a, b];
  const g = douglasPeucker(pts.slice(0, iMax + 1), tolerance), d2 = douglasPeucker(pts.slice(iMax), tolerance);
  return g.slice(0, -1).concat(d2);
}
// Simplifie un anneau fermé jusqu'à tenir dans maxPoints (tolérance croissante), sans descendre sous 3 points
function simplifierAnneau(anneau, maxPoints) {
  let a = anneau.slice();
  // Dernier point = premier (fermeture GeoJSON) : inutile pour planZone, qui referme lui-même le contour
  if (a.length > 1 && a[0][0] === a[a.length - 1][0] && a[0][1] === a[a.length - 1][1]) a = a.slice(0, -1);
  let tol = 0.00005; // ≈ 5 m
  for (let essai = 0; essai < 25 && a.length > maxPoints; essai++) { a = douglasPeucker([...a, a[0]], tol).slice(0, -1); tol *= 1.6; }
  return a.length >= 3 ? a : anneau.slice(0, Math.max(3, maxPoints));
}

function creerCommunes(dossier, journal) {
  const dCache = path.join(dossier, 'communes-cache');
  try { fs.mkdirSync(dCache, { recursive: true }); } catch { /* existe déjà */ }
  const fCache = (code) => path.join(dCache, `${String(code).toUpperCase()}.json`);

  async function appeler(url) {
    const r = await fetch(url, { headers: { 'User-Agent': 'carte-live-meshtastic/1.0 (+https://github.com/sauveteur71/carte-live-meshtastic)' }, signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error(r.status === 404 ? 'Commune inconnue' : `API Découpage administratif indisponible (HTTP ${r.status})`);
    return r.json();
  }

  // Recherche par nom (autocomplétion), par code INSEE exact, ou par code postal (un code postal couvre souvent
  // plusieurs communes, ex. 43700 = Coubon + Brives-Charensac + ... ; renvoyées triées par population). Le code
  // INSEE et le code postal ont tous deux 5 chiffres : si le code INSEE ne correspond à rien, on retente en code
  // postal avant d'abandonner.
  const RE_POSTAL = /^\d{5}$/;
  async function rechercher(q) {
    const texte = String(q || '').trim();
    if (texte.length < 2) return [];
    const champs = 'nom,code,codeDepartement,centre,population';
    if (RE_CODE.test(texte)) {
      try {
        const j = await appeler(`${BASE}/communes/${texte.toUpperCase()}?fields=${champs}`);
        const liste = Array.isArray(j) ? j : [j];
        return liste.filter(Boolean).map((c) => ({ code: c.code, nom: c.nom, codeDepartement: c.codeDepartement, population: c.population || null, centre: c.centre ? { lat: c.centre.coordinates[1], lon: c.centre.coordinates[0] } : null }));
      } catch (e) {
        // Code INSEE inconnu : peut-être un code postal (ex. 43700) plutôt qu'un code commune (ex. 43076) — on retente.
        if (!RE_POSTAL.test(texte)) { journal('[Communes] recherche :', e.message); return []; }
      }
    }
    const url = RE_POSTAL.test(texte)
      ? `${BASE}/communes?codePostal=${texte}&fields=${champs}&boost=population&limit=12`
      : `${BASE}/communes?nom=${encodeURIComponent(texte)}&fields=${champs}&boost=population&limit=12`;
    let j;
    try { j = await appeler(url); } catch (e) { journal('[Communes] recherche :', e.message); return []; }
    const liste = Array.isArray(j) ? j : [j];
    return liste.filter(Boolean).map((c) => ({ code: c.code, nom: c.nom, codeDepartement: c.codeDepartement, population: c.population || null, centre: c.centre ? { lat: c.centre.coordinates[1], lon: c.centre.coordinates[0] } : null }));
  }

  // Contour administratif d'une commune, simplifié (≤ 190 points par anneau, 10 anneaux au plus : au-delà, les
  // plus petits (îlots, enclaves) sont écartés — limitation acceptée pour cette première version, voir le résumé).
  async function contour(code) {
    const c = String(code || '').toUpperCase();
    if (!RE_CODE.test(c)) throw new Error('Code INSEE de commune invalide (ex. 43157)');
    let brut;
    try {
      brut = lireJson(fCache(c));
      if (!brut || !brut.date || Date.now() - brut.date > CACHE_JOURS * 86400000) throw new Error('cache expiré');
    } catch {
      const j = await appeler(`${BASE}/communes/${c}?fields=nom,code,codeDepartement,centre,contour,population,surface`);
      if (!j || !j.contour) throw new Error(`Contour indisponible pour la commune ${c} (commune sans polygone publié, ou fusionnée)`);
      brut = { date: Date.now(), nom: j.nom, code: j.code, codeDepartement: j.codeDepartement, population: j.population || null, surfaceKm2: j.surface ? +(j.surface / 100).toFixed(1) : null, centre: j.centre ? { lat: j.centre.coordinates[1], lon: j.centre.coordinates[0] } : null, geometrie: j.contour };
      try { ecrireSur(fCache(c), JSON.stringify(brut)); } catch (e) { journal('[Communes] cache illisible :', e.message); }
    }
    const geom = brut.geometrie;
    let anneauxLonLat = geom.type === 'Polygon' ? [geom.coordinates[0]] : geom.coordinates.map((p) => p[0]); // anneaux extérieurs seulement (pas de trous)
    // [lon, lat] (GeoJSON) → [lat, lon] (convention de la carte, comme planZone)
    let anneaux = anneauxLonLat.map((a) => a.map(([lon, lat]) => [lat, lon]));
    if (anneaux.length > 10) anneaux = anneaux.sort((a, b) => aireAnneau(b) - aireAnneau(a)).slice(0, 10);
    const polygones = anneaux.map((a) => simplifierAnneau(a, 190));
    return { code: brut.code, nom: brut.nom, codeDepartement: brut.codeDepartement, population: brut.population, surfaceKm2: brut.surfaceKm2, centre: brut.centre, polygones, anneauxEcartes: anneauxLonLat.length - anneaux.length };
  }

  return { rechercher, contour, distanceM };
}

module.exports = { creerCommunes };

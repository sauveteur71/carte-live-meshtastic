// Projection UTM et référence MGRS (grille militaire mondiale), utilisée par les moyens militaires et les
// équipes ATAK à côté du DFCI (qui reste franco-français). Formules de Snyder (USGS) pour l'UTM, puis découpage
// en carrés de 100 km (deux lettres) et coordonnées à 10 chiffres (5 + 5, précision 1 m) selon la norme NGA.
// Valable de 80°S à 84°N (hors Universal Polar Stereographic aux pôles, non utilisé en métropole/outre-mer proche).
// Simplification assumée : pas de correction des exceptions de fuseau en Norvège/Svalbard (bandes V et X), sans
// effet sur la France ni sur la très grande majorité des terres émergées couvertes par ce projet.
(function (racine) {
  'use strict';
  // WGS84 (degrés) → UTM : zone, lettre de bande MGRS, easting/northing (mètres). Précision décamétrique
  // largement suffisante pour repérer un point sur une carte ou donner une position radio.
  function versUtm(lat, lon) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -80 || lat > 84) return null;
    const a = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), ep2 = e2 / (1 - e2), k0 = 0.9996, rad = Math.PI / 180;
    const zone = Math.floor((lon + 180) / 6) + 1;
    const lon0 = (zone - 1) * 6 - 180 + 3;
    const phi = lat * rad, lam = (lon - lon0) * rad;
    const s = Math.sin(phi), c = Math.cos(phi), t = Math.tan(phi);
    const N = a / Math.sqrt(1 - e2 * s * s);
    const T = t * t, C = ep2 * c * c, A = c * lam;
    const M = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * phi
      - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * phi)
      + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * phi)
      - (35 * e2 ** 3 / 3072) * Math.sin(6 * phi));
    const x = k0 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * A ** 5 / 120) + 500000;
    let y = k0 * (M + N * t * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * A ** 6 / 720));
    if (lat < 0) y += 10000000; // hémisphère sud : origine Nord décalée (convention UTM)
    const bande = 'CDEFGHJKLMNPQRSTUVWXX'[Math.min(20, Math.max(0, Math.floor((lat + 80) / 8)))]; // bandes MGRS (sans I ni O)
    return { zone, bande, x, y, texte: `${zone}${bande} ${Math.round(x)} ${Math.round(y)}` };
  }
  // Lettres des carrés de 100 km (norme NGA) : la colonne dépend du fuseau modulo 3, la ligne de sa parité
  // (ni I ni O dans aucun des deux alphabets, pour ne pas les confondre avec 1 et 0).
  const COLONNES = ['ABCDEFGH', 'JKLMNPQR', 'STUVWXYZ'];
  const LIGNES_IMPAIR = 'ABCDEFGHJKLMNPQRSTUV';
  const LIGNES_PAIR = 'FGHJKLMNPQRSTUVABCDE';
  // Référence MGRS complète : fuseau + bande, carré de 100 km (2 lettres), puis 5 chiffres est + 5 chiffres nord
  // (précision 1 m). Null si le point est hors du domaine de validité de l'UTM (cf. versUtm).
  function versMgrs(lat, lon) {
    const u = versUtm(lat, lon);
    if (!u) return null;
    const e100k = Math.floor(u.x / 100000); // 1 à 8 dans l'immense majorité des cas (zone large d'environ 6°)
    const colonnes = COLONNES[((u.zone - 1) % 3 + 3) % 3];
    const colonne = colonnes[Math.min(colonnes.length - 1, Math.max(0, e100k - 1))];
    const n100k = ((Math.floor(u.y / 100000) % 20) + 20) % 20;
    const ligne = (u.zone % 2 === 1 ? LIGNES_IMPAIR : LIGNES_PAIR)[n100k];
    const est = ((Math.round(u.x) % 100000) + 100000) % 100000;
    const nord = ((Math.round(u.y) % 100000) + 100000) % 100000;
    const carre = colonne + ligne;
    const pad5 = (n) => String(n).padStart(5, '0');
    return { zone: u.zone, bande: u.bande, carre, est, nord, texte: `${u.zone}${u.bande} ${carre} ${pad5(est)} ${pad5(nord)}` };
  }
  const api = { versUtm, versMgrs };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else racine.MGRS = api;
})(typeof window !== 'undefined' ? window : globalThis);

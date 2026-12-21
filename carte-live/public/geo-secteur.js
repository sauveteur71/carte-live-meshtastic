'use strict';
// Géométrie partagée pour le rapprochement secteurs d'alerte <-> waypoints Meshtastic/MeshCore (voir crise.js).
// Fonctions pures, utilisables depuis le navigateur (balise <script>) et depuis Node (tests, require).
(function (racine) {
  const R = 6371000, RAD = Math.PI / 180;
  // Centre approché (moyenne simple) d'un contour [[lat, lon], …] : sert de point d'ancrage (épingle) au
  // point de passage envoyé pour un secteur polygone ; la forme réelle reste le contour, pas ce centre.
  function centreApprox(points) {
    let la = 0, lo = 0;
    for (const [x, y] of points) { la += x; lo += y; }
    return { lat: la / points.length, lon: lo / points.length };
  }
  // Contour approchant un cercle (n sommets régulièrement espacés), pour l'envoyer comme zone de signalement :
  // le protobuf Waypoint a bien un rayon natif (geofence_radius) mais c'est un champ de géorepérage pour la
  // réception (alerte d'entrée/sortie), pas une forme garantie affichée par les autres applis ; on préfère donc
  // notre propre contour en polyline, repris par nos cartes sœurs. Formule du cercle de rayon constant sur la
  // sphère (cf. distanceLimite/secteurs.js pour la distance inverse).
  function pointsCercle(centre, rayon, n = 24) {
    const lat0 = centre.lat * RAD, d = rayon / R;
    const pts = [];
    for (let i = 0; i < n; i++) {
      const brg = (i / n) * 2 * Math.PI;
      const lat2 = Math.asin(Math.sin(lat0) * Math.cos(d) + Math.cos(lat0) * Math.sin(d) * Math.cos(brg));
      const lon2 = centre.lon * RAD + Math.atan2(Math.sin(brg) * Math.sin(d) * Math.cos(lat0), Math.cos(d) - Math.sin(lat0) * Math.sin(lat2));
      pts.push([Math.round((lat2 / RAD) * 1e6) / 1e6, Math.round((((lon2 / RAD + 540) % 360) - 180) * 1e6) / 1e6]);
    }
    return pts;
  }
  const api = { centreApprox, pointsCercle };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else racine.GeoSecteur = api;
})(typeof window !== 'undefined' ? window : globalThis);

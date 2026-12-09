'use strict';
// Couverture mesurée : chaque paquet reçu par une passerelle (ou par le module de la carte) alors que l'on connaît
// la position de son émetteur est une mesure réelle « depuis ce point, la passerelle X reçoit à tel SNR ».
// Réception directe (0 saut) = la zone est couverte par X ; réception après relais = couverte par le maillage.
// Les nœuds à position volontairement floutée (précision < 16 bits, ± 360 m ou plus) sont écartés.
//
// Pavage hexagonal (spec « 8 fonctionnalités meshrank.net », point 2, remplace l'ancien pavage carré 500 m) :
// chaque mesure est projetée en mètres (repère local, origine arbitraire mais cohérente pour un seul appel de
// calculer()) puis assignée à une cellule hexagonale « pointy-top » par coordonnées axiales (q, r), comme
// n'importe quel pavage hexagonal classique (cube rounding). Le repère local recalcule la distorsion cos(latitude)
// une fois par appel, à partir de la latitude moyenne des mesures de CET appel (pas une constante globale) : sur
// une zone de la taille d'un département ou d'une région, la variation de latitude est trop faible pour fausser
// la forme des hexagones ; sur une carte Monde affichant plusieurs continents en un seul appel, cette
// approximation se dégraderait (à revoir avec Olivier si la carte Monde doit un jour agréger plusieurs zones très
// éloignées en un seul calcul plutôt qu'une bbox relativement compacte).
const RAYON_HEX_M = 300; // centre -> sommet ; surface ≈ 0,23 km² (comparable à l'ancien carré 500 m, 0,25 km²)
const RACINE3 = Math.sqrt(3);
const M_PAR_DEGRE_LAT = 111320;

// Repère métrique local : origine (0,0) à (0°, 0°), longitude mise à l'échelle par cos(latRef) (une seule fois
// par appel de calculer(), voir commentaire ci-dessus).
function creerRepere(latRef) {
  const mParDegreLon = M_PAR_DEGRE_LAT * Math.cos((latRef * Math.PI) / 180) || M_PAR_DEGRE_LAT;
  return {
    versXY: (lat, lon) => [lon * mParDegreLon, lat * M_PAR_DEGRE_LAT],
    versLatLon: (x, y) => [y / M_PAR_DEGRE_LAT, x / mParDegreLon],
  };
}
// Arrondi aux coordonnées cubiques entières les plus proches (algorithme standard de pavage hexagonal)
function arrondirAxial(qf, rf) {
  let x = qf, z = rf, y = -x - z;
  let rx = Math.round(x), ry = Math.round(y), rz = Math.round(z);
  const dx = Math.abs(rx - x), dy = Math.abs(ry - y), dz = Math.abs(rz - z);
  if (dx > dy && dx > dz) rx = -ry - rz;
  else if (dy > dz) ry = -rx - rz;
  else rz = -rx - ry;
  return [rx, rz]; // [q, r]
}
// Point (mètres) -> cellule hexagonale « pointy-top » contenant ce point
function axialDe(x, y, rayon) {
  const qf = ((RACINE3 / 3) * x - y / 3) / rayon;
  const rf = ((2 / 3) * y) / rayon;
  return arrondirAxial(qf, rf);
}
// Cellule (q, r) -> centre en mètres
function centreAxial(q, r, rayon) {
  return [rayon * RACINE3 * (q + r / 2), rayon * 1.5 * r];
}
// Les 6 sommets d'un hexagone « pointy-top » centré en (cx, cy), en mètres (premier sommet à -30°)
function sommetsHex(cx, cy, rayon) {
  const s = [];
  for (let i = 0; i < 6; i++) {
    const a = ((60 * i - 30) * Math.PI) / 180;
    s.push([cx + rayon * Math.cos(a), cy + rayon * Math.sin(a)]);
  }
  return s;
}

function creerCouvertureMesuree(stockage) {
  const db = stockage.db;
  let cache = null;

  function points(depuis, filtreNoeud) {
    const recs = db.prepare(`SELECT r.passerelle, r.snr, r.rssi, r.sauts, r.heure, p.de
      FROM receptions r JOIN paquets p ON p.rowid = r.paquet
      WHERE r.heure >= ? AND r.passerelle != p.de AND COALESCE(p.via_mqtt, 0) = 0 ${filtreNoeud != null ? 'AND p.de = ?' : ''}`)
      .all(...(filtreNoeud != null ? [depuis, filtreNoeud] : [depuis]));
    const noeuds = new Map(stockage.q.noeuds.all().map((n) => [n.num, n]));
    const histo = new Map();
    const positionsDe = (num) => {
      if (!histo.has(num)) histo.set(num, db.prepare('SELECT heure, lat, lon FROM positions WHERE num = ? ORDER BY heure').all(num));
      return histo.get(num);
    };
    const sortie = [];
    for (const r of recs) {
      const n = noeuds.get(r.de), gw = noeuds.get(r.passerelle);
      if (!n || n.lat == null || !gw || gw.lat == null) continue;
      if (n.precision_bits != null && n.precision_bits > 0 && n.precision_bits < 16) continue;
      const h = positionsDe(r.de);
      let pos = null;
      if (h.length) {
        let lo = 0, hi = h.length - 1, k = -1;
        while (lo <= hi) { const m = (lo + hi) >> 1; if (h[m].heure <= r.heure) { k = m; lo = m + 1; } else hi = m - 1; }
        pos = k >= 0 ? h[k] : h[0].heure - r.heure < 2 * 3600000 ? h[0] : null;
      } else pos = { lat: n.lat, lon: n.lon };
      if (!pos) continue;
      sortie.push({ mobile: h.length > 1, lat: pos.lat, lon: pos.lon, de: r.de, passerelle: r.passerelle, snr: r.snr, rssi: r.rssi, sauts: r.sauts, heure: r.heure, gwLat: gw.lat, gwLon: gw.lon });
    }
    return { sortie, noeuds };
  }

  // Surface d'un hexagone régulier de rayon (centre -> sommet) « rayon » mètres : (3√3/2)·rayon²
  const SURFACE_HEX_KM2 = ((3 * RACINE3) / 2) * RAYON_HEX_M * RAYON_HEX_M / 1e6;

  function calculer({ jours = 7, noeud = null } = {}) {
    const cle = `${jours}|${noeud}`;
    if (cache && cache.cle === cle && Date.now() - cache.heure < 120000) return cache.r;
    const depuis = Date.now() - jours * 86400000;
    const { sortie, noeuds } = points(depuis, noeud);
    const nom = (x) => { const n = noeuds.get(x); return n ? n.nom_long || n.nom_court || n.id : String(x); };
    if (!sortie.length) {
      const vide = { jours, noeud, mesures: 0, cellules: [], directes: 0, viaRelais: 0, surfaceKm2: 0, emetteurs: 0, rayonM: RAYON_HEX_M };
      cache = { cle, heure: Date.now(), r: vide };
      return vide;
    }
    // Latitude de référence du repère métrique local : moyenne des mesures de CET appel (voir commentaire en
    // tête de fichier sur la distorsion cos(latitude), gérée une fois par appel plutôt que par une constante).
    const latRef = sortie.reduce((s, p) => s + p.lat, 0) / sortie.length;
    const repere = creerRepere(latRef);
    const cellules = new Map();
    for (const p of sortie) {
      const [x, y] = repere.versXY(p.lat, p.lon);
      const [q, r] = axialDe(x, y, RAYON_HEX_M);
      const k = q + ':' + r;
      let c = cellules.get(k);
      if (!c) { c = { q, r, n: 0, direct: 0, snrMax: null, passerelles: new Map(), emetteurs: new Set(), dernier: 0 }; cellules.set(k, c); }
      c.n++;
      c.emetteurs.add(p.de);
      c.dernier = Math.max(c.dernier, p.heure);
      if (p.sauts === 0) {
        c.direct++;
        if (p.snr != null && (c.snrMax == null || p.snr > c.snrMax)) c.snrMax = p.snr;
        const g = c.passerelles.get(p.passerelle) || { num: p.passerelle, snr: null, n: 0 };
        g.n++; if (p.snr != null && (g.snr == null || p.snr > g.snr)) g.snr = p.snr;
        c.passerelles.set(p.passerelle, g);
      }
    }
    const liste = [...cellules.values()].map((c) => {
      const [cx, cy] = centreAxial(c.q, c.r, RAYON_HEX_M);
      const [lat, lon] = repere.versLatLon(cx, cy);
      const sommets = sommetsHex(cx, cy, RAYON_HEX_M).map(([x, y]) => repere.versLatLon(x, y)).map(([la, lo]) => [+la.toFixed(6), +lo.toFixed(6)]);
      return {
        lat: +lat.toFixed(6), lon: +lon.toFixed(6), sommets, n: c.n, direct: c.direct, snrMax: c.snrMax, dernier: c.dernier,
        emetteurs: [...c.emetteurs].slice(0, 5).map(nom),
        passerelles: [...c.passerelles.values()].sort((a, b) => (b.snr ?? -99) - (a.snr ?? -99)).slice(0, 4).map((g) => ({ nom: nom(g.num), snr: g.snr, n: g.n })),
      };
    });
    const r = {
      jours, noeud, mesures: sortie.length, cellules: liste,
      directes: liste.filter((c) => c.direct).length, viaRelais: liste.filter((c) => !c.direct).length,
      surfaceKm2: Math.round(liste.length * SURFACE_HEX_KM2 * 100) / 100,
      emetteurs: new Set(sortie.map((p) => p.de)).size,
      rayonM: RAYON_HEX_M,
    };
    cache = { cle, heure: Date.now(), r };
    return r;
  }

  // Mesures directes pour calibrer le modèle de relief : point mesuré → passerelle, avec le SNR reçu
  function liensCalibration(jours = 7, max = 600) {
    const { sortie, noeuds } = points(Date.now() - jours * 86400000, null);
    const meilleurs = new Map();
    for (const p of sortie) {
      if (p.sauts !== 0 || p.snr == null || !p.mobile) continue; // nœuds fixes : déjà comptés par les liaisons radio
      const k = `${p.lat.toFixed(3)},${p.lon.toFixed(3)}>${p.passerelle}`;
      const x = meilleurs.get(k);
      if (!x || p.snr > x.snr) meilleurs.set(k, p);
    }
    return [...meilleurs.values()].slice(0, max).map((p) => {
      const g = noeuds.get(p.passerelle), e = noeuds.get(p.de);
      return { a: { lat: p.lat, lon: p.lon }, b: { lat: p.gwLat, lon: p.gwLon }, snr: p.snr, nom: `${e ? e.nom_court || e.id : p.de} → ${g ? g.nom_court || g.id : p.passerelle} (mesure)` };
    });
  }

  return { calculer, liensCalibration };
}

module.exports = { creerCouvertureMesuree };

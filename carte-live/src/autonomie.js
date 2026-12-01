'use strict';
// Badge « autonomie restante » d'un nœud : une estimation en jours, à partir de la télémétrie déjà remontée
// (niveau de batterie en %, voir base.js/decodeur.js), pour un bénévole qui doit savoir si un relais va tenir
// sans soleil, pas pour un calcul d'ingénieur. Méthode volontairement simple, à expliquer dans le wiki :
//
//  1. On ne garde que les relevés de batterie valides des derniers jours (0-100 % ; au-delà, le nœud est jugé
//     alimenté sur secteur : voir ailleurs dans le code, n.batterie > 100).
//  2. Une régression linéaire très simple (moindres carrés) du niveau de batterie en fonction du temps donne une
//     pente : le nombre de points de pourcentage perdus (ou gagnés) par jour en moyenne sur la période observée.
//     Que le nœud soit sur batterie seule ou avec un panneau solaire qui compense une partie de la consommation,
//     la pente constatée résume déjà les deux à la fois : pas besoin de modéliser le soleil.
//  3. Si la pente est stable ou positive (le solaire suit, ou dépasse, la consommation) : pas de compte à rebours,
//     le nœud tient tant que l'ensoleillement récent se maintient.
//  4. Sinon, autonomie = batterie actuelle / perte quotidienne, plafonnée à un an (au-delà, donner un chiffre
//     précis n'aurait aucun sens pour si peu de données).
//
// Ordre de grandeur seulement : une estimation sur 2 jours de télémétrie peut se tromper du simple au double, et
// un nœud qui passe de plein soleil à plusieurs jours de brouillard verra sa pente réelle s'aggraver sans préavis.
// Rien de tout cela ne commande quoi que ce soit (pas d'arrêt, pas d'envoi radio) : affichage seul.

const UN_JOUR_MS = 86400000;
const PENTE_STABLE_POURCENT_PAR_JOUR = 0.3; // sous ce seuil (perte ou gain), jugé stable : pas de compte à rebours
const PLAFOND_JOURS = 365;
const DUREE_MIN_MS = 12 * 3600000; // moins de 12 h de relevés : trop tôt pour une tendance
const POINTS_MIN = 4;

// releves : [{ heure, batterie }], dans n'importe quel ordre. maintenant : pour les essais (horloge figée).
function estimerAutonomie(releves, { maintenant = Date.now() } = {}) {
  const valides = (releves || [])
    .filter((r) => r && Number.isFinite(r.heure) && Number.isFinite(r.batterie) && r.batterie >= 0 && r.batterie <= 100 && r.heure <= maintenant)
    .sort((a, b) => a.heure - b.heure);

  if (!valides.length) return { jours: null, fiable: false, motif: 'aucune-mesure' };

  const derniere = valides[valides.length - 1];
  const batterieActuelle = derniere.batterie;

  if (valides.length < POINTS_MIN || derniere.heure - valides[0].heure < DUREE_MIN_MS) {
    return { jours: null, fiable: false, motif: 'pas-assez-de-mesures', batterieActuelle };
  }

  // Régression linéaire : x en jours depuis la première mesure (évite les grands nombres de l'horodatage Unix,
  // qui font perdre en précision flottante), y en pourcentage de batterie.
  const x0 = valides[0].heure;
  const xs = valides.map((r) => (r.heure - x0) / UN_JOUR_MS);
  const ys = valides.map((r) => r.batterie);
  const n = xs.length;
  const xBar = xs.reduce((a, b) => a + b, 0) / n;
  const yBar = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - xBar) * (ys[i] - yBar); den += (xs[i] - xBar) ** 2; }
  const pente = den > 0 ? num / den : 0; // % par jour ; négatif = ça se décharge

  if (pente > -PENTE_STABLE_POURCENT_PAR_JOUR) {
    return { jours: null, fiable: true, motif: 'stable', pentePourJour: Math.round(pente * 100) / 100, batterieActuelle };
  }

  const joursBruts = batterieActuelle / -pente;
  const jours = Math.max(0, Math.round(Math.min(joursBruts, PLAFOND_JOURS)));
  return {
    jours, fiable: true, motif: 'tendance', plafonne: joursBruts > PLAFOND_JOURS,
    pentePourJour: Math.round(pente * 100) / 100, batterieActuelle,
  };
}

module.exports = { estimerAutonomie, PLAFOND_JOURS };

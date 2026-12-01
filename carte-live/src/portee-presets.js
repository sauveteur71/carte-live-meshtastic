'use strict';
// Portée radio plausible par preset Meshtastic : sert à repérer une liaison RF « directe » (0 saut, ou
// voisinage/traceroute) géographiquement invraisemblable, signe probable d'un pont MQTT communautaire qui
// réémet localement en LoRa un paquet reçu par MQTT depuis un réseau lointain (parfois à des centaines de km),
// comme certains firmwares « observer MQTT bridge » (voir par exemple https://github.com/xJARiD/MeshCore-EastMesh
// pour un pont du même esprit côté MeshCore). Sur une carte qui déduit des liaisons radio directes à partir des
// paquets reçus, ce genre de pont crée de fausses liaisons entre deux nœuds en réalité bien trop éloignés pour
// être en portée directe.
//
// Les valeurs ci-dessous sont volontairement généreuses : le but n'est pas de borner la portée au mètre près
// (le LoRa longue portée dépasse largement l'horizon radioélectrique classique dans de bonnes conditions —
// relais en vue directe depuis un sommet, conduit troposphérique...) mais de repérer les cas clairement
// aberrants, où la distance dépasse largement ce que le preset permettrait même avec un relais exceptionnel en
// vue directe. Une liaison plus courte que la borne n'est donc jamais signalée comme suspecte, même sans aucune
// visibilité directe entre les deux points ; une liaison bien plus longue, elle, est très probablement un
// artefact de pont MQTT plutôt qu'une vraie réception radio.
//
// Sources (ordre de grandeur, pas des bilans de liaison précis) : retours de terrain et tests DX de la
// communauté Meshtastic (meshtastic.discourse.group, groupes « LongRange »), où les liaisons les plus longues
// confirmées en vue directe (sommet à sommet, ballon stratosphérique, bateau au large) atteignent couramment
// 300 à 400 km sur LongFast, et davantage sur les presets à facteur d'étalement plus élevé (SF12, voire bande
// plus étroite) qui offrent le meilleur gain de traitement — jusqu'à plus de 700 km rapportés en conditions
// exceptionnelles. Classement ci-dessous par gain de traitement décroissant (bande passante étroite + SF élevé
// = portée la plus longue, mais débit le plus faible).
const PORTEE_PLAUSIBLE_KM = {
  // Presets « longue portée » classiques (bande 125 kHz ou moins, SF11/SF12)
  VERY_LONG_SLOW: 600, // BW 31,25 kHz, SF12 : le plus lent, la meilleure sensibilité
  LONG_SLOW: 500, // BW 125 kHz, SF12
  LONG_MODERATE: 450, // BW 125 kHz, SF11, CR4/8
  LONG_FAST: 400, // BW 250 kHz, SF11 : le preset par défaut, le plus répandu
  // Presets « narrowband » / « lite » des régions à bande plus étroite (EU_868 narrow 62,5 kHz, EU_866 lite)
  NARROW_SLOW: 550,
  TINY_SLOW: 550,
  LITE_SLOW: 500,
  NARROW_FAST: 400,
  TINY_FAST: 400,
  LITE_FAST: 350,
  // Presets « moyens » (bande 250 kHz, SF10/SF11)
  MEDIUM_SLOW: 300,
  MEDIUM_FAST: 220,
  MEDIUM_TURBO: 180,
  // Presets « courts » (bande 250 à 500 kHz, SF7/SF8) : débit élevé, portée bien plus faible
  SHORT_SLOW: 150,
  SHORT_FAST: 100,
  SHORT_TURBO: 80, // BW 500 kHz, SF7 : le plus rapide, la portée la plus courte
  // Réglage MeshCore français (869,618 MHz, BW 62,5 kHz, SF8, CR8) : bande étroite mais SF modéré, entre un
  // preset « court » et un preset « moyen » Meshtastic pour la portée.
  MESHCORE_FR: 250,
};

// Preset inconnu ou non reconnu : on retient la borne de LongFast, le preset le plus répandu sur le réseau
// Meshtastic (et une valeur médiane parmi les presets ci-dessus).
const PORTEE_PAR_DEFAUT_KM = PORTEE_PLAUSIBLE_KM.LONG_FAST;

/** Portée plausible (km, marge généreuse) pour un preset LoRa Meshtastic donné (ex. 'LONG_FAST'). */
function porteePlausibleKm(preset) {
  if (!preset) return PORTEE_PAR_DEFAUT_KM;
  return PORTEE_PLAUSIBLE_KM[String(preset).toUpperCase()] ?? PORTEE_PAR_DEFAUT_KM;
}

module.exports = { porteePlausibleKm, PORTEE_PLAUSIBLE_KM, PORTEE_PAR_DEFAUT_KM };

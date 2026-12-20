'use strict';
// Sujet racine MQTT : la carte ajoute elle-même « /# » ; une racine saisie avec « /# » (ou « / ») au bout est corrigée
// (sinon l'abonnement « …/#/# » est refusé par le broker et plus aucun paquet n'arrive)
const nettoyerRacine = (r) => String(r || '').trim().replace(/\/+(#)?$/, '').replace(/\/+$/, '');

// Lecture de la configuration (variables d'environnement, voir fichier .env)

function nombre(nom, defaut) {
  const v = process.env[nom];
  if (v === undefined || v === '') return defaut;
  const n = Number(v);
  return Number.isFinite(n) ? n : defaut;
}

// Valeurs anglaises acceptées dans le .env (édition monde) : yes/no/true/false/on/off, et pour les listes de choix
// les équivalents anglais des valeurs françaises (dark → sombre, both → les-deux…)
const ALIAS_OUI_NON = { yes: 'oui', y: 'oui', true: 'oui', on: 'oui', no: 'non', n: 'non', false: 'non', off: 'non' };
const ALIAS_VALEURS = {
  CARTE_FOND: { dark: 'sombre', map: 'plan', 'dark-map': 'plan-sombre', 'map-dark': 'plan-sombre', satellite: 'photos', aerial: 'photos', topographic: 'topo' },
  CARTE_RESEAUX: { both: 'les-deux', all: 'les-deux' },
  MESHCORE_PERIMETRE: { department: 'departement', area: 'departement', neighbours: 'voisins', neighbors: 'voisins', nationwide: 'national', country: 'national' },
};
function texte(nom, defaut = '') {
  const v = process.env[nom];
  if (v === undefined || v === '') return defaut;
  const b = String(v).trim().toLowerCase();
  if (ALIAS_VALEURS[nom] && ALIAS_VALEURS[nom][b]) return ALIAS_VALEURS[nom][b];
  if (ALIAS_OUI_NON[b]) return ALIAS_OUI_NON[b];
  return v;
}

// CANAUX="Fr_Balise=AQ==;D_HauteLoir=AQ==;..."  (nom=clé base64, séparés par ; ou retour ligne)
function lireCanaux(valeur) {
  return valeur
    .split(/[;\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((entree) => {
      const i = entree.indexOf('=');
      if (i < 0) return { nom: entree, cle: 'AQ==' };
      return { nom: entree.slice(0, i).trim(), cle: entree.slice(i + 1).trim() };
    });
}

const config = {
  port: nombre('PORT', 8095),
  // Proxys inversés dont on accepte les en-têtes X-Forwarded-* (syntaxe Express « trust proxy »)
  proxyConfiance: texte('PROXY_CONFIANCE', 'loopback, linklocal, uniquelocal'),
  mqtt: {
    url: texte('MQTT_URL', 'mqtt://localhost:1883'),
    // mqtts:// / wss:// : certificat vérifié, sauf MQTT_TLS_NON_VERIFIE=oui (certificat auto-signé)
    tlsNonVerifie: texte('MQTT_TLS_NON_VERIFIE', 'non') === 'oui',
    utilisateur: texte('MQTT_UTILISATEUR'),
    motDePasse: texte('MQTT_MOT_DE_PASSE'),
    racine: nettoyerRacine(texte('MQTT_RACINE', 'msh/EU_868')),
    // Sujets supplémentaires, séparés par des virgules (ex. flux déjà déchiffré d'un autre serveur)
    sujetsSupplementaires: texte('MQTT_SUJETS_SUPPLEMENTAIRES').split(',').map((s) => s.trim()).filter(Boolean),
    // Brokers supplémentaires écoutés en même temps (bulle régionale + broker voisin…) : « url » ou « url|racine »,
    // séparés par des virgules ; identifiant et mot de passe dans l'adresse (mqtts://nom:motdepasse@hote:8883)
    brokers: texte('MQTT_BROKERS_SUPPLEMENTAIRES').split(',').map((x) => x.trim()).filter(Boolean).map((x) => { const [url, racine] = x.split('|'); return { url: url.trim(), racine: nettoyerRacine((racine || '').trim()) }; }).filter((b) => /^(mqtts?|wss?):\/\//.test(b.url)).slice(0, 5),
  },
  // Interrupteur symétrique de celui de MeshCore (config.meshcore.actif) : MESHTASTIC=non coupe tout le trafic
  // Meshtastic (abonnement MQTT, décodage, routes API, UI) pour une carte MeshCore seul (voir plus bas, ligne ~153).
  meshtastic: { actif: texte('MESHTASTIC', 'oui') !== 'non' },
  canaux: lireCanaux(texte('CANAUX', 'LongFast=AQ==')),
  // Canaux dont les messages texte sont conservés (admin uniquement). Vide = tous les canaux déchiffrés.
  canauxTexte: texte('CANAUX_TEXTE').split(/[,;]/).map((s) => s.trim()).filter(Boolean),
  retentionJours: nombre('RETENTION_JOURS', 7),
  // Messages texte : gardés plus longtemps que le reste du trafic (l'historique d'un canal calme ne disparaît pas)
  messagesRetentionJours: nombre('MESSAGES_RETENTION_JOURS', 90),
  admin: {
    motDePasse: texte('ADMIN_MOT_DE_PASSE'),
    secret: texte('SECRET_SESSION', ''),
  },
  // Précision publique des positions (nombre de décimales, 3 ≈ 100 m). -1 = pas d'arrondi.
  precisionPublique: nombre('PRECISION_PUBLIQUE_DECIMALES', 3),
  // Exports (GeoJSON, Prometheus, Home Assistant) : jeton facultatif exigé s'il est défini
  exportJeton: texte('EXPORT_JETON'),
  noeudsSurveilles: texte('NOEUDS_SURVEILLES').split(/[,;]/).map((s) => s.trim()).filter(Boolean),
  seuils: {
    muetMinutes: nombre('SEUIL_MUET_MINUTES', 120),
    actifMinutes: nombre('SEUIL_ACTIF_MINUTES', 60),
    inactifHeures: nombre('SEUIL_INACTIF_HEURES', 6),
    tensionVolts: nombre('SEUIL_TENSION_VOLTS', 3.5),
    batteriePourcent: nombre('SEUIL_BATTERIE_POURCENT', 20),
    chargeSolaireVolts: nombre('SEUIL_CHARGE_SOLAIRE_VOLTS', 3.95),
    canalPourcent: nombre('SEUIL_CANAL_POURCENT', 25),
    canalCritiquePourcent: nombre('SEUIL_CANAL_CRITIQUE_POURCENT', 40),
    emissionPourcent: nombre('SEUIL_EMISSION_POURCENT', 8),
  },
  carte: {
    titre: texte('CARTE_TITRE', 'Carte live · Réseau Meshtastic'),
    centreLat: nombre('CARTE_CENTRE_LAT', 45.08),
    centreLon: nombre('CARTE_CENTRE_LON', 3.88),
    zoom: nombre('CARTE_ZOOM', 10),
    // Fond de carte par défaut : sombre, plan, plan-sombre, photos ou topo (chaque visiteur peut en changer)
    fond: ({ sombre: 'Sombre', plan: 'Plan IGN', 'plan-sombre': 'Plan IGN sombre', photos: 'Photos aériennes IGN', topo: 'Topographique', topographique: 'Topographique' })[texte('CARTE_FOND', 'sombre').toLowerCase()] || 'Sombre',
    // Réseaux proposés : les-deux, meshtastic ou meshcore (masque les boutons de l'autre réseau)
    // Choix fait en cas de contradiction avec MESHTASTIC=non ou MESHCORE=non (interrupteurs ci-dessous) : un réseau
    // désactivé l'emporte toujours sur ce réglage d'affichage (voir statut diffusé au navigateur dans server.js,
    // la carte ne peut pas « proposer » un réseau dont elle n'écoute plus le trafic).
    reseaux: ['les-deux', 'meshtastic', 'meshcore'].includes(texte('CARTE_RESEAUX', 'les-deux').toLowerCase()) ? texte('CARTE_RESEAUX', 'les-deux').toLowerCase() : 'les-deux',
    // Couches masquées par défaut (Couches ▾) : sommets, routiers, rf, voisinage, traceroute, animations, federation, releves
    couchesMasquees: texte('CARTE_COUCHES_MASQUEES').toLowerCase().split(/[,;\s]+/).filter(Boolean),
    tuiles: {
      // Fond sombre Esri (gratuit, sans clé). Les serveurs OpenStreetMap bloquent ce type d'usage (erreur 403).
      url: texte('CARTE_TUILES_URL', 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'),
      etiquettes: texte('CARTE_TUILES_ETIQUETTES_URL', 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}'),
      zoomMaxNatif: nombre('CARTE_TUILES_ZOOM_MAX', 16),
      attribution: texte('CARTE_TUILES_ATTRIBUTION', 'Fond &copy; Esri, HERE, Garmin, &copy; contributeurs OpenStreetMap'),
      sombre: texte('CARTE_TUILES_SOMBRES', 'non') === 'oui',
    },
  },
  // Connexion directe au module Meshtastic de la maison (TCP, port 4403). Vide = désactivé.
  radio: {
    hote: texte('RADIO_HOTE'),
    port: nombre('RADIO_PORT', 4403),
    // Si un autre client (appli téléphone) prend le module, la carte attend avant de reprendre la main
    pauseMinutes: nombre('RADIO_PAUSE_MINUTES', 10),
    // Traceroutes automatiques vers les relais connus du module (0 = désactivé)
    tracerouteIntervalleMinutes: nombre('TRACEROUTE_INTERVALLE_MINUTES', 180),
    tracerouteEspacementSecondes: nombre('TRACEROUTE_ESPACEMENT_SECONDES', 90),
    // Cibles explicites (!id ou nom court, virgules). Vide = relais et nœuds surveillés entendus en radio
    tracerouteCibles: texte('TRACEROUTE_CIBLES').split(/[,;]/).map((s) => s.trim()).filter(Boolean),
    // Pas de traceroute automatique si le module émet déjà plus que ce pourcentage du temps (limite légale 10 %)
    emissionMaxPourcent: nombre('TRACEROUTE_EMISSION_MAX_POURCENT', 6),
  },
  // Source complémentaire : API v1 de MeshMonitor (noms, rôles, sauts et liens vus par le nœud local)
  // Passerelle inter-réseaux Meshtastic ⇄ MeshCore (messages de canal) : désactivée par défaut
  // PASSERELLE=1 : active au premier démarrage ; PASSERELLE=0 : interdite (sinon l'admin l'active dans l'interface)
  passerelle: { actif: /^(1|oui|true|on)$/i.test(texte('PASSERELLE', '')), interdite: /^(0|non|false|off)$/i.test(texte('PASSERELLE', '')) },
  meshmonitor: {
    url: texte('MESHMONITOR_URL').replace(/\/+$/, ''),
    jeton: texte('MESHMONITOR_JETON'),
    sources: texte('MESHMONITOR_SOURCES').split(',').map((s) => s.trim()).filter(Boolean),
    intervalleSecondes: nombre('MESHMONITOR_INTERVALLE_SECONDES', 300),
  },
  // Zone « Haute-Loire » : sud, ouest, nord, est (degrés)
  zone: (() => {
    const v = texte('ZONE_BBOX', '44.74,3.08,45.43,4.49').split(',').map(Number);
    return v.length === 4 && v.every(Number.isFinite) ? v : [44.74, 3.08, 45.43, 4.49];
  })(),
  zoneNom: texte('ZONE_NOM', 'Haute-Loire'),
  // Client et flasheur officiels Meshtastic (vide = calculé : même machine, ports 8443/10000 en HTTPS ou 8096/8097 en HTTP)
  urlClient: texte('URL_CLIENT_MESHTASTIC'),
  urlFlasher: texte('URL_FLASHER'),
  // Bandeau anglais « Switch to the world map » pour les visiteurs dont le navigateur n'est pas en français.
  // Désactivé par défaut (chaque installation choisit) ; adresse invalide (autre que http/https) = adresse par défaut.
  bandeauMonde: {
    actif: texte('BANDEAU_MONDE', 'non') === 'oui',
    url: (() => { const u = String(texte('BANDEAU_MONDE_URL')).trim(); return /^https?:\/\/[^\s"'<>]+$/i.test(u) ? u : 'https://github.com/sauveteur71/live-mesh-map-world'; })(),
  },
  // Au-delà de cette distance, une « liaison radio directe » est jugée impossible (erreur de position ou de relais)
  lienDistanceMaxKm: nombre('LIEN_DISTANCE_MAX_KM', 120),
  // Preset LoRa du réseau (pour le temps d'émission) si le module radio ne l'a pas communiqué
  reseauPreset: texte('RESEAU_PRESET', 'LONG_FAST'),
  fichierBase: texte('FICHIER_BASE', '/data/carte-live.db'),
  // MeshCore : flux des observateurs (meshcoretomqtt) et republication de ce que capte le companion de la carte
  meshcore: {
    actif: texte('MESHCORE', 'oui') !== 'non',
    racine: texte('MESHCORE_RACINE', 'meshcore').replace(/\/+$/, ''),
    // Code de zone des sujets (aéroport le plus proche, ex. LPY = Le Puy)
    iata: texte('MESHCORE_IATA', 'LPY').toUpperCase(),
    republier: texte('MESHCORE_REPUBLIER', 'oui') !== 'non',
    // Canaux de groupe à déchiffrer : Public, #nom (canal « hashtag ») ou nom=secret (32 caractères hexadécimaux)
    canaux: texte('MESHCORE_CANAUX', 'Public').split(/[;\n]/).map((s) => s.trim()).filter(Boolean),
    // Répéteur « muet » au-delà de ce délai (les répéteurs MeshCore s'annoncent peu : 12 h par défaut)
    muetHeures: nombre('MESHCORE_MUET_HEURES', 26),
    // Paquets et réceptions MeshCore (flux national, très volumineux) : conservés moins longtemps que le reste
    retentionPaquetsJours: nombre('MESHCORE_RETENTION_PAQUETS_JOURS', 2),
    // Périmètre des paquets MeshCore conservés : 'departement', 'voisins' (département + limitrophes) ou 'national'.
    // Un paquet est gardé si l'observateur qui l'a capté est dans le périmètre (le flux national est très lourd).
    // Liaisons déduites des chemins : taille minimale des hachages (1 octet = préfixes ambigus, liaisons parfois fausses)
    liensOctetsMin: [1, 2, 3].includes(nombre('MESHCORE_LIENS_OCTETS_MIN', 2)) ? nombre('MESHCORE_LIENS_OCTETS_MIN', 2) : 2,
    perimetre: ['departement', 'voisins', 'national'].includes(texte('MESHCORE_PERIMETRE', 'voisins')) ? texte('MESHCORE_PERIMETRE', 'voisins') : 'voisins',
    // Codes de zone acceptés pour les observateurs dont la position est inconnue (en plus de MESHCORE_IATA)
    // Réglage radio attendu du companion (fréquence,bande,SF,CR) ; « non » : aucun avertissement
    radioAttendue: (() => {
      const v = texte('MESHCORE_RADIO_ATTENDUE', '869.618,62.5,8,8').trim();
      if (/^(non|aucun|aucune|0)$/i.test(v)) return null;
      const m = v.split(/[,;\s]+/).map(Number);
      return m.length === 4 && m.every((x) => Number.isFinite(x)) ? { freq: m[0], bw: m[1], sf: m[2], cr: m[3] } : { freq: 869.618, bw: 62.5, sf: 8, cr: 8 };
    })(),
    iataVoisins: texte('MESHCORE_IATA_VOISINS').split(/[,;\s]+/).map((x) => x.trim().toUpperCase()).filter(Boolean),
    // Interrogation automatique de l'état des répéteurs surveillés (0 = jamais) et nombre max. par tour
    supervisionHeures: nombre('MESHCORE_SUPERVISION_HEURES', 3),
    // Observatoires publics CoreScope (API REST ouverte) : « https://hote » ou « https://hote=AUS,HOU » (codes de zone
    // des observateurs à garder), séparés par ; ou un par ligne. Interrogés toutes les N secondes, plafond par minute.
    corescope: {
      sources: require('./meshcore/corescope').lireSources(texte('MESHCORE_CORESCOPE')),
      intervalleS: Math.min(300, Math.max(10, nombre('MESHCORE_CORESCOPE_INTERVALLE', 20))),
      maxParMinute: Math.min(600, Math.max(5, nombre('MESHCORE_CORESCOPE_MAX_MINUTE', 60))),
    },
    supervisionMax: nombre('MESHCORE_SUPERVISION_MAX', 8),
    // Durée maximale accordée à un nœud dans une tâche MeshCore (src/meshcore/administration.js). Au-delà, le nœud
    // est déclaré sans réponse et la tâche passe au suivant, au lieu de bloquer toute la file (relevés, supervision).
    // Relevé rapide : télémétrie, état, chemin, trace, annonce, horloge, redémarrage. Lecture : tout le reste.
    plafondReleveMin: Math.min(30, Math.max(1, nombre('MESHCORE_PLAFOND_RELEVE_MIN', 4))),
    plafondLectureMin: Math.min(240, Math.max(5, nombre('MESHCORE_PLAFOND_LECTURE_MIN', 60))),
  },
  // Mur des donateurs (voir src/donateurs.js) : tout est désactivé par défaut, rien n'est codé en dur.
  // Ces réglages peuvent aussi être faits depuis la page d'administration (enregistrés alors dans donateurs.json).
  donateurs: {
    helloasso: {
      actif: texte('HELLOASSO_ACTIF', 'non') === 'oui',
      clientId: texte('HELLOASSO_CLIENT_ID'),
      clientSecret: texte('HELLOASSO_CLIENT_SECRET'),
      organisation: texte('HELLOASSO_ORGANISATION', 'radioclub-du-velay'),
      formulaire: texte('HELLOASSO_FORMULAIRE', '2'),
      type: texte('HELLOASSO_TYPE', 'Donation'), // type du formulaire : Donation, CrowdFunding, Membership, Event, PaymentForm, Checkout, Shop
    },
    githubSponsors: {
      actif: texte('GITHUB_SPONSORS_ACTIF', 'non') === 'oui',
      jeton: texte('GITHUB_SPONSORS_JETON'),
      compte: texte('GITHUB_SPONSORS_COMPTE', 'sauveteur71'),
    },
    intervalleHeures: nombre('DONATEURS_INTERVALLE_HEURES', 1),
  },
};

// ---- Réglages faits depuis la carte (assistant d'installation, page Réglages) ----------------
// Ils sont enregistrés dans le volume de données et priment sur le fichier .env.
const fs = require('fs');
const path = require('path');
config.departement = { code: texte('DEPARTEMENT', '43'), nom: texte('ZONE_NOM', 'Haute-Loire') };
config.inscriptions = texte('INSCRIPTIONS', 'validation'); // fermees | validation | ouvertes
config.fichierReglages = path.join(path.dirname(config.fichierBase), 'reglages.json');
config.reglages = {};
// Valeurs venues du .env (avant les réglages de la page d'administration, qui les remplacent) : pour savoir
// d'où vient chaque valeur, et pour pouvoir revenir au .env
config.env = {
  titre: config.carte.titre, departement: { ...config.departement }, inscriptions: config.inscriptions,
  mqtt: { url: config.mqtt.url, utilisateur: config.mqtt.utilisateur, racine: config.mqtt.racine, motDePasseDefini: !!config.mqtt.motDePasse, brokers: config.mqtt.brokers.map((b) => ({ ...b })) },
  canaux: config.canaux.map((c) => `${c.nom}=${c.cle}`).join('\n'),
};
function appliquerReglages(r) {
  if (!r || typeof r !== 'object') return;
  if (r.titre) config.carte.titre = r.titre;
  if (r.departement && r.departement.code) config.departement = r.departement;
  if (Array.isArray(r.zone) && r.zone.length === 4 && r.zone.every(Number.isFinite)) config.zone = r.zone;
  if (r.zoneNom) config.zoneNom = r.zoneNom;
  if (Array.isArray(r.centre) && r.centre.length === 2) [config.carte.centreLat, config.carte.centreLon] = r.centre;
  if (Number.isFinite(r.zoom)) config.carte.zoom = r.zoom;
  if (r.mqtt) {
    for (const k of ['url', 'utilisateur', 'motDePasse', 'racine']) if (typeof r.mqtt[k] === 'string' && r.mqtt[k] !== '') config.mqtt[k] = r.mqtt[k];
    if (Array.isArray(r.mqtt.sujetsSupplementaires)) config.mqtt.sujetsSupplementaires = r.mqtt.sujetsSupplementaires;
    // Brokers supplémentaires réglés dans la page d'administration (remplacent MQTT_BROKERS_SUPPLEMENTAIRES)
    if (Array.isArray(r.mqtt.brokers)) config.mqtt.brokers = r.mqtt.brokers.filter((b) => b && /^(mqtts?|wss?):\/\//.test(String(b.url || ''))).map((b) => ({ url: String(b.url).trim(), racine: nettoyerRacine(String(b.racine || '').trim()) })).slice(0, 5);
    config.mqtt.racine = nettoyerRacine(config.mqtt.racine);
  }
  if (typeof r.canaux === 'string' && r.canaux.trim()) config.canaux = lireCanaux(r.canaux);
  if (['fermees', 'validation', 'ouvertes'].includes(r.inscriptions)) config.inscriptions = r.inscriptions;
  if (Number.isInteger(r.precisionPublique)) config.precisionPublique = r.precisionPublique;
  if (Number.isInteger(r.retentionJours) && r.retentionJours > 0) config.retentionJours = r.retentionJours;
  if (r.reseauPreset) config.reseauPreset = r.reseauPreset;
  if (r.meshcore && typeof r.meshcore === 'object') {
    const m = r.meshcore;
    if (typeof m.iata === 'string' && /^[A-Z0-9]{2,8}$/i.test(m.iata)) config.meshcore.iata = m.iata.toUpperCase();
    if (typeof m.racine === 'string' && m.racine.trim()) config.meshcore.racine = m.racine.trim().replace(/\/+$/, '');
    if (typeof m.republier === 'boolean') config.meshcore.republier = m.republier;
    if (typeof m.actif === 'boolean') config.meshcore.actif = m.actif;
    if (['departement', 'voisins', 'national'].includes(m.perimetre)) config.meshcore.perimetre = m.perimetre;
    if ([1, 2, 3].includes(m.liensOctetsMin)) config.meshcore.liensOctetsMin = m.liensOctetsMin;
    if (Array.isArray(m.iataVoisins)) config.meshcore.iataVoisins = m.iataVoisins.map((x) => String(x).toUpperCase()).filter((x) => /^[A-Z0-9]{2,8}$/.test(x));
    if (Array.isArray(m.canaux) && m.canaux.length) config.meshcore.canaux = m.canaux.map(String);
    if (Number.isInteger(m.supervisionHeures) && m.supervisionHeures >= 0 && m.supervisionHeures <= 48) config.meshcore.supervisionHeures = m.supervisionHeures;
    if (Number.isInteger(m.plafondReleveMin) && m.plafondReleveMin >= 1 && m.plafondReleveMin <= 30) config.meshcore.plafondReleveMin = m.plafondReleveMin;
    if (Number.isInteger(m.plafondLectureMin) && m.plafondLectureMin >= 5 && m.plafondLectureMin <= 240) config.meshcore.plafondLectureMin = m.plafondLectureMin;
    if (m.corescope && typeof m.corescope === 'object') {
      const c = m.corescope;
      if (Array.isArray(c.sources)) config.meshcore.corescope.sources = require('./meshcore/corescope').lireSources(c.sources);
      if (Number.isInteger(c.intervalleS) && c.intervalleS >= 10 && c.intervalleS <= 300) config.meshcore.corescope.intervalleS = c.intervalleS;
      if (Number.isInteger(c.maxParMinute) && c.maxParMinute >= 5 && c.maxParMinute <= 600) config.meshcore.corescope.maxParMinute = c.maxParMinute;
    }
  }
  // Interrupteur Meshtastic : réglage minimal symétrique à r.meshcore.actif ci-dessus (voir page Réglages)
  if (r.meshtastic && typeof r.meshtastic === 'object' && typeof r.meshtastic.actif === 'boolean') config.meshtastic.actif = r.meshtastic.actif;
}
try {
  config.reglages = JSON.parse(fs.readFileSync(config.fichierReglages, 'utf8'));
  appliquerReglages(config.reglages);
} catch (e) {
  // Aucun fichier : première mise en route. Fichier illisible (coupure pendant une écriture, disque plein) :
  // on le dit clairement et on reprend la copie précédente plutôt que de repartir sans rien dire sur les valeurs du .env
  if (fs.existsSync(config.fichierReglages)) {
    console.error(new Date().toISOString(), `[Réglages] ${config.fichierReglages} illisible (${e.message}) : reprise de la copie précédente`);
    try {
      config.reglages = JSON.parse(fs.readFileSync(config.fichierReglages + '.bak', 'utf8'));
      appliquerReglages(config.reglages);
    } catch { console.error(new Date().toISOString(), '[Réglages] aucune copie utilisable : valeurs du fichier .env'); }
  }
}
// Cas limite de configuration : les deux réseaux coupés en même temps (que ce soit par le .env, MESHTASTIC=non
// et MESHCORE=non, ou par les réglages enregistrés depuis la page d'administration) laisseraient la carte tourner
// sans traiter la moindre trame radio, pour un visiteur qui verrait une carte vide sans explication. C'est traité
// comme une erreur de configuration plutôt que comme un choix voulu : les deux réseaux sont réactivés d'office.
if (!config.meshtastic.actif && !config.meshcore.actif) {
  config.meshtastic.actif = true;
  config.meshcore.actif = true;
  console.error(new Date().toISOString(), '[Réglages] MESHTASTIC=non et MESHCORE=non en même temps : configuration invalide (les deux réseaux ne peuvent pas être coupés ensemble), les deux ont été réactivés automatiquement.');
}
config.lireCanaux = lireCanaux;

module.exports = config;

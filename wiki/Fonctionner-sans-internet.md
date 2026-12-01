# Fonctionner sans internet

Un PC de crise (mairie, association, radio-club) qui perd l'accès à internet — coupure généralisée du réseau
électrique ou téléphonique — doit pouvoir continuer à utiliser **sa** carte, installée sur son propre réseau
local. L'application ne doit dépendre d'internet qu'au moment de l'installation ou d'une mise à jour, jamais
pour fonctionner au quotidien une fois lancée. Cette page documente ce qui a été vérifié et ce qui reste, par
nature, un point de dépendance à internet.

## Ce qui ne dépend jamais d'internet, une fois la carte ouverte

- **Toutes les bibliothèques JavaScript et CSS sont servies par le serveur lui-même**, jamais depuis un CDN :
  Leaflet, MapLibre GL, protomaps-leaflet et D3 viennent du `node_modules` du serveur (`/vendor/leaflet`,
  `/vendor/maplibre`, `/vendor/protomaps-leaflet`, `/vendor/d3-*.min.js`). Aucune page (carte complète, carte
  publique, Secours, ADRASEC, Topologie, Relief 3D, Rejoindre le réseau) ne va chercher un script ou une feuille
  de style ailleurs que sur la carte elle-même.
- **Aucune police téléchargée** : la carte demande la police « Inter » mais ne la télécharge jamais (pas de
  Google Fonts ni d'autre CDN de polices) ; si elle n'est pas installée sur le poste, l'affichage retombe
  simplement sur la police système, sans aucun appel réseau.
- **Application installable (PWA)** : `manifest.webmanifest` et le service worker `sw.js` permettent d'installer
  la carte comme une application (icône sur le bureau ou l'écran d'accueil) et la rechargent instantanément dès
  la deuxième visite, même sans réseau, depuis le cache du navigateur — page, scripts, styles, polices, icônes.
  Les fonds de carte déjà affichés (tuiles vues ou préparées à l'avance) restent eux aussi disponibles hors ligne.
- **Coupure courte du serveur** (redémarrage, coupure réseau locale de quelques secondes à quelques minutes) :
  la carte l'affiche clairement au lieu d'une page blanche — pastille rouge « Reconnexion… » sur la carte
  complète, message « connexion au serveur perdue, reconnexion en cours… » sur la carte publique — et se
  reconnecte toute seule (WebSocket), sans recharger la page ; au retour, la liste des nœuds est resynchronisée.
  Ce n'est pas un objectif de stockage hors ligne complet : messages et positions en direct ne sont pas gardés
  indéfiniment, seule la dernière vue connue reste affichée en attendant le retour du réseau.

## Ce qui a besoin d'internet, par nature — et comment la carte s'en sort sans

| Fonction | Internet nécessaire | Dégradation si absent |
| --- | --- | --- |
| Fond de carte par défaut (tuiles IGN Géoplateforme / OpenTopoMap) | Oui | **Déjà résolu** : un fond de carte hors ligne (voir plus bas) peut être téléchargé une fois, puis sert sans aucun accès internet ensuite |
| Radar de pluie (RainViewer), vent au foyer d'un feu (Open-Meteo) | Oui, couches optionnelles activées à la demande | Message d'erreur clair dans la couche concernée ; le reste de la carte continue de fonctionner normalement |
| Mur des donateurs (carte publique) | Oui | Absent silencieusement, sans erreur visible, si le service est injoignable |
| Téléchargement du relief (MNT IGN/Copernicus), des points hauts (Overpass/OSM), du fond hors ligne (Protomaps) | Oui, actions ponctuelles demandées par l'administrateur | Action refusée avec un message clair ; les données déjà téléchargées restent utilisables |
| Liens ouverts volontairement (don HelloAsso, code source GitHub, configurateur MeshCore, meshtastic.org, hydro.eaufrance.fr, vigicrues.gouv.fr…) | Oui, à l'ouverture du lien seulement | N'affecte jamais le fonctionnement de la carte elle-même |

### Fond de carte hors ligne (déjà intégré)

La carte sait déjà fonctionner sans aucun fond de tuiles en ligne : *Réglages › Outils › « Fond de carte hors
ligne »* télécharge un extrait **PMTiles** (carte vectorielle OpenStreetMap, projet Protomaps) centré sur le
département, ses voisins, une région ou la France entière (50 à quelques centaines de Mo selon la zone et le
zoom). Une fois téléchargé, ce fichier est stocké à côté de la base (`fonds/fond.pmtiles`) et servi par la carte
elle-même : routes, chemins, cours d'eau, forêts et noms de lieux s'affichent sans le moindre accès internet,
même pendant une coupure totale. Seul le téléchargement initial (ou son renouvellement) a besoin d'internet —
exactement le principe demandé pour un PC de crise. Voir la page *Couverture et sites*.

## Fiche papier de secours

Si même les écrans ou l'électricité viennent à manquer, un document papier reste lisible. Le bouton **« Fiche
papier de secours »** (menu *Outils* de la carte complète, ou lien sur la carte publique) ouvre une page
imprimable (`/fiche-papier`, sans connexion requise) réunissant :

- l'annuaire du ou des canaux de référence publiés par l'administrateur (même source que la page *Rejoindre le
  réseau* et que `/api/public/rejoindre`) : lien de canal, QR code, région LoRa, limite de sauts conseillée,
  réglages MeshCore ;
- la liste des nœuds actuellement connus (nom, rôle, état, dernière position connue, dernier contact), avec les
  **mêmes règles de confidentialité que la carte publique** : jamais de position exacte pour un particulier
  (position arrondie), jamais un message ni un canal restreint.

Un bouton « Imprimer / PDF » (comme les autres pages imprimables de la carte : rapport hebdomadaire, main
courante) permet de l'enregistrer en PDF ou de l'imprimer directement. L'administrateur peut désactiver cette
fonction (réglage « fiche-papier », comme les autres fonctions optionnelles de la carte) s'il ne souhaite pas la
proposer.

## Audit réalisé (décembre 2026)

Vérifié dans `carte-live/public/` (toutes les pages HTML, CSS et JavaScript chargés par le navigateur) : aucun
appel vers un CDN de polices ou de bibliothèques JavaScript au moment de l'usage normal. Les seuls appels vers
un domaine externe trouvés sont ceux listés dans le tableau ci-dessus, tous optionnels ou déclenchés par un
choix explicite de l'utilisateur, et tous dégradent proprement en cas d'échec.

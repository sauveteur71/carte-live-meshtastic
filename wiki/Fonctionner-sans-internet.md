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

## Sauvegarde de survie du projet lui-même (coupure totale, GitHub injoignable)

Tout ce qui précède suppose que la carte tourne déjà et qu'internet manque seulement **autour** d'elle. Mais si
GitHub lui-même disparaissait (coupure durable, service fermé…), il faudrait pouvoir réinstaller la carte à
partir de rien, sans dépendre d'aucun service en ligne. C'est le rôle du script
`exporter-sauvegarde-complete.sh`, à la racine du dépôt.

### Ce qu'il fait

En une seule commande, il réunit dans une archive `.tar.gz` :
- le **code source** du projet, à son état courant (`git archive`, hors ligne, aucun accès à GitHub nécessaire) ;
- le **relief et le fond de carte hors ligne déjà téléchargés** (voir plus haut), lus dans le dossier de données
  (`--donnees DOSSIER`) ou directement dans le conteneur Docker en service (`docker cp`, sans arrêter la carte) ;
- un fichier `LISEZ-MOI.txt` avec la procédure de réinstallation complète, pas à pas, sans internet ;
- en option (`--avec-image-docker`), l'**image Docker** déjà construite, pour l'architecture de la machine qui
  lance le script (amd64 ou arm64, une seule des deux) : sans elle, reconstruire l'image après une coupure
  totale demande de télécharger à nouveau les dépendances npm et Go, donc un accès internet. L'inclure permet
  une remise en route réellement 100 % hors ligne, au prix d'une archive plus lourde (plusieurs centaines de Mo).

```sh
# Depuis le dossier du dépôt cloné, carte en service sur cette machine (ou une autre, via --conteneur) :
./exporter-sauvegarde-complete.sh --avec-image-docker --sortie /mnt/cle-usb/

# --help pour la liste complète des options (--donnees, --conteneur, --ref, --sans-relief…)
```

Il ne reprend **jamais** la base, les comptes ni les réglages (equipes.json, reglages.json, secrets…) : c'est le
rôle de la « Sauvegarde complète » déjà intégrée à la carte (*Gestion › Sauvegarde*, administrateur), qui
suppose elle qu'internet reste disponible ensuite pour retélécharger le relief et reconstruire l'image. Les deux
sauvegardes se complètent : gardez les deux archives côte à côte sur la même clé USB ou le même disque externe,
**loin du serveur** (pas uniquement sur la machine qui héberge la carte), et remplacez l'archive de survie à
chaque mise à jour notable du projet ou du relief téléchargé.

### Réinstallation sans internet

Procédure complète dans le `LISEZ-MOI.txt` de l'archive (et dans le code source qu'elle contient, dossier
`wiki/`) : décompresser le code, charger l'image Docker si elle a été incluse (`docker load`), démarrer une
première fois pour créer le volume de données, y copier `relief-et-fonds/` (`docker cp`), puis ouvrir la carte
— l'assistant d'installation crée le compte administrateur, et la « Sauvegarde complète » gardée à part peut lui
être proposée pour retrouver comptes et réglages.

### Limite assumée : reconstruire l'image sans jamais avoir accès à internet

Sans `--avec-image-docker`, reconstruire l'image après une coupure totale (`docker compose build`) demande de
télécharger les dépendances (registre npm, modules Go) : ce n'est donc pas une remise en route 100 % hors ligne.
C'est un choix délibéré plutôt qu'un oubli : vendre une copie complète de `node_modules` et du cache des modules
Go dans chaque archive de survie l'alourdirait énormément pour un gain réel limité (l'option
`--avec-image-docker` couvre déjà ce cas, pour qui la juge nécessaire, sans l'imposer à tout le monde). De même,
Docker lui-même doit déjà être installé sur la machine de secours : son propre installeur a besoin d'internet.

### Piste non retenue pour l'instant : diffuser cette connaissance par le mesh lui-même

En tout dernier recours — si même internet *et* GitHub *et* la clé USB de secours manquaient, mais que le réseau
radio tenait encore —, l'idée d'un petit serveur web minimal embarqué sur un nœud (companion MeshCore ou module
Meshtastic avec de quoi tourner un peu de code), qui diffuserait au moins ce mode d'emploi texte sur demande, a
été envisagée. Elle n'est pas implémentée dans cette version :
- un nœud LoRa typique (micro-contrôleur ESP32 ou nRF52, quelques centaines de ko de flash libres) n'a ni la
  mémoire ni le débit (LoRa : de l'ordre du kbit/s, duty cycle 10 % sur la sous-bande 869,4–869,65 MHz) pour
  servir une archive de plusieurs dizaines de Mo — seul un texte très court serait envisageable, et encore en le
  fragmentant sur de nombreux paquets ;
- le nœud qui porterait ce service deviendrait lui-même un point de défaillance à entretenir (firmware à jour,
  alimentation, accès physique) alors que le but est justement de ne dépendre d'aucun équipement fragile de
  plus ;
- une simple ligne dans la fiche papier de secours (voir plus haut) — « en cas de coupure totale, cherchez
  l'archive de survie sur la clé USB de [nom/lieu convenu] » — couvre le même besoin de façon bien plus fiable,
  sans aucun code supplémentaire à maintenir ni à faire fonctionner correctement en situation de crise.

Mieux vaut documenter clairement cette limite que de livrer un mécanisme fragile qui échouerait justement le
jour où il servirait.

## Audit réalisé (décembre 2026)

Vérifié dans `carte-live/public/` (toutes les pages HTML, CSS et JavaScript chargés par le navigateur) : aucun
appel vers un CDN de polices ou de bibliothèques JavaScript au moment de l'usage normal. Les seuls appels vers
un domaine externe trouvés sont ceux listés dans le tableau ci-dessus, tous optionnels ou déclenchés par un
choix explicite de l'utilisateur, et tous dégradent proprement en cas d'échec.

# Couverture et sites

Onglet **Couverture** et menu **Couverture radio**. Les calculs utilisent le modèle de terrain **IGN RGE ALTI**, calibré sur les liaisons réellement mesurées.

![Couverture actuelle du réseau, calculée sur le relief](https://raw.githubusercontent.com/sauveteur71/carte-live-meshtastic/main/docs/captures/fr-couverture.jpg)

- **Couverture actuelle du réseau** : zone desservie par les relais détectés, part du département, ce que chaque relais est seul à couvrir.
- **Couverture d'un point** : clic sur la carte ou sur un nœud ; hauteur d'antenne réglable. Les points proches d'un autre département utilisent automatiquement son relief.
- **Couvrir un ou plusieurs points** : sites capables de desservir un lieu, ou 2 à 5 lieux avec un seul relais.
- **Relier deux lieux** : relais nécessaires et où les poser.
- **Plan pour couvrir le département** : objectif, nombre de sites, accès exigé (voiture, 4×4, à pied) ; bouton **voir la couverture** sur chaque site proposé.
- **Plan à budget** : « j'ai N relais à poser », surface et habitants gagnés.
- **Simulation « et si… »** : retirer ou ajouter des relais, villes qui ne seraient plus couvertes.
- **Profil entre deux points** : hauteur de chaque antenne **au-dessus du sol** (mât dessiné sur le profil, altitude du sol et de l'antenne affichées), **sites routiers** (webcams du Département et de la DIR), **déplacer des relais**.
- **Profil en 3D** : bouton **🏔️ Voir ce profil en 3D** dans le profil : la liaison vue de côté sur le vrai relief, visée colorée (vert dégagée, orange Fresnel gênée, rouge coupée), 1re zone de Fresnel en volume, mâts et obstacle principal.
- **Fiche d'installation** de chaque relais (antenne, hauteur, gain, câble, puissance, alimentation) : utilisée par les calculs.
- **Couverture mesurée** : d'où les nœuds sont réellement reçus, relevés de terrain.
- **Bulles voisines** : les relais des cartes des départements voisins (*Outils › Partager*).

## Couverture mesurée : hexagones et ancienneté

Chaque **hexagone** (≈ 300 m de rayon) représente un endroit d'où un nœud a réellement été reçu : relevé de terrain, pas un calcul de relief. Trois couleurs, reprises de l'échelle SNR déjà utilisée ailleurs sur la carte :

- 🟩 **Bon** : réception directe, bon rapport signal/bruit.
- 🟧 **Faible** : réception directe, signal juste.
- 🟥 **Limite** : reçu seulement grâce à un relais, ou tout juste audible.

Les hexagones les plus récents sont affichés pleins ; plus un relevé est ancien, plus il s'efface progressivement (jusqu'à la limite de période choisie, 7/30/90 jours). Une couverture qui s'estompe sans nouveaux relevés signale une zone qu'il faudrait revérifier sur le terrain.

En vue MeshCore, les calculs utilisent le réglage radio français MeshCore (869,618 MHz, BW 62,5 kHz, SF8, CR8).

## Comparer des sites proposés : cocher, voir la couverture cumulée

Toutes les listes de sites proposés (plan pour couvrir le département ou une zone dessinée, plan à budget, sites routiers, déplacement de relais, relier deux lieux, couvrir un point) ont, dans chaque proposition, une case **Ajouter à ma sélection**.

1. Cochez un ou plusieurs sites (10 au plus). Une barre apparaît en bas de la fiche : « 3 sites cochés ».
2. **📡 Couverture de ma sélection** dessine la couverture cumulée de ces sites et donne la surface couverte, la part du département et, pour chaque site, ce qu'il est seul à couvrir (un site qui apporte peu fait doublon).
3. **↩ Revenir à la liste** ramène à l'analyse, telle qu'elle était, vos cases toujours cochées : décochez un site, cochez-en un autre, et comparez, sans relancer le calcul.

Le bouton **📡 Couverture de ce site** montre toujours la couverture d'un seul site.

## Avant d'installer un relais : autorisations

La carte choisit les emplacements d'après le **relief** : elle ne sait pas si l'on a le droit d'y poser quoi que ce soit. Un avertissement le rappelle dans chaque outil qui propose des sites.

- **Terrain privé** (champ, bois, toit, pylône) : accord écrit du propriétaire, et de l'exploitant s'il y en a un.
- **Terrain public** (mairie, château d'eau, bâtiment communal) : autorisation de la commune ou du gestionnaire.
- **Lieux à respecter** : cimetières, lieux de culte, monuments aux morts, jamais sans accord explicite. Un relais a déjà été retrouvé dans un cimetière.
- **Sites classés ou inscrits, abords des monuments historiques** (500 m) : avis de l'Architecte des Bâtiments de France.
- **Littoral** (loi Littoral) et **espaces naturels protégés** (Natura 2000, parcs, réserves) : règles strictes ; se renseigner en mairie ou auprès de la DDT(M).

Un relais posé sans autorisation peut être retiré, et c'est l'image de tout le réseau qui en pâtit.

## Vue 3D du réseau
*Couverture radio › 🏔️ Vue 3D du réseau* (ou rubrique Couverture › Outils sur la carte) ouvre dans un nouvel onglet les relais Meshtastic, les passerelles MQTT et les répéteurs MeshCore posés sur le relief, avec les liaisons des dernières 24 h colorées selon le SNR (pointillés pour MeshCore).

- **Fond** : sombre, photos aériennes IGN ou topographique.
- **Relief ×** : exagère le relief (×1 à ×4) pour mieux voir vallées et crêtes.
- **Nœuds mobiles** : affiche aussi les nœuds qui ne sont ni relais ni passerelles.
- **↻ Tourner** : rotation lente autour du centre (un clic sur la carte l'arrête) ; **Vue de dessus** : retour à plat.
- Clic sur un point : altitude et dernier paquet entendu.

Le relief vient des données déjà préparées par la carte (aucun service extérieur). Tant qu'il n'est pas prêt, la vue s'affiche à plat avec un avis.

## Zone dessinée à la main
Dans *Couverture › Plan*, **🖊 Dessiner une zone** sert à étudier un secteur plutôt que tout le département : secteur d'intervention, vallée, massif, itinéraire de course…
1. Cliquez sur la carte pour poser les coins de la zone (3 au moins). « ↶ Point » retire le dernier. Un point qui ferait croiser le contour est refusé.
2. **➕ Autre zone** ferme la zone et en commence une autre (10 au plus) : toutes sont étudiées ensemble.
3. Donnez un nom si vous voulez, puis **Terminer et étudier**. Un double-clic ou un clic sur le premier point fait la même chose.

La carte donne, pour la seule zone :
- la part couverte aujourd'hui par le réseau ;
- les points hauts à équiper, dans l'ordre, avec le gain de surface de chacun ;
- pour chacun, **d'autres emplacements possibles** (1a, 1b, 1c) d'apport proche, si le site proposé n'est pas utilisable ;
- la couverture finale (bleu : déjà couvert, turquoise : apporté, rouge : non couvert).

**Antenne (m au-dessus du sol)** : hauteur des antennes des sites proposés pour la zone dessinée (6 m par défaut, de 1 à 60 m) ; elle est rappelée dans le résultat. Le plan du département utilise la hauteur fixée par le classement des points hauts (6 m), indiquée dans son résultat.

Les critères sont ceux du plan du département : objectif, nombre de sites, accès (modifiable dans le résultat : voiture, 4×4, à pied, tous), réseau actuel, sites réalistes. Les points hauts candidats sont ceux de la zone et des 10 km autour. La zone doit rester dans le relief chargé (le département et ses abords). Les zones sont gardées dans ce navigateur (*Zones enregistrées…*), et le GPX des sites se télécharge.

## Étude de couverture par commune
Dans *Couverture › Plan*, **🏘️ Étude de couverture par commune** sert à préparer le volet radio d'un plan communal de sauvegarde (PCS) : plutôt que de dessiner la zone à la main, on cherche directement la commune (nom ou code INSEE), et c'est son contour administratif officiel qui est étudié.

1. Tapez le nom de la commune ou son code INSEE (ex. « Saint-Vincent » ou « 43230 ») dans le champ de recherche ; choisissez-la dans la liste.
2. Le contour de la commune (API Découpage administratif de l'État, `geo.api.gouv.fr`) se trace sur la carte, et la même étude que pour une zone dessinée à la main se lance dessus (mêmes critères : objectif, accès, réseau actuel, sites réalistes — réglables juste au-dessus).
3. Chaque site proposé reçoit un rôle indicatif, selon sa position par rapport au centre de la commune et son altitude : **🏘️ Hub bourg** (proche du centre), **🏔️ Relais plateau** (nettement plus haut), **🌳 Relais vallée** (le reste). À vérifier sur le terrain : c'est une indication, pas un classement figé.
4. Comme pour une zone dessinée, le résultat donne la part déjà couverte, les sites à ajouter avec leur gain de surface, d'éventuels autres emplacements proches, et le GPX à télécharger. Le bouton **📄 Exporter en dossier (PDF)** télécharge un dossier prêt à imprimer pour le PCS : commune et contexte, taux de couverture avec carte, sites proposés (rôle, altitude, coordonnées), un **budget prévisionnel** chiffré pour les relais (prix indicatifs TTC en ligne, hors installation), la mention obligatoire que l'étude est automatique (à valider sur le terrain) et le rappel que ce réseau radio ne remplace pas les numéros d'urgence (112, 18, 15, 17). Le budget ne couvre que les relais retenus par l'étude — le matériel de dotation (terminaux, cartes de poche) reste dans le dossier de présentation générale. Le dossier est généré à la volée à partir du dernier calcul : relancez l'étude si besoin d'un dossier à jour.

Un **espace Secours de type PCS** (voir [Espaces-Secours](Espaces-Secours)) peut enregistrer le code INSEE de sa commune dans ses réglages et ouvrir directement cette étude d'un clic, dans un nouvel onglet : l'espace reste cloisonné, ce n'est qu'un lien pratique vers cet outil de la carte générale.

Limite connue de cette première version : seul le contour extérieur de la commune est étudié (pas les trous ni, au-delà de 10, les plus petites parties isolées d'une commune à plusieurs morceaux). Comme pour toute étude de couverture de la carte, c'est une estimation à partir du relief IGN : à valider par un test de terrain avant toute installation.

## Toute la France : relief des autres départements
Par défaut, les calculs de couverture portent sur le département de la carte, dont le relief est téléchargé à l'installation. Pour calculer ailleurs :

- **Comptes connectés** : *Couverture › Département étudié* ; le relief du département choisi est téléchargé au premier calcul (quelques minutes), puis gardé sur le serveur.
- **Carte publique** : l'administrateur choisit dans *Gestion › Réglages › Carte publique et relief* entre « département de la carte seulement » (léger, par défaut) et « tous les départements de France ».

### Télécharger et installer toute la France
*Outils › 🗺️ Toute la France › ⬇ Télécharger et installer toute la France* (aussi dans *Gestion › Réglages › Carte publique et relief*) met sur le serveur le relief de tous les départements, pour que chaque calcul soit immédiat. **Rien à télécharger à la main** :

1. la carte télécharge d'abord le **paquet « relief France »** publié sur GitHub (version `relief-france`, ≈ 110 Mo) et l'installe : quelques minutes ;
2. elle complète ensuite, département par département, ce qui manquerait (IGN, OpenStreetMap) ;
3. l'avancement s'affiche (département en cours, durée restante) ; la préparation continue page fermée, reprend toute seule après un redémarrage, et s'arrête d'un clic. Les départements déjà prêts sont sautés.

Une fois tout installé, la carte publique passe **d'elle-même** en « tous les départements » : n'importe quel visiteur peut alors calculer la couverture partout en France.

Comptez ≈ 250 Mo sur le disque. Sans le paquet (réseau qui bloque GitHub…), la préparation complète prend plusieurs heures.

Autre adresse du paquet (miroir, réseau local) : `RELIEF_FRANCE_URL=https://…/relief-france.tar.gz` dans le `.env`.

Installation sans Internet : copiez `relief-france.tar.gz` dans le volume de données, puis
```bash
docker compose exec carte-live tar -xzf /data/relief-france.tar.gz -C /data --skip-old-files
```

### Mettre à jour le paquet (mainteneur)
Une fois par an environ (nouvelles routes, sommets, pylônes dans OpenStreetMap) :
1. sur une carte qui a tout préparé : **📦 Fabriquer le paquet « relief France »** (même écran) ;
2. sur GitHub, *Releases › relief-france › Edit* : supprimer l'ancien `relief-france.tar.gz`, joindre le nouveau dans le cadre **« Attach binaries »** (la zone de texte refuse plus de 25 Mo), laisser la case *pre-release* cochée.

Sources : relief IGN RGE ALTI (Licence Ouverte Etalab 2.0) ; points hauts, voies d'accès et sites © contributeurs OpenStreetMap (ODbL).

## Relief approximatif pendant les chargements
Le premier calcul dans une zone télécharge son relief précis (250 m) : quelques minutes. Pour ne pas laisser l'écran vide, la carte peut garder un **relief grossier du monde entier** (NOAA ETOPO1, domaine public, une altitude tous les 5′ ≈ 9 km, 19 Mo sur le disque, téléchargé une seule fois en arrière-plan) :

- pendant le téléchargement, la **couverture d'un point, d'un site, de plusieurs sites, du réseau**, la simulation « et si… » et « relier deux lieux » s'affichent déjà, avec la mention **« ⏳ Relief approximatif (≈ 9 km) : le relief précis se charge »** ;
- dès que le relief précis est là, il remplace le grossier et le résultat est **recalculé tout seul** (environ toutes les 30 s) ; un résultat approximatif n'est jamais gardé en mémoire comme s'il était précis ;
- le classement des sites, les plans et « couvrir un point » attendent le relief précis (ils ont besoin des points hauts).

À 9 km, les vallées étroites et les crêtes fines disparaissent : la couverture approximative est optimiste dans les vallées encaissées et pessimiste derrière un sommet isolé. Elle sert à se faire une idée, pas à choisir un emplacement.

Réglage : *Outils › 🗺️ Toute la France › 💾 Relief téléchargé sur ce serveur › Relief approximatif du monde entier* (**désactivé par défaut** dans l’édition France : le paquet « relief France » et l’IGN suffisent le plus souvent). Dans le `.env` : `RELIEF_MONDE=oui|non` (valeur par défaut), `RELIEF_MONDE_MINUTES=3` (≈ 5,5 km, 52 Mo), `RELIEF_MONDE_ERDDAP=` (miroirs ERDDAP). Source : service ERDDAP de la NOAA (`coastwatch.pfeg.noaa.gov`, jeu `etopo180`), lu en 19 bandes de 10° ; une coupure reprend à la bande suivante, un échec est retenté toutes les heures.

## Place prise par le relief : purge
*Outils › 🗺️ Toute la France › 💾 Relief téléchargé sur ce serveur* (administrateurs) affiche l'espace occupé (zones téléchargées, zone de la carte, relief mondial) et, dans « Détail », chaque zone avec sa taille et sa date de dernière utilisation.

- **🗑 Supprimer** une zone, **🧹 Purger** les zones inutilisées depuis N jours, ou **🗑 Tout purger** : une confirmation est demandée. Une zone supprimée se retélécharge toute seule au prochain calcul.
- Jamais supprimés : la zone de la carte, une zone en cours de chargement ou de préparation, une zone utilisée il y a moins de 10 minutes, et le relief mondial (bouton à part).
- **Garder au plus (Go)** : au-delà, les zones les moins récemment utilisées sont supprimées d'elles-mêmes (vérifié toutes les heures et après chaque téléchargement). 0 = sans limite (par défaut).

Chaque purge est écrite dans le journal (qui, combien de zones, place libérée).

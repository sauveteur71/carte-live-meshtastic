# La carte

## S'y retrouver
- **5 rubriques** en haut du panneau : **Réseau** (vue d'ensemble, nœuds, trafic, statistiques, MeshCore), **Messages** (Meshtastic et MeshCore), **Couverture**, **Gérer** (programmation Meshtastic et MeshCore, équipes, clés, firmware) et **Réglages**. Les sous-rubriques s'affichent juste dessous.
- **Accueil « Que voulez-vous faire ? »** : de grandes tuiles (voir le réseau, lire et écrire, signaler, étudier la couverture, gérer mes nœuds, régler la carte). Le tableau de bord complet est replié dessous.
- **Niveau d'affichage** (accueil, ou Réglages) : **Simple** montre l'essentiel, **Opérateur** ajoute la couverture avancée, le trafic et les outils de terrain, **Expert** montre tout. Par défaut : simple pour un visiteur ou un membre, opérateur pour un gestionnaire, expert pour un administrateur. Les droits ne changent pas : seul l'affichage est allégé.
- **Réglages** : tout est rangé au même endroit (affichage, compte, modules et réseaux, carte, MQTT, comptes, sauvegardes, mise à jour, toute la France, passerelle, équipes).
- **Une seule recherche** : le champ au-dessus de la carte trouve un lieu, un nœud, des coordonnées… et aussi une **fonction** ou un réglage (« mqtt », « équipes », « mise à jour »). ⚙️🔎 ou Ctrl+K ouvre la recherche des fonctions ; l'étoile ☆ d'un résultat l'ajoute à **⭐ Mes raccourcis** sur l'accueil, et les fonctions récentes sont proposées en premier.
- **Bouton ＋** sur la carte : touchez ＋ puis un point de la carte pour signaler un événement, voir la couverture depuis ce point, le partager ou tracer un profil (sans clic droit, pratique sur téléphone).
- **« ? »** à droite des rubriques : l'aide de l'écran affiché s'ouvre dans la carte (pages de ce wiki). **Visite guidée** à la première visite, à revoir dans Réglages.
- **Confort et accessibilité** : confirmations et messages dans l'interface (plus de fenêtres du navigateur), option **Grand texte**, thème clair, navigation au clavier (Tab, Entrée, Échap), étiquettes pour lecteurs d'écran, boutons plus grands sur écran tactile.
- **Fenêtres plus confortables** : sur un écran large, les fenêtres de réglages s'ouvrent plus larges et les listes passent sur **deux colonnes** (tout se voit sans faire défiler). Le bouton **⤢**, à côté de la croix, les élargit encore ; le choix est gardé pour la prochaine visite et vaut pour toutes les fenêtres. Un **clic à côté de la fenêtre la ferme**, comme la croix ✕ ou la touche Échap — sauf si une saisie est commencée : la fenêtre reste alors ouverte et le dit, rien n'est perdu.

![Vue d’ensemble](https://raw.githubusercontent.com/sauveteur71/carte-live-meshtastic/main/docs/captures/fr-carte.jpg)

## Aide dans les champs

Un champ qui attend une valeur précise porte un petit **?** à son bord droit. En y entrant, une bulle s'affiche juste à côté : ce qui est attendu, un **exemple**, puis, au fil de la frappe, si la forme est bonne (« doit commencer par mqtt:// », « un point, pas une virgule », « encore 3 caractères »). En sortant du champ, il reste bordé d'orange tant que la forme n'est pas reconnue.

La bulle prévient, elle n'empêche rien : c'est toujours le serveur qui accepte ou refuse à l'enregistrement, et son message dit alors ce qui est attendu. La même aide apparaît partout où la même notion est demandée (adresse du broker MQTT, clé de canal, indicatif, numéro de nœud, QTH locator, latitude et longitude…), sur la carte, dans les espaces Secours et dans la section ADRASEC.

## Nœuds et réseaux
- Sélecteur **Meshtastic / MeshCore / Les deux** en haut du panneau. En changeant de réseau, les traces de l'autre réseau sont effacées.
- **Légende et filtres** : relais, clients, clients muets, traceurs, inconnus, inactifs, passerelles MQTT en ligne, nœuds en alerte.
- Secteur affiché (menu en haut) : le département, le département et ses voisins, une **région de France** ou toute la France. Le choix est gardé d’une visite à l’autre. On ne voit que ce que la carte reçoit : la portée de votre broker MQTT et, pour MeshCore, le réglage « Paquets conservés » (département, voisins ou national).
- Clic sur un nœud : **fiche détaillée** (informations, télémétrie, voisins, « entendu par », trames, configuration déduite, test de portée) et onglet **Statistiques** : activité heure par heure sur 1 à 30 jours, types de paquets, SNR reçu en direct, nombre de sauts pour arriver, récepteurs qui l’entendent le plus.
- **Journal de bord** (onglet de la fiche détaillée) : plusieurs entrées datées et attribuées, comme un petit fil de notes — date de déploiement, changement de réglage, panne, prochaine étape. Lecture ouverte à tous ; pour écrire, il faut au moins les droits de gestion sur ce nœud (*Réglages › Comptes*). Une entrée déjà écrite ne se modifie jamais : seule sa suppression est possible, par son auteur ou un administrateur.

## Liaisons
- **Mesurées** : SNR reçu par les passerelles, voisinage (NeighborInfo), traceroutes. Couleur selon le SNR, période réglable (*Liens 24 h*).
- **Liaisons à sens unique** et **relais sourds** (*Réseau › Liaisons*) : un relais qui émet bien mais entend mal, avec l'écart estimé en dB.
- **Chemins mesurés** : traceroutes automatiques, avec le SNR de chaque saut.
- **Liaison invraisemblable** : trait en pointillés fins d'une couleur à part (jamais utilisée pour le SNR), avec une info-bulle qui l'explique. Signalée quand la distance réelle entre les deux nœuds dépasse largement la portée plausible du preset radio du réseau (marge généreuse : un vrai DX longue distance en vue directe reste possible et n'est jamais signalé). La cause la plus probable est un pont MQTT communautaire qui réémet localement en LoRa un paquet reçu par MQTT depuis un réseau lointain (parfois à des centaines de km), plutôt qu'une vraie réception radio directe. La liaison reste affichée et cliquable : elle n'est jamais masquée, seulement signalée. Réglage de la borne (et sa marge au-delà du preset) dans *Réglages › Seuils et alertes › Liaison directe jugée suspecte au-delà de*.

## Trafic en direct
Chaque paquet est animé : une comète parcourt le trajet saut par saut, les liaisons empruntées s'allument et les axes les plus utilisés depuis 10 min sont soulignés. Quand les relais intermédiaires ne sont pas connus, le trajet le plus probable est tracé en pointillé.

## Parcours d'un message
Dans *Messages*, un clic sur l'origine d'un message (📡 / 🌐) affiche son **parcours** :
- les autres liaisons et axes sont **masqués** pour ne voir que le trajet ;
- trait épais bordé de noir, **flèche** de sens sur chaque saut, **SNR** du dernier saut vers chaque récepteur ;
- la fiche liste chaque réception (passerelle, sauts, SNR, dernier relais) ;
- **✕ Effacer le parcours** remet les liaisons.

## Alertes, maintenance, historique
- **Alertes** : nœud muet, batterie faible, canal saturé, passerelle hors ligne.
- **Statistiques › Maintenance** : charge radio des relais, autonomie, firmwares, conseils de rôles.
- **Historique** sur plus d'un an, **rejeu** des 24 dernières heures, **rapport hebdomadaire** (*Outils*).
- **Courbe de croissance du réseau** (*Statistiques › Historique*) : nombre cumulé de nœuds Meshtastic distincts jamais vus depuis le début — une courbe qui ne redescend jamais (contrairement à « nœuds actifs », qui fluctue selon qui est allumé), utile pour montrer la croissance du réseau à la presse ou à un sponsor.
- **Santé de la carte** (*Réseau*) : processeur, mémoire, disque, base, MQTT, réactivité.
  - **Gels** : la carte mesure chaque minute son plus long moment sans répondre. Alerte « attention » si elle se
    fige plus de 1,5 s au moins 2 fois en 10 minutes, « critique » au-delà de 5 s d'un coup.
  - **Tâches les plus lentes (dernière heure)** : chaque traitement est chronométré (message MQTT, état diffusé
    toutes les 30 s, purge horaire, pages de l'API, minuteries). Le tableau donne la durée la plus longue, la
    moyenne et le nombre d'exécutions. Une tâche qui dépasse souvent 500 ms fige la carte pour tous les visiteurs.
  - **Gels récents** : heure, durée et tâche la plus longue de la minute (la suspecte). Une tâche « minuterie … »
    est nommée d'après le fichier du programme qui l'a créée : indiquez ce nom en signalant un problème.

## Pour le joindre et responsable d'un nœud
Fiche d'un nœud, onglet **Voisins**, rubrique **Pour le joindre** : par quelle station de la carte l'atteindre (module relié, modules en écoute, puis passerelles MQTT qui l'ont entendu) et dans quel état est la liaison : *direct, aller-retour prouvé*, *direct, sens retour non prouvé*, *N sauts* ou *hors de portée*. Entendre un nœud ne prouve pas qu'il nous entend : le retour est prouvé quand il nous liste dans son voisinage, qu'une traceroute revient ou qu'une liaison est mesurée dans l'autre sens. Une passerelle MQTT ne fait qu'écouter.

Fiche d'un nœud, onglet **Informations** : **👤 Responsable**, la personne qui répond du nœud (un compte de la carte ou un nom libre, avec un contact). Visible des membres connectés seulement, le contact des gestionnaires seulement ; modifiable par qui peut gérer le nœud. Un administrateur peut en même temps donner au compte le droit de régler ce nœud (il entre dans son secteur). Le responsable s'affiche aussi dans la liste des membres de chaque équipe.

**📻 Revendiquer un nœud sans responsable** : tout membre connecté peut se déclarer responsable d'un nœud qui n'en a pas encore, par preuve radio. La carte affiche un code à usage unique (valable 20 min) ; il suffit d'envoyer ce code en message texte **depuis le nœud lui-même**. La carte ne vérifie jamais le contenu d'un message seul : c'est l'expéditeur radio réel du paquet qui doit correspondre au nœud revendiqué, pour qu'un tiers ne puisse pas s'approprier un nœud en rejouant ou en imitant un message. Une fois confirmé, un badge **📻 preuve radio** reste affiché à côté du nom du responsable.

## Mode terrain et application
*Outils › Mode terrain* : relevés GPS avec mesure radio et photo, même sans réseau. La carte s'installe comme une application (« Ajouter à l'écran d'accueil », HTTPS requis).

## Page publique

![La carte publique](https://raw.githubusercontent.com/sauveteur71/carte-live-meshtastic/main/docs/captures/fr-publique.jpg)

Une page publique (sans messages ni position exacte des particuliers) peut être partagée : *Outils › Partager*. Elle sert à consulter le réseau, sans rien pouvoir modifier.
- Chaque visiteur choisit le **secteur** affiché : département de la carte, avec ses voisins, une région, n'importe quel département ou la France entière. Nœuds, liaisons, chiffres et animations suivent. Par défaut, les calculs de couverture (couverture, où poser des relais, couverture d'un point) restent sur le département de la carte : ailleurs, la carte publique est une carte légère du réseau. L'administrateur peut les ouvrir à **tous les départements** (*Gestion › Réglages › Carte publique et relief*) : le relief d'un département est alors chargé au premier calcul, ou à l'avance avec **Outils › 🗺️ Toute la France › ⬇ Télécharger et installer** (arrêt possible à tout moment, ≈ 250 Mo sur le disque). La préparation installe d'abord le paquet « relief France » publié sur GitHub (version `relief-france`, ≈ 110 Mo), puis complète département par département. **📦 Fabriquer le paquet** produit ce fichier depuis une carte qui a tout préparé. Sources : relief IGN RGE ALTI (Licence Ouverte Etalab), points hauts, accès et sites © contributeurs OpenStreetMap (ODbL).
- Le titre suit le réseau et le secteur choisis.
- **🧭 Essayer la carte complète (démo)** ouvre, pour tout le monde et sans compte, la carte complète en **démonstration**, sur la même vue : tous les onglets et écrans (Messages, Gérer, MeshCore, Réglages…), avec les vrais messages des **canaux publics** seulement (clé par défaut, canal Public et canaux « # » de MeshCore ; jamais les canaux privés ni les messages directs). Les mots de passe, clés de canaux, adresses, contacts et comptes ne sont jamais envoyés ; les comptes, le journal, les sauvegardes et la mise à jour restent privés. Rien ne s'enregistre ni ne s'envoie par radio : chaque tentative affiche « Démonstration : rien n'est enregistré ni envoyé ». Pas de connexion ni d'inscription depuis la démo. Lien direct : `/?consultation`.
- Le lien vers la carte complète (administration) n'apparaît qu'aux administrateurs connectés.
- **Visiteurs étrangers : bandeau « Switch to the world map »** (désactivé par défaut). *Réglages › Réglages avancés › Affichage › « Proposer la carte monde aux visiteurs étrangers »* → **oui** : un visiteur dont le navigateur n'est pas en français (et qui n'a pas choisi le français dans la carte) voit, sur la carte et la page publique, un petit bandeau en anglais avec le bouton **Open the world map**. Il se place tout seul là où il ne cache ni la barre du haut, ni la recherche, ni les boutons (en bas au centre sur ordinateur, sous la recherche sur téléphone) et s'efface quand il n'y a plus de place. La croix ✕ le ferme pour de bon dans ce navigateur. L'adresse ouverte se règle dans « Adresse de la carte monde » (vide = page de l'édition monde sur GitHub).

## Mur des donateurs
Un **bandeau discret** en haut de la carte et de la page publique (💜) remercie ceux qui soutiennent le projet : nom (tel que saisi par l'administrateur pour HelloAsso, abrégé pour GitHub Sponsors), pays et, seulement si l'administrateur le choisit, le montant. Chaque visiteur peut le fermer d'un clic sur ✕ (il ne revient plus dans ce navigateur). Tout est **désactivé par défaut** : rien ne s'affiche tant qu'aucune source n'est activée.

Réglages : *Outils › 📤 Carte publique et exports › Mur des donateurs* (administrateur). Deux sources indépendantes :
- **HelloAsso** (dons à l'association Radio-club du Velay) : HelloAsso ne dit pas si un donateur accepte d'être montré publiquement, donc **aucun don n'apparaît automatiquement**. L'administrateur ajoute chaque don à la main (nom ou pseudonyme, pays, montant), avec la case **« Le donateur a accepté d'être affiché sur la carte »** obligatoire ; une entrée se retire d'un clic. Les identifiants d'API (créés sur admin.helloasso.com, rubrique API) servent seulement à vérifier que l'accès au formulaire fonctionne.
- **GitHub Sponsors** : la carte lit les parrainages du compte GitHub indiqué avec un jeton à lecture seule (`read:user`) et n'affiche que les sponsors que GitHub marque **publics** ; les sponsors privés ne sont jamais montrés. Les sources sont relues toutes les heures (`DONATEURS_INTERVALLE_HEURES`, 1 à 24).

Clé HelloAsso et jeton GitHub ne sont jamais renvoyés au navigateur ni écrits dans le journal : un secret déjà saisi apparaît comme « •••••• (inchangé) », et un champ laissé vide garde la valeur précédente. Les mêmes réglages existent dans le `.env` (`HELLOASSO_*`, `GITHUB_SPONSORS_*`) ; ceux faits depuis la carte sont enregistrés dans `/data/donateurs.json` et priment. Aucune adresse e-mail ni adresse postale n'est jamais lue.

## Flux RSS/Atom
Une mairie, un PC de crise ou un radioclub peut suivre l'activité du réseau **sans compte**, dans son lecteur de flux habituel (Thunderbird, Feedly…), à l'adresse `/flux.atom`. **Rien n'est publié par défaut** : l'administrateur active le flux et choisit ce qu'il contient, dans *Outils › 📤 Carte publique et exports › Flux RSS/Atom*.

Trois sources, chacune activable séparément :
- **Nouveaux nœuds vus** : nom, rôle et position arrondie comme sur la carte publique (jamais la position exacte d'un client).
- **Alertes publiques** : les mêmes que la carte publique (vigilance météo, feux de forêt…) — jamais une alerte de secteur, d'équipe ou de mode urgence, qui porterait le nom et la position d'un intervenant.
- **Messages d'un ou plusieurs canaux**, choisis parmi les canaux Meshtastic déjà à la **clé par défaut** (« publics », les mêmes que la démonstration) — jamais un canal secondaire chiffré avec sa propre clé, et jamais un message direct. Le choix est revérifié à chaque lecture du flux : un canal qui ne serait plus public disparaît de lui-même.

Au plus 100 entrées (réglable), recalculées au plus une fois par minute et partagées entre tous les lecteurs de flux. Tant que le flux n'est pas activé, `/flux.atom` répond 404.

## Favoris et « Mes nœuds »
Dans la fiche d'un nœud, Meshtastic ou MeshCore (compte connecté) :
- **☆ Favori** : le nœud passe en tête des listes, avec une ⭐ ;
- **🛠 J'administre** : le nœud entre dans le groupe **Mes nœuds**.

Les nœuds que vous pouvez programmer y figurent d'office :
- pour un administrateur, les nœuds Meshtastic qui acceptent le module de la carte et les répéteurs MeshCore dont le mot de passe est mémorisé ;
- pour un gestionnaire, les nœuds de son secteur.

Un clic sur « 🛠 Mes nœuds ✓ » en retire un, et il ne revient plus d'office.

Le panneau **Réseau** a une section **Mes nœuds** : administrés d'abord (les muets en premier), puis favoris, avec l'état, la batterie et le dernier contact. Les listes *Nœuds* (Meshtastic et MeshCore) ont un choix **Tous / ⭐ Favoris / 🛠 Mes nœuds**. Les choix sont propres à chaque compte et suivent d'un appareil à l'autre.

**Alerte « nœud muet »** : dans la tuile *Mes nœuds*, cochez « 🔔 Me prévenir quand un de mes nœuds se tait depuis… » et choisissez le délai (1 à 24 h). La carte ouverte (PC ou téléphone) affiche alors une notification et un encadré, une seule fois par silence. Si le nœud revient puis se tait de nouveau, vous êtes prévenu de nouveau.

## GPS figé
La carte signale dans les alertes un nœud qui continue d'envoyer sa position alors que la mesure GPS qu'il annonce date de plus de 30 min : GPS sans signal, antenne débranchée ou module en panne. Un relais à position fixe, qui n'a jamais bougé, n'est pas concerné.

## Radar de pluie
*Couches ▾ › Radar de pluie* : la dernière image radar (RainViewer, gratuit), mise à jour toutes les 10 minutes, par-dessus la carte. Utile pour suivre un orage qui approche des relais ou des équipes.

## Carroyage DFCI
Le carroyage DFCI des pompiers (forêts, secours) est intégré à la carte :
- **Couches ▾ › Carroyage DFCI** : la grille s'affiche selon le zoom (carrés de 100 km, de 20 km, carreaux de 2 km, puis les 5 zones de 1 km au plus près), avec le code de chaque carré.
- **Coordonnées** : partout où la carte donne des coordonnées (clic droit, fiche d'un nœud, recherche), le **code DFCI** du point s'affiche avec un bouton *Copier* (ex. `HF20B2.1`), à côté des coordonnées GPS (degrés décimaux), DMS (degrés/minutes/secondes), UTM et **MGRS** (référence militaire complète, carré de 100 km et 10 chiffres, précision 1 m, utilisable par ATAK et les moyens militaires).
- **Recherche** : tapez un code (`HF20B2`, `HF20B2.1` ou seulement `HF20`) dans la barre de recherche : la carte se centre dessus et trace le carré.
- **Signalements** : le message envoyé en LoRa et la main courante donnent aussi le code DFCI.

Le code se lit : 2 lettres (carré de 100 km), 2 chiffres pairs (carré de 20 km), une lettre et un chiffre (carreau de 2 km), puis `.1` à `.5` (zone : 1 nord-ouest, 2 nord-est, 3 sud-est, 4 sud-ouest, 5 centre). Le calcul suit la grille officielle (Lambert II étendu) et a été vérifié sur le carroyage publié sur data.gouv.fr.

## Clic droit sur un nœud
Un clic droit (ou un appui long sur téléphone) sur un nœud, dans une liste ou sur la carte, ouvre un menu :
- ouvrir la fiche, centrer la carte ;
- ☆ ajouter aux favoris, 🛠 ajouter à « Mes nœuds » (ou les retirer) ;
- ✉️ message direct, 📶 écouter en direct (Meshtastic), 📡 couverture depuis ce nœud ;
- 📍 partager sa position dans un message ;
- 📍 **demander sa position** (gestionnaire, Meshtastic) : le nœud renvoie sa position, la réponse s'affiche en bas de l'écran ;
- 📋 copier l'identifiant ;
- 🧭 chemin depuis le companion (MeshCore, membre) : voir [[MeshCore]] ;
- 🗑 **supprimer ce nœud** (administrateur) : pour un nœud qui n'existe plus. Il disparaît de la carte et de la base (positions, télémétrie, liaisons) ; un nœud MeshCore est aussi retiré des contacts du companion. S'il émet encore, il réapparaîtra à sa prochaine annonce.

Le clic droit ailleurs sur la carte garde son menu habituel, enrichi : il affiche d'abord les coordonnées du point cliqué (GPS, DMS, UTM, MGRS, DFCI, chacune avec un bouton *Copier*) et des liens *cartes.gouv.fr* / *Google Maps* / GPS du téléphone, puis une liste d'actions :
- 🎯 **Centrer / zoomer ici** ;
- 🔗 **Copier un lien vers ce point** (rouvre la carte centrée dessus, zoom compris) ;
- ⛰ **Altitude de ce point** (lecture directe dans le relief déjà en mémoire, aucun calcul de couverture) ;
- 📡 **Nœud le plus proche** (Meshtastic ou MeshCore) : centre la carte dessus et ouvre sa fiche ;
- 🏘 **Commune de ce point** (via l'API Géo de l'État) ;
- 🗺 **Exporter ce point (GPX)** ;
- puis les actions déjà connues : signaler, partager, couverture, couvrir ce point, relier, profil de relief (cliquez ensuite un nœud ou un point quelconque pour le point B).

Échap ou un clic ailleurs referme le menu ; un clic sur un bouton *Copier* (coordonnées, lien) laisse le menu ouvert et affiche « Copié ✓ ».

## Liste des nœuds
La liste Meshtastic, comme celle de MeshCore, peut être rangée **par type** (▦ Par type) : relais, clients, clients muets, traceurs, inconnus, chaque groupe se repliant d'un clic. L'état est gardé dans le navigateur.

## Sur téléphone et tablette

![Sur téléphone](https://raw.githubusercontent.com/sauveteur71/carte-live-meshtastic/main/docs/captures/fr-telephone.jpg)

- **Panneau en tiroir** (téléphone, tablette en hauteur) : poignée à tirer ou à toucher, trois hauteurs (onglets seuls, moitié, plein). En paysage, le panneau passe sur le côté.
- **Fiche d'un nœud en tiroir** : toucher la poignée pour l'agrandir, la glisser vers le bas pour la fermer.
- **◎ Ma position** (en haut à droite de la carte) : point bleu et précision, suivi tant que le bouton est allumé (la carte doit être en HTTPS).
- **Appui long sur la carte** : couverture depuis ce point, relier, profil, partager le point, copier les coordonnées.
- Barre d'outils sur une ligne qui défile au doigt, boutons et menus agrandis pour le doigt.
- Noms des nœuds affichés seulement en zoomant ; aux faibles zooms, les nœuds proches (hors relais et passerelles) sont **regroupés** en une pastille « 12 » qu'un toucher agrandit.
- **☀️ Thème clair** (Outils › Affichage) : interface claire à fort contraste pour le plein soleil.
- **📲 Installer l'application** (Outils, quand le navigateur le propose) : icône sur l'écran d'accueil, plein écran, dernière carte connue affichée sans réseau (nœuds, liaisons, MeshCore).
- **Économie** : animations coupées par défaut sur mobile et en mode économie de données ; flux en direct mis en pause après 2 min en arrière-plan, repris au retour ; lignes dessinées en canevas.

## Chercher un réglage

![Recherche d’un réglage (Ctrl+K)](https://raw.githubusercontent.com/sauveteur71/carte-live-meshtastic/main/docs/captures/fr-recherche.jpg)

Le bouton **⚙️🔎** en haut (ou **Ctrl+K**) ouvre une recherche dans les réglages et fonctions de la carte : tapez « MQTT », « mot de passe », « IATA », « équipes », « firmware »… puis Entrée. La carte ouvre le bon onglet ou la bonne fenêtre et met le réglage en évidence. Seuls les réglages permis par votre compte sont proposés.

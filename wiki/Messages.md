# Messages

## Envoyer
Onglet **Messages** (administrateur, module radio relié) :
- choisir un **canal**, ou **✉️ Message direct… (choisir un nœud)** : une recherche par nom, nom court ou `!identifiant`, nœuds récents en tête ;
- les **correspondants récents** sont proposés directement dans la liste ;
- un clic sur un message reçu prépare la réponse sur le bon canal (ou en direct à son auteur).
- un clic sur le **nom de l'auteur** (ou du destinataire) ouvre un petit menu : **📇 Fiche du nœud**, **✉️ Message direct**, **📍 Voir sur la carte**. Sur un canal MeshCore, où seul le nom est connu, la carte retrouve le nœud quand un seul porte ce nom ;
- **⚡ Message rapide** : textes tout prêts (RAS, Bien reçu, En route, Sur place…), ajoutés d'un clic ; « ✏️ Modifier la liste… » pour mettre les vôtres (gardés dans ce navigateur) ;
- **@mention** : tapez `@` puis le début d'un nom, choisissez dans la liste ou complétez avec Tab ;
- **brouillon** : un message commencé est gardé par canal, même après rechargement de la page ;
- dans les messages reçus, des **coordonnées** (« 45.0431, 3.8853 ») ou un **carreau DFCI** sont cliquables et centrent la carte dessus.

## Savoir si le message est passé
Sous chaque message envoyé depuis la carte :

| Affichage | Signification |
|---|---|
| ✓✓ Reçu par X | message direct : le destinataire a renvoyé un accusé |
| ✓ Relayé par un voisin | le module a entendu un voisin retransmettre le message : il est parti |
| ✗ aucun voisin n'a relayé | personne ne l'a repris après 3 émissions |
| ⚠ Aucun accusé reçu | rien n'est revenu |

Sous **chaque** message : **📡 Entendu par N récepteurs**, avec pour chacun la passerelle, en direct ou le nombre de sauts, le SNR et le dernier relais. Un clic ouvre le parcours sur la carte.

Sous un message de canal MeshCore relayé, le nombre de sauts est suivi de la **taille des hachages** du chemin (« 2 sauts · 2 o »).

**Limites** : un nœud sans passerelle MQTT qui reçoit votre message ne laisse aucune trace. Sur les canaux privés, seules les passerelles qui ont l'envoi vers MQTT activé sur ce canal le remontent. Un message de canal n'a pas d'accusé de lecture : pour vérifier qu'un correspondant précis vous entend, envoyez-lui un **message direct**.

## Non lus, sons et alertes
- **Compteur** sur l'onglet *Messages* (rouge s'il y a un message direct) et sur l'onglet *MeshCore*.
- **Barre des canaux** en haut des messages : une pastille par canal, marquée **MT** (Meshtastic) ou **MC** (MeshCore). Un canal qui a reçu des messages passe **en tête**, en couleur, avec le **nombre en attente** (en jaune) et l'heure du dernier message ; il clignote quelques secondes à l'arrivée. Les messages directs sont en rouge. Un clic sur une pastille ouvre ce canal, même s'il est de l'autre réseau.
- Dans la liste, chaque message porte le **nom de son canal en couleur** (la même couleur que sa pastille), et les messages arrivés depuis la dernière lecture sont **surlignés** avec l'étiquette « NOUVEAU » pendant 3 minutes.
- **🔔 Sons** : cochez les canaux à faire sonner, chacun avec sa propre note (bouton ▶ pour écouter).
- **Message direct reçu** par le module de la carte : trois notes, un encadré « Lire / OK » et une **notification** Windows ou téléphone quand l'onglet est en arrière-plan (à autoriser une fois).

Le son ne fonctionne qu'après un premier clic dans la page (règle des navigateurs). Ces réglages sont propres à chaque navigateur.

## Étiquette de région (MeshCore)
Chaque message MeshCore envoyé en inondation peut porter une **région** (par exemple `fr-ara`). Un répéteur ne le relaie que si cette région figure dans son arbre de régions (`region def …`). Un message **sans région** n'est relayé que par les répéteurs qui l'acceptent (`flood.max.unscoped`).

Dans le fil des messages, une étiquette l'indique :
- **🏷 fr-ara** : la région portée par le message ;
- **sans région** : inondation sans étiquette ;
- **🏷 région ?** : une région que la carte ne connaît pas. Ajoutez son nom à `MESHCORE_REGIONS` dans le `.env` (séparés par des virgules).

Pour vos propres messages, c'est d'abord la région d'envoi du companion (*MeshCore › Companion › Région*), puis celle réellement constatée quand un répéteur renvoie le message. La carte reconnaît d'office `eu`, `europe`, `fr`, les régions (`fr-ara`, `fr-bfc`…) et les départements (`fr-43`, `fr-38`…), ainsi que quelques pays voisins (`ch`, `it`…). Le détail d'un paquet (*Paquets*) l'affiche aussi.

## Position partagée
Un message qui contient `meshand: 45.04312,3.88512` (le format de l'appli MeshAnd), `geo:45.04312,3.88512` ou `📍 45.04312,3.88512` devient une **épingle 📍** sur la carte. Dans le fil des messages, le bouton « 📍 Voir sur la carte » centre la carte sur la position. L'épingle donne l'itinéraire, la couverture depuis ce point et un bouton pour la retirer. Les positions reçues depuis moins de 12 h sont épinglées d'office.

Pour en envoyer une :
- **📍 Joindre le centre de la carte**, sous la zone de saisie (Meshtastic et MeshCore) ;
- ou **clic droit sur la carte › 📍 Partager ce point dans un message**.

## Chercher dans les messages
Le champ **« Chercher un mot, un nom ou un indicatif… »** en haut de l'onglet *Messages* cherche dans les messages Meshtastic et MeshCore gardés par la carte :
- **dans le texte** : majuscules et accents ignorés (« reseau » trouve « Réseau »), début de mot suffisant (« chap » trouve « chapeau ») ; plusieurs mots = tous présents ;
- **par expéditeur ou destinataire** (messages directs) : nom long, nom court, identifiant `!xxxxxxxx` ou numéro ; MeshCore : nom porté par le message et début de clé publique. Un nœud renommé est retrouvé sous son **nom actuel**.

Les résultats vont du plus récent au plus ancien, avec le terme surligné et la raison de la correspondance (texte, expéditeur, destinataire) ; **Plus anciens…** charge la suite. Un clic ouvre le message à sa place dans son canal (ou son parcours s'il est plus ancien que l'historique affiché). Entrée lance la recherche tout de suite, Échap l'efface.

Mêmes droits que la lecture des messages : membres connectés ; en démonstration, canaux publics seulement, jamais les messages directs. L'index se construit au premier démarrage après la mise à jour (quelques secondes sur une grosse base) et suit la purge de rétention : un message supprimé disparaît aussi de la recherche.

## Choisir ce qu'on affiche
Un **seul menu *Canal*** en haut de l'onglet sert à lire et à écrire : le canal choisi est celui dont on voit les messages et celui où part le message tapé. **✉️ Mes messages directs** affiche le choix du destinataire. **Tous les canaux** et **Relayés par la passerelle** sont en lecture seule, comme un canal que le module de la carte n'a pas. Répondre à un message choisit son canal. Même fonctionnement dans MeshCore › Messages, avec les canaux du companion.

Le menu *Canal* liste aussi les canaux de l'autre réseau (groupe **MeshCore** dans les messages Meshtastic, groupe **Meshtastic** dans les messages MeshCore) : en choisir un y mène directement.

Le menu *Canal* ne montre que le nombre de **nouveaux** messages de chaque canal (« · 3 nouveaux »). **✉️ Mes messages directs** ne garde que les messages directs envoyés ou reçus par vos modules (module principal et modules en écoute reliés à la carte), pas ceux échangés entre d'autres nœuds.

## Retrouver un message
Le champ **Rechercher dans les messages** (onglet Messages) cherche dans le texte, le nom (long ou court), l'identifiant (`!xxxxxxxx`, numéro, début de clé MeshCore) de l'expéditeur — et du destinataire d'un message direct —, sur Meshtastic et MeshCore à la fois, accents et majuscules ignorés. Un clic sur un résultat ouvre le message dans son canal.

- Deux caractères au moins ; une **partie de nom** demande trois caractères (« gal » trouve « Mégal » ; avec deux lettres, seul le nom court exact est cherché). Le début d'un mot du texte se cherche aussi à partir de trois caractères (« chap » trouve « chapeau »).
- Japonais, chinois, coréen, thaï : trouvés au milieu d'une phrase, sans espace entre les mots.
- En démonstration, seuls les canaux publics sont cherchés, jamais les messages directs.
- Limite : 30 recherches par minute et par adresse (10 en démonstration). Si l'index ne peut pas être créé (disque plein, base en lecture seule), la carte démarre quand même : la recherche seule répond « indisponible », le journal dit pourquoi.

## 📣 Messages-balises (aide à la population en crise)
Pensées pour un bénévole non-radioamateur qui ne sait pas composer un message technique : une liste de messages
courts tout prêts, à envoyer en un clic sur un canal, sans ouvrir le clavier.

- **Onglet Messages, bloc « 📣 Messages-balises »** (tout compte connecté, pas seulement un administrateur) :
  choisissez le canal d'envoi dans le menu, puis cliquez sur une balise (« 🆘 Besoin d'évacuation », « 🚑 Besoin de
  secours (blessé) », « 💧 Point d'eau potable disponible », « 🚧 Route coupée ici », « 🏠 Abri / point de
  regroupement ici », « ✅ RAS, tout va bien ici », « 🔋 Besoin de matériel ou de recharge »…). Le message part
  aussitôt sur le canal choisi, avec son pictogramme pour qu'il se comprenne sans lire le texte (utile aussi pour
  un visiteur étranger, édition monde).
- Chaque bouton se bloque 15 secondes après un envoi (par compte) : évite qu'un clic répété par réflexe sature le
  canal radio (un envoi part toujours en LoRa, duty cycle réglementé en 868 MHz).
- **✏️ Gérer** (gestionnaire ou administrateur) : ajouter ses propres balises (texte, pictogramme, case « Alerte »),
  modifier ou retirer celles déjà ajoutées. Les balises intégrées (grisées dans la liste) ne peuvent pas être
  retirées, pour que la base reste toujours disponible.
- Une balise cochée **« Alerte »** part avec le marqueur 🆘 devant le texte (voir ci-dessous) : à réserver aux
  messages qui demandent vraiment une réaction (évacuation, secours, danger), pas à un message d'information.

## 📻 Appel CQ communautaire
Un appel radio groupé, pour vérifier qui écoute un canal et recueillir les réponses dans un journal de QSO.

- **Onglet Messages, bloc « 📻 Appel CQ »** (tout compte connecté) : choisissez le canal, cliquez **Lancer un
  appel**. La carte envoie « 📻 Appel CQ lancé par … — répondez sur ce canal » et ouvre une **fenêtre de réponse
  de 10 minutes**, avec un décompte.
- Pendant la fenêtre, chaque réponse texte reçue sur ce canal (nœud, heure, SNR s'il est connu) s'ajoute au
  **journal de QSO** en direct. Une fois la fenêtre close, le journal reste affiché jusqu'au prochain appel.
- **Un seul appel actif à la fois pour toute la carte** (pas un par canal) : tant qu'une fenêtre est ouverte, il
  faut attendre qu'elle se termine avant d'en relancer un — le canal radio a un duty cycle réglementé, mieux vaut
  ne jamais faire se chevaucher deux appels.
- Même garde-fou anti-réflexe que les messages-balises ci-dessus (15 s entre deux envois par compte).

## 🆘 Messages d'alerte remontés en priorité
Un message reconnu comme une alerte remonte en tête de la liste des messages et dans un bandeau toujours visible
en haut de l'onglet *Messages*, **quel que soit son canal d'origine** : une alerte reçue sur un canal que vous ne
regardez pas ne doit pas passer inaperçue.

Un message est reconnu comme une alerte si l'une de ces conditions est vraie (réglages dans *Réglages avancés*,
ou directement dans `alertes-messages.json`) :
1. **Marqueur explicite 🆘** en tout début de message (ajouté automatiquement par une balise « Alerte », ou à la
   main avec la case **« 🆘 Marquer comme alerte »** du formulaire d'envoi libre, administrateur) ;
2. **Canal dédié** : les canaux déjà réglés pour la diffusion des alertes officielles (vigilance météo,
   Vigipirate… voir la page *Alertes officielles*) comptent comme des canaux d'alerte pour tout message qui y
   circule, pas seulement ceux envoyés par la carte ;
3. **Mot-clé en tout premier mot** du message, accents et majuscules ignorés (par défaut : SOS, urgence, secours,
   danger, évacuation, évacuez — liste modifiable). Volontairement limité au premier mot : parler d'« urgence »
   au milieu d'une phrase ordinaire ne déclenche rien.

Ce n'est pas une détection scientifique, seulement un critère raisonnable et modifiable : un message mal classé
reste lisible normalement dans son canal.

## 🔋 Badge « autonomie restante » d'un nœud
Sur la fiche d'un nœud alimenté sur batterie (pas sur secteur), un badge donne un **ordre de grandeur** du nombre
de jours avant que la batterie ne s'épuise, à partir de la télémétrie déjà remontée par le nœud (niveau de
batterie) :
- **🔋☀️ autonomie stable** : le niveau de batterie est stable ou en hausse sur les derniers jours (le panneau
  solaire, s'il y en a un, suit ou dépasse la consommation) : pas de compte à rebours tant que l'ensoleillement
  récent se maintient ;
- **🔋 ≈ N j d'autonomie** : le niveau baisse en moyenne ; estimation = batterie actuelle ÷ perte quotidienne
  moyenne (régression linéaire simple sur les 7 derniers jours de télémétrie), plafonnée à un an ;
- **🔋 autonomie ?** : pas assez de relevés récents (moins de 4 mesures, ou moins de 12 h d'écart) pour se
  prononcer.

Le calcul ne modélise pas l'ensoleillement à venir : un nœud qui passe de plein soleil à plusieurs jours de
brouillard verra son badge se dégrader après coup, pas avant. C'est un repère pour un bénévole qui doit savoir si
un relais va tenir, pas une mesure d'ingénieur.

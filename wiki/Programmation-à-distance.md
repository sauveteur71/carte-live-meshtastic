# Programmation à distance (Meshtastic)

La carte lit et modifie la configuration des nœuds **par LoRa**, avec l'administration chiffrée (PKI) du firmware 2.5 et plus.

## Préparer les nœuds
Sur chaque nœud à administrer, ajoutez la **clé publique du module de la carte** dans *Sécurité › Clé d'administration*. La clé est affichée dans l'onglet *Programmer*. **🔑 Clés d'administration** montre, relais par relais, les modules autorisés et ce qu'il reste à faire sur place.

## Lire
- **Lecture ciblée** : cochez seulement ce que vous voulez vérifier (rôle et rediffusion, LoRa, canaux, position, nom, matériel, télémétrie, voisinage, sécurité, gestion du trafic). Chaque élément est une demande radio (10 à 60 s selon la distance).
- **Tout lire** : une quinzaine de demandes. Une lecture interrompue **reprend** là où elle s'était arrêtée.

## Modifier
- **Éditeur de réglages** : nom, rôle, rediffusion, LoRa, position, canaux, télémétrie, gestion du trafic (2.8), politique de signature (2.8.1). Envoi en une seule transaction, puis relecture pour contrôle.
- **Modèles** (*📋 Modèles*) : relais point haut, relais de comblement, base sur toit, mobile, client fixe, et vos propres modèles ; export et import YAML (`meshtastic --export-config`).
- **Favoris entre relais** (*⭐*, firmware 2.7.11 et plus) : un paquet relayé entre routeurs favoris ne consomme plus de saut.
- **Conseiller de rôle** (*Statistiques › Maintenance*) avec le bouton « Passer en… ».
- **Vérification de conformité** : comparer tous vos nœuds à une référence, aussi chaque nuit.
- Garde-fous pour le **canal principal** : refus si la fréquence dépend de son nom (vous perdriez le contact).

## Fiabilité des envois
- Chaque demande part **jusqu'à 3 fois**, avec un délai adapté à la distance (≈ 50 s à 1 saut, 65 s à 2 sauts). Le dernier essai part avec un saut de plus.
- Une réponse **tardive** à un essai précédent est acceptée.
- **Insister** : case « Insister en cas d'échec » dans les formulaires, ou bouton **🔁 Insister 2 h** sur une opération terminée. Les nœuds en échec sont repris **toutes les 10 min pendant 2 h**, utile pour un mobile ou un relais lointain. Les vrais refus (clé non autorisée) ne sont pas retentés.
- Chaque nœud affiche l'**heure** de sa réussite ou de son échec.


## Opérations récentes : ce qui a été envoyé
Chaque opération terminée garde la **trace de ce qui a été envoyé au nœud**, réglage par réglage, en français et avec les unités :

```
Modification des réglages        07:31:34 · F4GLD · insistance terminée
Fiche du nœud : toutes les 3 h
  · mesuré sur 24 h : toutes les 6 min
Télémétrie : toutes les 30 min
  · mesuré sur 24 h : toutes les 4 min
43BouchetLM8RoN                                        réussi à 07:40:06
```

- La **valeur d'avant** est affichée quand elle est connue :
  - « avant : toutes les 15 min (lu il y a 20 min) » : valeur **lue sur le nœud** avant l'envoi, avec l'âge de la lecture ;
  - « mesuré sur 24 h : toutes les 4 min » : intervalle **mesuré sur le trafic** (correction lancée depuis *🚦 Contrôle du trafic*). C'est une mesure, pas le réglage qui était enregistré dans le nœud.
  - Sans lecture ni mesure, seule la valeur envoyée est affichée : rien n'est deviné.
- Les **clés ne sont jamais affichées** : un canal modifié indique « clé envoyée (non affichée) ». Même chose pour les clés d'administration, les mots de passe et les jetons.
- Un résumé long (plusieurs sections, plusieurs canaux) montre les premières lignes et replie le reste sous « et N autres réglages » : rien n'est supprimé.

## Comprendre un échec
| Message | Cause |
|---|---|
| clé du module absente des clés d'administration | le nœud a **refusé** : ajoutez la clé sur place |
| liaison radio trop faible ou nœud occupé (il a déjà accepté ce module) | problème **radio**, pas de clé : réessayez, insistez ou rapprochez le module |
| nœud hors de portée, ou clé absente, ou firmware < 2.5 | aucune réponse, et la carte ne sait pas pourquoi |
| aucun accusé après réémissions | le message n'a jamais atteint le nœud |

## Firmware
- Nouvelle version signalée ; **mise à jour par le Wi-Fi** des ESP32 (2.7.18 et plus) joignables en IP.
- **🆕 Firmware 2.8** : nœuds renumérotés repérés par leur clé publique (fusion de l'historique), clés en double (configurations clonées), position et télémétrie coupées par défaut sur les canaux publics, 2.8.0 retirée. Meshtastic conseille de rester en 2.7 sur les relais tant que la 2.8 est en alpha.

## Provisionner un module
**Programmer › 🧰 Provisionner un module** (administrateur) : préparer un module **Meshtastic neuf**, à distribuer ou pour vous-même, sans avoir besoin de connaître Meshtastic.

1. Branchez le module en **USB sur l'ordinateur qui fait tourner la carte** (pas un PC distant : voir la limite ci-dessous).
2. Choisissez son port dans la liste.
3. Cliquez sur **Programmer ce module**. La carte enchaîne seule :
   - **Détection** du module et de sa version de firmware actuelle ;
   - **Mise à jour du firmware**, si une version plus récente est publiée : le flasheur officiel intégré (menu Outils) s'ouvre dans un autre onglet — le navigateur ne peut parler qu'à un seul programme à la fois par USB, la page l'explique plutôt que de le cacher. Une fois le module reflashé, débranchez-le, rebranchez-le, et revenez sur cette page (bouton **↻ Revérifier le firmware**) ;
   - **Modèle de réglages** : choisissez-en un dans la liste (📋 Modèles), **« Client fixe »** est proposé par défaut ;
   - **Réglages de base du réseau**, ajoutés automatiquement quel que soit le modèle : région, preset et canal principal (les mêmes valeurs que `CANAUX` / `RESEAU_PRESET` dans le `.env` de la carte), avec la position **non publiée** sur ce canal (comme pour les canaux d'équipe) ;
   - **Envoi en une seule transaction, puis relecture pour contrôle**, exactement comme pour un nœud distant (même fonction `administration.modifier`) — le résumé « ce qui a été envoyé » s'affiche à la fin.
4. Un message clair indique le résultat : *« Module prêt : preset LongFast, canal « XYZ », région EU_868. Il peut être débranché et distribué. »*, ou l'échec avec sa cause (module débranché, écriture refusée…).

### Pourquoi c'est rapide et sans clé d'administration
Le module branché en USB sur la machine de la carte devient, le temps du provisionnement, son **module local** (même mécanisme que *Connecter un module › 🖥️ USB du serveur*). Sa programmation passe donc par le **même chemin de code** que celle d'un nœud distant par LoRa (`administration.lire` / `administration.modifier`), simplement plus rapide : accès physique direct, un seul essai au lieu de trois, pas de clé d'administration radio à poser au préalable. Le module principal d'avant la carte (s'il y en avait un) est **reconnecté automatiquement** une fois le provisionnement terminé (bouton « Débrancher » ou à la fin de l'opération).

### Limites de cette première version
- **Uniquement Meshtastic**, pas MeshCore (utilisez *Connecter un module* pour un companion MeshCore).
- **Uniquement le PC qui héberge la carte** : un module branché sur un autre ordinateur (agent Gaulix) n'est pas pris en charge par cet écran pour l'instant.
- **Un module à la fois.**
- Si le module habituel de la carte (relais permanent) était branché sur ce même port, il est **temporairement remplacé** : le réseau n'est plus surveillé le temps du provisionnement, puis tout reprend comme avant.

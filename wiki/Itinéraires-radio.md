# Itinéraires radio

Un **itinéraire radio** déclare une chaîne ordonnée de nœuds censés se relayer (ex. PC de crise → relais A → relais B → mairie d'une commune). La carte évalue chaque **tronçon** (paire de nœuds consécutifs) toutes les 15 minutes à partir des **liaisons radio réellement mesurées** (la même information que l'onglet *Réseau*, liens RF/voisinage/traceroute), et garde un historique jour après jour. Objectif : **prouver qu'une liaison de secours déclarée tient réellement dans la durée**, pas seulement au moment où on la teste une fois.

Rubrique *🚨 Outils › 🛤️ Itinéraires radio* (gestionnaires et administrateurs), ou Ctrl+K.

## Déclarer un itinéraire (administrateur)
1. *🛤️ Itinéraires radio › Nouvel itinéraire*.
2. **Nom** (ex. « PC de crise → Mézenc → Mairie de Vorey »), description facultative.
3. **Nœuds, dans l'ordre du relais** : identifiants Meshtastic (`!a1b2c3d4`) séparés par des virgules, **dans l'ordre réel de la chaîne**. Deux nœuds au moins (un tronçon), vingt au maximum.
4. **Créer l'itinéraire**. La carte évalue aussitôt chaque tronçon.

## Comment un tronçon est évalué
Pour chaque paire de nœuds consécutifs, la carte cherche la **liaison la plus récente** entre eux, dans un sens ou dans l'autre, toutes sources confondues (réception RF directe, voisinage annoncé, traceroute) :
- **🟢 vert** : une liaison a été vue il y a moins de **26 h** (un peu plus qu'un jour, pour qu'une évaluation légèrement en retard ne bascule pas à tort) ;
- **🟠 orange** : vue il y a entre 26 h et **72 h** ;
- **🔴 rouge** : au-delà de 72 h, ou si les deux nœuds ne se sont **jamais parlé directement**.

L'état d'un itinéraire est celui de son **pire tronçon**. Un nœud muet, une liaison purgée (au-delà de la rétention radio normale de la carte) ou un redémarrage pendant une évaluation retombent naturellement sur rouge, sans jamais interrompre l'évaluation des autres itinéraires.

## Historique
Chaque tronçon affiche une **case par jour** (environ deux mois de recul), comme un graphe de contributions : vert, orange ou rouge selon l'état enregistré ce jour-là, gris si la carte n'a pas encore d'historique à cette date (itinéraire créé depuis, ou base redémarrée). L'historique est gardé **indéfiniment** (comme l'historique général du réseau) : il ne grossit que d'une poignée de lignes par itinéraire et par jour.

## Modifier ou supprimer (administrateur)
- **Modifier** : nom, description ou liste de nœuds (dans l'itinéraire déplié, *Modifier*). Changer la liste de nœuds ne touche pas l'historique des tronçons qui existaient déjà (même index) ; un tronçon qui n'existe plus garde son historique en base (non affiché) jusqu'à suppression de l'itinéraire.
- **Supprimer** : l'itinéraire et tout son historique sont effacés. Confirmation demandée.
- Un nœud **renuméroté** (passage au firmware 2.8, numéro recalculé depuis la clé publique) reste dans ses itinéraires sous son nouveau numéro, comme pour les équipes.

## Droits et sauvegarde
- **Lecture** (liste, historique) : tout gestionnaire, comme les secteurs d'alerte.
- **Création, modification, suppression** : administrateur seulement (un itinéraire peut traverser plusieurs secteurs : ce n'est pas la responsabilité d'un seul gestionnaire).
- La **déclaration** des itinéraires (nom, nœuds) est sauvegardée avec les réglages de la carte (fichier `itineraires.json`, comme les équipes). L'**historique jour par jour**, lui, vit dans la base principale (comme l'historique général du réseau et les liens) : une restauration de sauvegarde perd l'historique passé mais reconstitue un nouvel historique à partir de ce moment-là.

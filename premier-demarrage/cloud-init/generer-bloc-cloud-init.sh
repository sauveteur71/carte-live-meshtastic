#!/bin/sh
# Génère bloc-a-coller-user-data.yaml à partir de premier-demarrage.sh et premier-demarrage.service (les deux
# mêmes fichiers que ceux utilisés pour firstrun.sh/Bookworm, voir ../generer-bloc.sh), pour que la voie
# cloud-init ne diverge jamais de celle de firstrun.sh : les deux livrent le même script et la même unité
# systemd, seul l'emballage change.  Outil de maintenance, n'est pas livré à l'utilisateur final.
#
# Pourquoi write_files + runcmd de cloud-init, et rien d'autre : write_files dépose les deux fichiers tels
# quels (un bloc littéral YAML, « content: | », n'a besoin d'aucun échappement des guillemets, des $ ou des
# antiguillemets — le texte est pris tel quel), et runcmd active puis démarre tout de suite le service.
# runcmd s'exécute dans l'étape « final » de cloud-init, tard dans le premier démarrage, après que les
# modules utilisateurs/nom d'hôte/réseau ont déjà tourné — le même moment, par rapport aux réglages d'Imager,
# où firstrun.sh passe la main à ce service sur Bookworm. « --now » (pas seulement « enable ») compte ici :
# contrairement à firstrun.sh, que Raspberry Pi OS redémarre toujours ensuite, cloud-init ne redémarre pas
# forcément tout seul, donc le service doit démarrer immédiatement, sans attendre un redémarrage qui pourrait
# ne jamais venir.
set -eu
cd "$(dirname "$0")/.."

indenter() {
  # Préfixe chaque ligne non vide de 6 espaces (corps du bloc littéral YAML, imbriqué sous "content: |" à
  # 4 espaces) ; les lignes vides restent réellement vides, jamais avec des espaces en fin de ligne.
  awk '{ if (length($0) == 0) print ""; else print "      " $0 }'
}

{
  echo '# --- Carte live : installation automatique (à coller à la fin de user-data, voir le wiki) ---'
  echo '# À coller comme nouvelles clés, sans indentation, après la dernière ligne de votre fichier user-data'
  echo '# (celui que Raspberry Pi Imager a écrit sur la partition de boot — gardez sa première ligne'
  echo '# « #cloud-config » et ses clés existantes telles quelles). Si votre fichier a déjà une clé'
  echo "# « write_files: » ou « runcmd: » (rare, seulement si vous l'aviez déjà personnalisé avant), ajoutez"
  echo '# ces entrées aux listes existantes plutôt que de coller les clés une seconde fois — une clé de'
  echo '# premier niveau en double est un YAML invalide.'
  echo 'write_files:'
  echo '  - path: /usr/local/sbin/carte-live-premier-demarrage.sh'
  echo "    permissions: '0755'"
  echo '    owner: root:root'
  echo '    content: |'
  indenter < premier-demarrage.sh
  echo '  - path: /etc/systemd/system/carte-live-premier-demarrage.service'
  echo "    permissions: '0644'"
  echo '    owner: root:root'
  echo '    content: |'
  indenter < premier-demarrage.service
  echo 'runcmd:'
  echo '  - systemctl daemon-reload'
  echo '  - systemctl enable --now carte-live-premier-demarrage.service'
  echo '# --- fin du bloc à coller ---'
} > cloud-init/bloc-a-coller-user-data.yaml

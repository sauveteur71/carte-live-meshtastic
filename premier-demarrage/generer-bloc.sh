#!/bin/sh
# Génère bloc-a-coller-firstrun.sh à partir de premier-demarrage.sh et premier-demarrage.service, pour que le
# wiki et le dépôt restent toujours synchronisés (outil de maintenance, n'est pas livré à l'utilisateur final).
set -eu
cd "$(dirname "$0")"
{
  echo '# --- Carte live : installation automatique (copier-coller dans firstrun.sh, voir le wiki) ---'
  echo '# À insérer AVANT les dernières lignes de firstrun.sh (rm -f …/firstrun.sh puis exit 0).'
  echo 'mkdir -p /usr/local/sbin'
  echo "cat > /usr/local/sbin/carte-live-premier-demarrage.sh <<'BLOC_SCRIPT_CARTE_LIVE'"
  cat premier-demarrage.sh
  echo 'BLOC_SCRIPT_CARTE_LIVE'
  echo 'chmod +x /usr/local/sbin/carte-live-premier-demarrage.sh'
  echo
  echo "cat > /etc/systemd/system/carte-live-premier-demarrage.service <<'BLOC_UNITE_CARTE_LIVE'"
  cat premier-demarrage.service
  echo 'BLOC_UNITE_CARTE_LIVE'
  echo
  echo 'systemctl daemon-reload'
  echo 'systemctl enable carte-live-premier-demarrage.service'
  echo '# --- fin du bloc à coller ---'
} > bloc-a-coller-firstrun.sh

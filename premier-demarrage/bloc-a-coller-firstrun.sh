# --- Carte live : installation automatique (copier-coller dans firstrun.sh, voir le wiki) ---
# À insérer AVANT les dernières lignes de firstrun.sh (rm -f …/firstrun.sh puis exit 0).
mkdir -p /usr/local/sbin
cat > /usr/local/sbin/carte-live-premier-demarrage.sh <<'BLOC_SCRIPT_CARTE_LIVE'
#!/bin/sh
# Installation automatique de la carte live au premier démarrage d'un Raspberry Pi, sans aucune commande tapée
# par l'utilisateur. Lancé par le service systemd carte-live-premier-demarrage.service (voir le wiki, page
# « Installation sans ligne de commande »), lui-même installé par le mécanisme de premier démarrage de
# Raspberry Pi Imager — firstrun.sh sur Raspberry Pi OS Bookworm, cloud-init (write_files + runcmd) sur
# Trixie — selon celui qu'Imager a écrit pour le système choisi dans « Edit settings ».
#
# Ce fichier NE DOIT PAS être exécuté à la main : il est écrit par copier-coller dans firstrun.sh ou dans
# user-data, qui le recopie sur le système au premier démarrage (ce fichier du dépôt sert de référence, pour
# le tester et pour garder le wiki à jour avec le même contenu, pour les deux mécanismes de livraison — voir
# generer-bloc.sh et cloud-init/generer-bloc-cloud-init.sh).
#
# Logique : attend le réseau, puis réutilise install.sh tel quel (même script, même options que l'installation
# manuelle), sans rien taper au clavier. Ne fait qu'une chose en plus : une fois la carte démarrée, écrit
# l'adresse à ouvrir à un endroit que l'utilisateur peut trouver sans terminal (fichier sur la carte SD, et
# petite page web temporaire sur le port 80).
set -u

BOOT=/boot/firmware
PRET="$BOOT/CARTE-LIVE-PRET.txt"
ERREUR_FICHIER="$BOOT/CARTE-LIVE-ERREUR.txt"
ESSAIS_FICHIER=/var/lib/carte-live-premier-demarrage.essais
JOURNAL=/var/log/carte-live-premier-demarrage.log
DEPOT="https://raw.githubusercontent.com/sauveteur71/carte-live-meshtastic/main"
UNITE=carte-live-premier-demarrage.service

log() { printf '%s %s\n' "$(date '+%F %T')" "$*" >> "$JOURNAL" 2>/dev/null || true; }

# Déjà fait : par sécurité, en plus du ConditionPathExists de l'unité systemd (qui évite normalement de
# relancer ce script).
if [ -f "$PRET" ]; then
  systemctl disable "$UNITE" > /dev/null 2>&1 || true
  exit 0
fi

# Nombre d'essais : abandon après 5 démarrages ratés, pour ne pas boucler indéfiniment à chaque redémarrage
# si le réseau ou le dépôt GitHub reste injoignable (Wi-Fi mal renseigné, pas de câble branché…).
essais=$(cat "$ESSAIS_FICHIER" 2>/dev/null || echo 0)
case "$essais" in ''|*[!0-9]*) essais=0 ;; esac
essais=$((essais + 1))
echo "$essais" > "$ESSAIS_FICHIER" 2>/dev/null || true

if [ "$essais" -gt 5 ]; then
  log "Abandon après $essais tentatives."
  {
    echo "La carte live n'a pas pu s'installer toute seule après plusieurs redémarrages."
    echo "Branchez un écran et un clavier (ou connectez-vous en SSH si vous l'avez activé dans Raspberry Pi"
    echo "Imager) pour comprendre pourquoi : le journal est dans $JOURNAL"
    echo "Cause la plus probable : pas de réseau (Wi-Fi mal renseigné dans Raspberry Pi Imager, ou pas de"
    echo "câble réseau branché)."
  } > "$ERREUR_FICHIER" 2>/dev/null || true
  systemctl disable "$UNITE" > /dev/null 2>&1 || true
  exit 0
fi

log "Tentative $essais/5 : attente du réseau…"

# Attente du réseau, jusqu'à 5 minutes : le Wi-Fi mis en place par firstrun.sh peut mettre quelques secondes
# à s'associer après le démarrage, même si network-online.target est déjà atteint.
i=0
while ! curl -fsS --max-time 5 https://raw.githubusercontent.com > /dev/null 2>&1; do
  i=$((i + 1))
  if [ "$i" -gt 60 ]; then
    log "Pas de réseau après 5 minutes, nouvel essai au prochain démarrage."
    exit 1
  fi
  sleep 5
done
log "Réseau disponible."

# curl est nécessaire pour install.sh ; presque toujours déjà présent sur Raspberry Pi OS Lite. On complète
# si besoin (sans toucher au reste du système).
if ! command -v curl > /dev/null 2>&1; then
  log "curl absent : installation…"
  if ! (apt-get update -qq && apt-get install -y -qq curl ca-certificates) >> "$JOURNAL" 2>&1; then
    log "Impossible d'installer curl, nouvel essai au prochain démarrage."
    exit 1
  fi
fi

# Installation de la carte : on réutilise install.sh tel quel (même script que pour une installation manuelle,
# pas de copie séparée à maintenir). Sans /dev/tty, ses questions reçoivent une réponse vide, ce qui vaut
# « oui » partout sauf si on répond explicitement « non » : il s'exécute donc seul, sans rien demander.
log "Lancement de l'installation (install.sh)…"
if ! curl -fsSL "$DEPOT/install.sh" 2>> "$JOURNAL" | MISE_A_JOUR=oui CARTE_PORT=8095 sh >> "$JOURNAL" 2>&1; then
  log "install.sh a échoué (tentative $essais/5), nouvel essai au prochain démarrage."
  exit 1
fi
log "Carte installée et démarrée."

# Adresse(s) à afficher
IP=$(hostname -I 2>/dev/null | awk '{print $1}')
NOM=$(hostname 2>/dev/null || echo raspberrypi)
MSG="Carte live prête !

Ouvrez un navigateur, sur un téléphone, une tablette ou un ordinateur connecté au même réseau que ce
Raspberry Pi, à l'une de ces adresses :

  http://${NOM}.local:8095
  http://${IP:-adresse-IP-inconnue}:8095

(la première adresse, en « .local », ne fonctionne pas toujours sur Windows sans Bonjour installé : utilisez
alors la deuxième, l'adresse IP ; elle peut aussi changer si vous redémarrez votre box.)

L'assistant qui s'affiche crée le compte administrateur, puis règle le département et le réseau
Meshtastic/MeshCore à suivre.

Cette page web (port 80) disparaît au bout de 6 heures ; le fichier CARTE-LIVE-PRET.txt, lui, reste lisible en
rebranchant cette carte SD sur un ordinateur."

printf '%s\n' "$MSG" > "$PRET" 2>/dev/null || true
# Petite page HTML, pour qui préfère un double-clic à un fichier texte
{
  echo '<!doctype html><html lang="fr"><meta charset="utf-8"><title>Carte live prête</title>'
  printf '<body style="font-family:sans-serif;max-width:40em;margin:3em auto;padding:0 1em"><pre style="white-space:pre-wrap">'
  printf '%s' "$MSG" | sed 's/&/\&amp;/g; s/</\&lt;/g'
  echo '</pre></body></html>'
} > "$BOOT/carte-live-prete.html" 2>/dev/null || true
rm -f "$ERREUR_FICHIER" 2>/dev/null || true

# Petit serveur web temporaire sur le port 80 (pour qui ne peut pas, ou ne veut pas, rebrancher la carte SD) :
# affiche la même adresse, en clair, rien d'autre. Lancé dans sa propre unité systemd transitoire (via
# systemd-run) pour qu'il survive à la fin de ce service, et s'arrête tout seul au bout de 6 heures.
mkdir -p /run/carte-live-statut 2>/dev/null || true
cp "$BOOT/carte-live-prete.html" /run/carte-live-statut/index.html 2>/dev/null \
  || printf '%s' "$MSG" > /run/carte-live-statut/index.html 2>/dev/null || true

cat > /usr/local/sbin/carte-live-statut.sh <<'EOF'
#!/bin/sh
# Sert la page d'accueil temporaire sur le port 80. Lancé par premier-demarrage.sh via systemd-run ;
# s'arrête tout seul au bout de 6 heures (timeout). Ne fait rien de sensible : juste le texte déjà écrit
# dans /run/carte-live-statut/index.html (adresse IP et URL de la carte, aucune donnée personnelle).
set -eu
cd /run/carte-live-statut
if command -v busybox > /dev/null 2>&1 && busybox httpd --help 2>&1 | grep -q -- '-p'; then
  exec timeout 6h busybox httpd -f -p 80 -h /run/carte-live-statut
elif command -v python3 > /dev/null 2>&1; then
  exec timeout 6h python3 -m http.server 80
else
  echo "Ni busybox httpd ni python3 : pas de page d'accueil temporaire possible." >&2
  exit 1
fi
EOF
chmod +x /usr/local/sbin/carte-live-statut.sh

if systemd-run --unit=carte-live-statut \
    --description="Page d'accueil temporaire de la carte live (6h)" \
    /usr/local/sbin/carte-live-statut.sh >> "$JOURNAL" 2>&1
then
  log "Page d'accueil temporaire lancée (port 80, 6 heures)."
else
  log "Impossible de lancer la page d'accueil temporaire (reste le fichier sur la carte SD)."
fi

rm -f "$ESSAIS_FICHIER" 2>/dev/null || true
systemctl disable "$UNITE" > /dev/null 2>&1 || true
log "Terminé."
exit 0
BLOC_SCRIPT_CARTE_LIVE
chmod +x /usr/local/sbin/carte-live-premier-demarrage.sh

cat > /etc/systemd/system/carte-live-premier-demarrage.service <<'BLOC_UNITE_CARTE_LIVE'
# Unité systemd installée par le mécanisme de premier démarrage de Raspberry Pi Imager (firstrun.sh sur
# Bookworm, write_files de cloud-init sur Trixie — voir le wiki, page « Installation sans ligne de commande »).
# Lance premier-demarrage.sh dès que le réseau est prêt — après le redémarrage automatique de firstrun.sh sur
# Bookworm, ou démarré directement par le runcmd de cloud-init (« enable --now ») sur Trixie, qui ne redémarre
# pas toujours tout seul. Ne se relance pas une fois la carte installée (ConditionPathExists).
[Unit]
Description=Carte live : installation automatique au premier démarrage
Wants=network-online.target
After=network-online.target
ConditionPathExists=!/boot/firmware/CARTE-LIVE-PRET.txt

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/carte-live-premier-demarrage.sh
TimeoutStartSec=0
StandardOutput=append:/var/log/carte-live-premier-demarrage.log
StandardError=append:/var/log/carte-live-premier-demarrage.log

[Install]
WantedBy=multi-user.target
BLOC_UNITE_CARTE_LIVE

systemctl daemon-reload
systemctl enable carte-live-premier-demarrage.service
# --- fin du bloc à coller ---

# Installation

Il faut une machine allumée en permanence avec **Docker** : NAS Synology (Container Manager), Unraid, Raspberry Pi 4/5, serveur Linux, machine virtuelle Proxmox…

### Matériel minimum

| | Minimum | Conseillé |
|---|---|---|
| Processeur | 64 bits (x86-64 ou ARM64), 2 cœurs | 4 cœurs |
| Mémoire | 2 Go | 4 Go et plus (archive PostgreSQL, gros réseau) |
| Disque | 8 Go libres | SSD, 20 Go (relief et couverture en cache, historique) |
| Système | Linux 64 bits avec Docker (Raspberry Pi OS **64 bits**, Debian, Ubuntu, DSM 7…) | |

- **Raspberry Pi** : **Pi 4 ou Pi 5 avec 2 Go ou plus**, sous Raspberry Pi OS **64 bits** (`dpkg --print-architecture` doit répondre `arm64` ; `uname -m` ne suffit pas : il répond `aarch64` même avec un système 32 bits). Le script d'installation refuse un système 32 bits. Préférez un SSD en USB 3 à la carte SD, qui s'use vite avec la base de données. Une alimentation officielle évite les coupures quand un module LoRa est branché en USB. Pi 3, Pi Zero 2 ou Pi en 32 bits : **non pris en charge** (1 Go de mémoire, pas d'image 32 bits).
- **NAS Synology** : modèle à processeur Intel/AMD ou ARM64 (série « + » conseillée), DSM 7.2 avec Container Manager, 2 Go de mémoire.
- La carte se limite à 512 Mo de mémoire ; le service de mise à jour, le client et le flasheur Meshtastic prennent 64 Mo chacun ; l'archive PostgreSQL (facultative) 256 Mo.
- Les calculs de relief et de couverture sont les plus gourmands : ils tournent quand même sur un Pi 4, juste plus lentement.
- **Module LoRa en USB sur le serveur** : voir [[Connecter un module]]. Le Bluetooth passe par le navigateur (Chrome ou Edge, carte en HTTPS), pas par le Bluetooth du serveur.

## 1. Récupérer et lancer

### En une commande (Linux : Debian, Ubuntu, Raspberry Pi OS, VM Proxmox…)
```bash
curl -fsSL https://raw.githubusercontent.com/sauveteur71/carte-live-meshtastic/main/install.sh | sudo sh
```
Le script installe Docker s'il manque (il demande d'abord), crée `/opt/carte-live-meshtastic` avec le `docker-compose.yml` (service de mise à jour en un clic compris) et un `.env` (avec une clé des équipes tirée au hasard), télécharge les images, lance la carte et affiche l'adresse à ouvrir. Tout le reste se règle ensuite dans la carte : l'assistant crée le compte administrateur et règle le serveur MQTT, avec un bouton **🔌 Tester ce serveur MQTT**. Puis *Réglages › 🩺 Diagnostic* vérifie que tout fonctionne.

Options : `DOSSIER=/autre/dossier`, `CARTE_PORT=8080`, `MISE_A_JOUR=non` (sans le service de mise à jour), à placer avant `sh` : `… | sudo DOSSIER=/srv/carte sh`. Relancé sur une installation existante, le script ne fait que mettre l'image à jour.

### Sans aucune ligne de commande (Raspberry Pi, mairie, association, particulier non technique)

Pas de SSH, pas de terminal, pas de ligne de commande : juste flasher une carte, la brancher, patienter, et
ouvrir un navigateur. Pensé pour qui n'est pas à l'aise avec l'informatique (et pour qui n'a pas de Raspberry Pi
sous la main pour l'instant : la méthode « en une commande » ci-dessus reste la plus simple pour un public
technique, sur n'importe quel Linux).

Derrière son bouton **⚙️ (Modifier les réglages)**, Raspberry Pi Imager écrit un fichier différent selon le
système choisi — c'est **la même expérience** pour qui flashe la carte (nom d'hôte, Wi-Fi, SSH réglés de la
même façon) ; seul le format technique change, et donc la suite à suivre ci-dessous :
- **Raspberry Pi OS Bookworm** (et les versions précédentes) écrit un fichier **`firstrun.sh`** → suivez
  « Raspberry Pi OS Bookworm (`firstrun.sh`) » juste en dessous.
- **Raspberry Pi OS Trixie**, par défaut depuis novembre 2025 avec **Raspberry Pi Imager 2.0**, écrit trois
  fichiers **`user-data`/`network-config`/`meta-data`**, au format **cloud-init**, un mécanisme différent où
  `firstrun.sh` n'existe plus → suivez « Raspberry Pi OS Trixie (cloud-init) » plus bas.

Si vous ne savez pas lequel des deux Imager vous a proposé : après l'écriture de la carte, rouvrez-la dans
l'explorateur de fichiers de votre ordinateur (elle réapparaît sous le nom `bootfs` ou `system-boot`) — un
fichier `firstrun.sh` signale Bookworm, des fichiers `user-data`/`network-config`/`meta-data` signalent
Trixie.

#### Raspberry Pi OS Bookworm (`firstrun.sh`)

1. **Téléchargez [Raspberry Pi Imager](https://www.raspberrypi.com/software/)** (Windows, macOS, Linux) et ouvrez-le.
2. **Choisissez l'appareil** (Raspberry Pi 4 ou 5), puis comme système **Raspberry Pi OS Lite (64 bits), basé sur Bookworm** (menu *Autre image spécifique* ; si Imager ne vous propose que des images Trixie, cherchez une image Bookworm, parfois indiquée « Legacy », dans la liste des systèmes, ou téléchargez-la directement sur [raspberrypi.com/software/operating-systems](https://www.raspberrypi.com/software/operating-systems/) — sinon, passez à « Raspberry Pi OS Trixie (cloud-init) » plus bas), puis la carte SD (ou le SSD USB) à écrire.
3. Cliquez sur **⚙️ (Modifier les réglages)** avant d'écrire :
   - **Nom d'hôte** : choisissez-en un simple, par exemple `carte-live` (vous ouvrirez ensuite `http://carte-live.local:8095`).
   - **Wi-Fi** : renseignez le nom du réseau et le mot de passe si le Pi n'est pas raccordé par câble réseau.
   - **SSH** (facultatif) : activez-le avec un mot de passe si vous voulez un filet de sécurité pour dépanner à distance ; ce n'est pas nécessaire pour la suite.
   - Validez, puis cliquez sur **Écrire (Graver)**. Laissez Imager terminer (écriture puis vérification).
4. Une fois l'écriture finie, **rouvrez la carte dans l'explorateur de fichiers** de votre ordinateur (elle réapparaît sous le nom `bootfs` ou `système-boot`). Vous y trouverez un fichier **`firstrun.sh`** : c'est lui que Raspberry Pi Imager a rempli avec le nom d'hôte, le Wi-Fi et le SSH à l'étape 3.
5. **Ouvrez `firstrun.sh` avec un simple éditeur de texte** (Bloc-notes sous Windows, TextEdit en mode texte brut sous macOS — jamais Word). Repérez les **toutes dernières lignes** du fichier (elles ressemblent à `rm -f /boot/firstrun.sh` puis `exit 0`), et **collez le bloc ci-dessous juste avant elles**. Enregistrez (en gardant le nom `firstrun.sh`, pas `.txt`).

<details>
<summary>📋 Bloc à copier-coller dans <code>firstrun.sh</code></summary>

```sh
# --- Carte live : installation automatique (copier-coller dans firstrun.sh, voir le wiki) ---
# À insérer AVANT les dernières lignes de firstrun.sh (rm -f …/firstrun.sh puis exit 0).
mkdir -p /usr/local/sbin
cat > /usr/local/sbin/carte-live-premier-demarrage.sh <<'BLOC_SCRIPT_CARTE_LIVE'
#!/bin/sh
# Installation automatique de la carte live au premier démarrage d'un Raspberry Pi, sans aucune commande tapée
# par l'utilisateur. Lancé par le service systemd carte-live-premier-demarrage.service (voir le wiki, page
# « Installation sans ligne de commande »), lui-même installé par le firstrun.sh de Raspberry Pi Imager.
#
# Ce fichier NE DOIT PAS être exécuté à la main : il est écrit par copier-coller dans firstrun.sh, qui le
# recopie sur le système au premier démarrage (ce fichier du dépôt sert de référence, pour le tester et pour
# garder le wiki à jour avec le même contenu).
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
# Unité systemd installée par le firstrun.sh de Raspberry Pi Imager (voir le wiki, page
# « Installation sans ligne de commande »). Lance premier-demarrage.sh après le redémarrage automatique de
# firstrun.sh, dès que le réseau est prêt. Ne se relance pas une fois la carte installée (ConditionPathExists).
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
```

</details>

Ce bloc ne fait qu'une chose : il installe un petit service qui se lance **après** le redémarrage automatique de `firstrun.sh`, dès que le réseau est prêt, et qui relance tout simplement **`install.sh`** (le même script que l'installation en une commande ci-dessus, sans rien y changer) sans poser aucune question.

6. **Éjectez proprement la carte**, insérez-la dans le Raspberry Pi, branchez l'alimentation (et le câble réseau si pas de Wi-Fi).
7. **Patientez** : le Pi redémarre une première fois tout seul (réglages du nom d'hôte, du Wi-Fi, du SSH), puis l'installation de Docker et le téléchargement des images prennent de une à une dizaine de minutes selon la connexion. Rien à surveiller : c'est justement pour ça qu'il n'y a rien à taper.
8. **Ouvrez un navigateur** sur un téléphone, une tablette ou un ordinateur connecté au **même réseau**, à l'adresse `http://<nom-d-hôte>.local:8095` (par exemple `http://carte-live.local:8095`). Si cette adresse ne répond pas (certaines versions de Windows ont besoin de [Bonjour](https://support.apple.com/fr-fr/106380) pour les adresses en « .local ») :
   - essayez `http://<nom-d-hôte>.local` **sans** le port : une petite page web temporaire (6 heures) y affiche l'adresse exacte à ouvrir, avec son adresse IP ;
   - ou retrouvez l'adresse IP du Pi dans l'interface de votre box Internet (liste des appareils connectés) ;
   - ou, en dernier recours, rebranchez la carte SD sur un ordinateur : un fichier **`CARTE-LIVE-PRET.txt`** est écrit sur la partition `bootfs`, avec l'adresse à ouvrir.
9. La suite est identique à l'installation en une commande : l'**assistant d'installation** s'affiche dans le navigateur et crée le compte administrateur, règle le département et le réseau Meshtastic/MeshCore (voir [3. L'assistant d'installation](#3-lassistant-dinstallation) ci-dessous).

**En cas d'échec** (Wi-Fi mal renseigné, pas de câble branché) : le service réessaie à chaque redémarrage, jusqu'à 5 fois, puis écrit un fichier `CARTE-LIVE-ERREUR.txt` sur la partition `bootfs` expliquant la cause probable. Un écran et un clavier (ou le SSH activé à l'étape 3) permettent alors de consulter le journal : `cat /var/log/carte-live-premier-demarrage.log`.

**Sécurité** : ce mécanisme ne publie rien sur Internet. Le service qui s'installe ne fait que lancer `install.sh` localement (même logique, mêmes réglages par défaut que l'installation en une commande) ; la page web temporaire du port 80 n'affiche qu'une adresse, rien de personnel, et s'arrête d'elle-même au bout de 6 heures.

> Mécanisme technique : ce bloc s'appuie sur `firstrun.sh`, le script officiel de premier démarrage généré par Raspberry Pi Imager pour Raspberry Pi OS **Bookworm** (et les versions précédentes) quand on utilise « Modifier les réglages ». Il écrit un service **systemd** (`carte-live-premier-demarrage.service`) qui attend que le réseau soit prêt, puis relance `install.sh` tel quel. Les fichiers de référence (`premier-demarrage.sh`, `.service`, `generer-bloc.sh`) sont dans le dossier [`premier-demarrage/`](https://github.com/sauveteur71/carte-live-meshtastic/tree/main/premier-demarrage) du dépôt.

#### Raspberry Pi OS Trixie (cloud-init)

Depuis novembre 2025, Raspberry Pi OS **Trixie** et **Raspberry Pi Imager 2.0** utilisent par défaut
**cloud-init** à la place de `firstrun.sh` pour le premier démarrage — un mécanisme standard (le même
qu'Ubuntu ou les images cloud Debian), avec exactement le même bouton **⚙️ (Modifier les réglages)** et la
même expérience pour qui flashe la carte : seul le format technique écrit sur la carte change.

1. **Téléchargez [Raspberry Pi Imager](https://www.raspberrypi.com/software/)** (Windows, macOS, Linux) et ouvrez-le.
2. **Choisissez l'appareil** (Raspberry Pi 4 ou 5), puis comme système **Raspberry Pi OS Lite (64 bits)** (menu *Autre image spécifique*), puis la carte SD (ou le SSD USB) à écrire.
3. Cliquez sur **⚙️ (Modifier les réglages)** avant d'écrire : les mêmes réglages qu'au-dessus (**Nom d'hôte**, par exemple `carte-live` ; **Wi-Fi** si pas de câble réseau ; **SSH** facultatif). Validez, puis cliquez sur **Write**. Laissez Imager terminer (écriture puis vérification).
4. Une fois l'écriture finie, **rouvrez la carte dans l'explorateur de fichiers** de votre ordinateur (elle réapparaît sous le nom `bootfs` ou `system-boot`). Vous y trouverez cette fois **trois fichiers** : `user-data`, `network-config` et `meta-data` — c'est **`user-data`** que Raspberry Pi Imager a rempli avec le nom d'hôte, le Wi-Fi et le SSH de l'étape 3 (`network-config` et `meta-data` n'ont rien à modifier, ne les touchez pas).
5. **Ouvrez `user-data` avec un simple éditeur de texte** (Bloc-notes sous Windows, TextEdit en mode texte brut sous macOS — jamais Word). C'est un fichier **YAML** qui commence par la ligne `#cloud-config` : ne touchez ni à cette première ligne, ni aux réglages déjà écrits par Imager (nom d'hôte, utilisateur, Wi-Fi…). **Allez à la toute fin du fichier et collez le bloc ci-dessous**, à partir du tout début de ligne (sans indentation), comme deux nouveaux réglages. Enregistrez (en gardant le nom `user-data`, sans extension `.txt` ni `.yaml`).

<details>
<summary>📋 Bloc à copier-coller à la fin de <code>user-data</code></summary>

```yaml
# --- Carte live : installation automatique (à coller à la fin de user-data, voir le wiki) ---
# À coller comme nouvelles clés, sans indentation, après la dernière ligne de votre fichier user-data
# (celui que Raspberry Pi Imager a écrit sur la partition de boot — gardez sa première ligne
# « #cloud-config » et ses clés existantes telles quelles). Si votre fichier a déjà une clé
# « write_files: » ou « runcmd: » (rare, seulement si vous l'aviez déjà personnalisé avant), ajoutez
# ces entrées aux listes existantes plutôt que de coller les clés une seconde fois — une clé de
# premier niveau en double est un YAML invalide.
write_files:
  - path: /usr/local/sbin/carte-live-premier-demarrage.sh
    permissions: '0755'
    owner: root:root
    content: |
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
  - path: /etc/systemd/system/carte-live-premier-demarrage.service
    permissions: '0644'
    owner: root:root
    content: |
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
runcmd:
  - systemctl daemon-reload
  - systemctl enable --now carte-live-premier-demarrage.service
# --- fin du bloc à coller ---
```

</details>

Ce bloc fait exactement la même chose que celui de Bookworm ci-dessus, avec les deux directives cloud-init
prévues pour ça : `write_files` dépose les deux mêmes fichiers — le script et son service **systemd**,
identiques caractère pour caractère à ceux utilisés sur Bookworm, rien à maintenir en double — et `runcmd`
active puis **démarre le service tout de suite** (`enable --now`) : à la différence de `firstrun.sh`,
cloud-init ne redémarre pas toujours le Pi tout seul après le premier démarrage, le service ne doit donc pas
attendre un redémarrage hypothétique pour démarrer.

6. **Éjectez proprement la carte**, insérez-la dans le Raspberry Pi, branchez l'alimentation (et le câble réseau si pas de Wi-Fi).
7. **Patientez** : cloud-init applique les réglages (nom d'hôte, Wi-Fi, SSH) dès le premier démarrage, puis l'installation de Docker et le téléchargement des images prennent de une à une dizaine de minutes selon la connexion. Rien à surveiller : c'est justement pour ça qu'il n'y a rien à taper.
8. **Ouvrez un navigateur** sur un téléphone, une tablette ou un ordinateur connecté au **même réseau**, à l'adresse `http://<nom-d-hôte>.local:8095` (par exemple `http://carte-live.local:8095`). Si cette adresse ne répond pas (certaines versions de Windows ont besoin de [Bonjour](https://support.apple.com/fr-fr/106380) pour les adresses en « .local ») :
   - essayez `http://<nom-d-hôte>.local` **sans** le port : une petite page web temporaire (6 heures) y affiche l'adresse exacte à ouvrir, avec son adresse IP ;
   - ou retrouvez l'adresse IP du Pi dans l'interface de votre box Internet (liste des appareils connectés) ;
   - ou, en dernier recours, rebranchez la carte SD sur un ordinateur : un fichier **`CARTE-LIVE-PRET.txt`** est écrit sur la partition `bootfs`, avec l'adresse à ouvrir.
9. La suite est identique à l'installation en une commande : l'**assistant d'installation** s'affiche dans le navigateur et crée le compte administrateur, règle le département et le réseau Meshtastic/MeshCore (voir [3. L'assistant d'installation](#3-lassistant-dinstallation) ci-dessous).

**En cas d'échec** (Wi-Fi mal renseigné, pas de câble branché) : le service réessaie à chaque redémarrage, jusqu'à 5 fois, puis écrit un fichier `CARTE-LIVE-ERREUR.txt` sur la partition `bootfs` expliquant la cause probable. Un écran et un clavier (ou le SSH activé à l'étape 3) permettent alors de consulter le journal : `cat /var/log/carte-live-premier-demarrage.log`.

**Sécurité** : ce mécanisme ne publie rien sur Internet. Le service qui s'installe ne fait que lancer `install.sh` localement (même logique, mêmes réglages par défaut que l'installation en une commande) ; la page web temporaire du port 80 n'affiche qu'une adresse, rien de personnel, et s'arrête d'elle-même au bout de 6 heures.

> Mécanisme technique : ce bloc s'appuie sur **cloud-init**, le mécanisme standard de premier démarrage que Raspberry Pi OS **Trixie** et **Raspberry Pi Imager 2.0** utilisent par défaut depuis novembre 2025 à la place de `firstrun.sh` (toujours accessible depuis le même bouton « Modifier les réglages », voir « Raspberry Pi OS Bookworm » ci-dessus). La directive `write_files` dépose les deux mêmes fichiers que sur Bookworm (le script et son service **systemd**), puis `runcmd` les active et les démarre tout de suite (`systemctl enable --now`). Les fichiers de référence (`premier-demarrage.sh`, `.service`, le bloc `user-data` et son générateur `generer-bloc-cloud-init.sh`) sont dans le dossier [`premier-demarrage/cloud-init/`](https://github.com/sauveteur71/carte-live-meshtastic/tree/main/premier-demarrage/cloud-init) du dépôt.

### À la main
```bash
git clone https://github.com/sauveteur71/carte-live-meshtastic.git
cd carte-live-meshtastic
cp .env.exemple .env      # puis adaptez au moins MQTT_URL
docker compose up -d
```

**Synology** : Container Manager › Projet › Créer, dossier `/volume1/docker/carte-live-meshtastic`, puis collez le contenu de `docker-compose.yml`.

Le `docker-compose.yml` lance aussi le **client officiel Meshtastic** (port 8096) et le **flasheur officiel** (port 8097), accessibles depuis le menu *Outils*.

## 2. Le fichier `.env`

Le minimum :

| Variable | Rôle | Exemple |
|---|---|---|
| `MQTT_URL` | adresse du broker | `mqtt://mqtt.exemple.fr:1883` |
| `MQTT_UTILISATEUR` / `MQTT_MOT_DE_PASSE` | votre compte sur le broker | demandez-le à son administrateur |
| `MQTT_RACINE` | début des sujets Meshtastic | `msh/EU_868` |
| `CANAUX` | canaux à déchiffrer | `LongFast=AQ==;MonCanal=clé…` |

Tout le reste se règle ensuite depuis la carte (assistant, puis *Gestion › Réglages*).

> **Qui l'emporte : le `.env` ou la page Réglages ?**
> - Une valeur **changée** dans l'assistant ou dans *Gestion › Réglages* (broker, canaux, titre…) **remplace** celle du `.env`. La page l'indique (« ces valeurs remplacent celles du .env ») et propose **Revenir au .env**.
> - Une valeur laissée telle quelle reste lue dans le `.env` : vous pouvez la modifier plus tard dans le `.env`.
> - Après une modification du `.env`, lancez **`docker compose up -d`** : un simple `docker compose restart` ne relit **pas** le `.env`.

Affichage par défaut (facultatif) :

| Variable | Rôle | Valeurs |
|---|---|---|
| `CARTE_FOND` | fond de carte au premier affichage | `sombre` (défaut), `plan`, `plan-sombre`, `photos`, `topo` |
| `CARTE_RESEAUX` | réseaux proposés | `les-deux` (défaut), `meshtastic`, `meshcore` : le choix Meshtastic / MeshCore / Les deux disparaît |
| `MESHTASTIC` | active le trafic Meshtastic (MQTT, décodage, routes et interface) | `oui` (défaut), `non` pour une carte MeshCore seul — coupe aussi le conteneur `client-meshtastic` (voir ci-dessous) |
| `MESHCORE` | active le trafic MeshCore (MQTT, décodage, routes et interface) | `oui` (défaut), `non` pour une carte Meshtastic seul |
| `MESHCORE_RADIO_ATTENDUE` | réglage radio attendu du companion MeshCore (avertissement s'il diffère) | `869.618,62.5,8,8` (défaut), ou `non` pour ne jamais avertir |
| `CARTE_COUCHES_MASQUEES` | couches masquées au départ | ex. `sommets` (points hauts et sites proposés), `routiers`, `animations`… |
| `BANDEAU_MONDE` / `BANDEAU_MONDE_URL` | bandeau anglais « Switch to the world map » pour les visiteurs dont le navigateur n'est pas en français | `non` (défaut) ou `oui` ; adresse `http(s)://…` de la carte monde (vide = édition monde sur GitHub) |

Chaque visiteur peut ensuite changer de fond et de couches dans *Couches ▾*. Son choix est gardé dans son navigateur.

> ⚠️ Vérifiez l'orthographe de l'adresse du broker : `mqttexemple.fr` au lieu de `mqtt.exemple.fr` donne une erreur `getaddrinfo ENOTFOUND` en boucle dans le journal.

**Langue du journal** : `LANGUE=en` fait sortir le journal du serveur (`docker compose logs`) en anglais ; l'interface suit, elle, la langue de chaque navigateur. Les valeurs du `.env` s'écrivent en français ou en anglais (`oui`/`yes`, `non`/`no`, `CARTE_FOND=sombre` ou `dark`, `CARTE_RESEAUX=les-deux` ou `both`, `MESHCORE_PERIMETRE=voisins` ou `neighbours`).

## 3. L'assistant d'installation

Ouvrez `http://IP_DU_SERVEUR:8095`. L'assistant crée le **compte administrateur** et règle le département, le broker et les canaux.

- **Depuis le réseau local** de la machine : aucun code n'est demandé.
- **Depuis ailleurs** (serveur distant, proxy inversé, Tailscale) : un **code d'installation** est demandé.
  - Si vous avez rempli `ADMIN_MOT_DE_PASSE` dans `.env`, c'est cette valeur.
  - Sinon, la carte tire un code au hasard et l'affiche dans son journal :
    ```bash
    docker compose logs carte-live | grep -i installation
    ```
    Il ressemble à `ABCD-EFGH`. Il disparaît dès que le compte administrateur est créé.

L'assistant reprend les valeurs du `.env` (broker, canaux) : ne les retouchez que pour les changer. Après l'installation, la carte redémarre (une dizaine de secondes), puis vous êtes connecté.

**Se connecter** : avec l'identifiant choisi (majuscules indifférentes) ou l'indicatif. Après 3 essais faux en 15 min, l'adresse est bloquée 15 min (voir [[Comptes et sécurité]]).

## 4. Mise à jour

Chaque image est essayée (démarrage du service) avant d'être publiée. Les versions GitHub (page *Releases*, image `:latest`) sont publiées à la demande : *Actions › Image Docker › Run workflow*, case « publier ».

### En un clic (conseillé)
Quand une nouvelle version est publiée, l'en-tête de la carte affiche « vX disponible ». Un **administrateur** clique dessus (ou ⚙️🔎 › « Mettre à jour la carte ») puis **⬆️ Mettre à jour maintenant** : la carte télécharge la nouvelle image, redémarre avec les mêmes réglages et données (1 à 3 minutes) et la page se recharge toute seule. Si la nouvelle version ne démarre pas, l'ancienne est remise en route. La mise à jour est refusée pendant une programmation à distance (sauf « Forcer »).

Il faut pour cela le petit service **`maj`** du `docker-compose.yml` (présent dans le fichier du dépôt depuis la 2.14.0). Sur une installation plus ancienne, ajoutez ce bloc sous `services:` puis faites une dernière fois `docker compose up -d` :

```yaml
  maj:
    image: ghcr.io/sauveteur71/carte-live-meshtastic:latest   # même image que la carte
    container_name: carte-live-maj
    command: ["node", "src/majeur.js"]
    restart: unless-stopped
    user: "0"
    environment:
      MAJ_SERVICE: carte-live          # nom du service de la carte dans votre docker-compose.yml
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
      - donnees:/data                  # le même volume (ou dossier) de données que la carte
    healthcheck:
      disable: true
    mem_limit: 64m
```

Sécurité : ce service a accès au moteur Docker (comme Watchtower ou Portainer) mais **ne publie aucun port** ; il ne sait faire qu'une chose, mettre à jour le conteneur de la carte, et n'obéit qu'à la carte, avec un jeton créé dans le dossier de données (`maj-jeton.txt`). Si vous ne voulez pas lui donner cet accès, supprimez le bloc et mettez à jour à la main.

### Automatique la nuit (option)
Dans la fenêtre « Mise à jour de la carte » : cochez **Mettre à jour automatiquement la nuit** et choisissez l'heure. La carte ne se met à jour que si une nouvelle version est publiée et qu'aucune programmation à distance n'est en cours.

### À la main
```bash
docker compose pull && docker compose up -d
```

Les données (base, comptes, réglages, cache du relief) sont dans le volume `donnees` : sauvegardez-le.

**Sauvegarde complète** (*Réglages › 📦 Sauvegarde complète*, administrateur) : un seul fichier `carte-live-complete-DATE.tar.gz` avec la base, les réglages, les comptes, les équipes et les signalements (le relief n'y est pas : il se retélécharge). Pour changer de serveur : installez la carte sur le nouveau, puis, dès l'assistant d'installation, cliquez **♻️ Restaurer une sauvegarde complète…** et choisissez le fichier (sur une carte déjà installée : *Réglages › ♻️ Restaurer une sauvegarde complète*, administrateur). L'archive est vérifiée, la carte redémarre et reprend tout : base, réglages, comptes. L'état remplacé est gardé dans le dossier des données, sous `avant-restauration-DATE` (à supprimer à la main quand tout va bien). En ligne de commande, cela reste possible : arrêtez la carte (`docker compose stop carte-live`), décompressez le fichier dans son dossier de données (`tar -xzf carte-live-complete-DATE.tar.gz -C /chemin/du/volume`), puis relancez (`docker compose up -d`). Le fichier contient les comptes et les clés des canaux : gardez-le en lieu sûr. La carte sauvegarde aussi ses réglages chaque nuit (*Gestion › Sauvegardes*). La **sauvegarde de nuit** (*Gestion › Sauvegardes*, 14 gardées) reprend tous les fichiers de réglages et de saisie du dossier de données : réglages, comptes, équipes, signalements, donateurs, **section ADRASEC** (membres, équipes, main courante, recherches), secteurs d'alerte, journal des crises, jeux de canaux, page « Rejoindre », responsables de nœuds, modèles de programmation, modules en écoute, alertes Bipper et réglages PostgreSQL. N'y sont **pas** : la clé maîtresse `cle-equipes.bin` (la mettre à côté des clés chiffrées reviendrait à sauvegarder les clés de canal en clair), le secret de session, les jetons à usage unique, les blocages anti-essais, les programmations MeshCore en cours, les caches (relief, communes, feux) et les photos des relevés.

Évitez de mettre à jour pendant une programmation à distance en cours : elle reprend après le redémarrage, mais la demande en cours repart de zéro.

## Module branché en USB sur le serveur

Pour relier un module directement au serveur (sans navigateur ni agent), transmettez son port au conteneur dans `docker-compose.yml` :

```yaml
    devices: ["/dev/ttyACM0:/dev/ttyACM0"]
    group_add: ["dialout"]
```

Ces deux lignes vont dans le service `carte-live`, au même retrait que `mem_limit`. Placées sous `volumes:`, Docker répond « invalid mount path: 'dialout' ».

Puis *Outils › Connecter un module › USB du serveur*. Voir [[Connecter un module]].

## Relief de toute la France (facultatif)

Le relief du département de la carte se télécharge tout seul. Pour les calculs de couverture dans tous les départements : *Outils › 🗺️ Toute la France › ⬇ Télécharger et installer toute la France* (aussi dans *Gestion › Réglages › Carte publique et relief*) (paquet de ≈ 110 Mo récupéré automatiquement sur GitHub). Voir [[Couverture et sites]].

## 5. Accès depuis l'extérieur et HTTPS

Le plus simple et le plus sûr est **Tailscale** sur le serveur et vos appareils. Le Bluetooth et l'USB dans le navigateur exigent **HTTPS** et **Chrome ou Edge** :

```bash
tailscale serve --bg --https=443   http://127.0.0.1:8095   # carte
tailscale serve --bg --https=8443  http://127.0.0.1:8096   # client Meshtastic
tailscale serve --bg --https=10000 http://127.0.0.1:8097   # flasheur
```

Si vous publiez la carte sur Internet, placez-la derrière un proxy inversé HTTPS (Nginx, Traefik, proxy de DSM).

> 🔒 **Ne redirigez jamais le port 4404 (agents) sur votre box.** Il ne doit être joignable que par le réseau local ou un VPN.

## Construire l'image soi-même
Dans `docker-compose.yml`, remplacez la ligne `image:` par `build: .`, puis `docker compose up -d --build`.

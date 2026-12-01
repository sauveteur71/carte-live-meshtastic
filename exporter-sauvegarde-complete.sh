#!/usr/bin/env bash
# Sauvegarde de survie du projet lui-même (code + relief/fond de carte déjà téléchargés) en une seule archive,
# à garder sur une clé USB ou un disque externe, loin du serveur. Objectif : si GitHub et internet disparaissent
# (coupure totale, durable), quelqu'un qui a cette seule archive doit pouvoir remettre la carte en route sans
# dépendre d'aucun service en ligne. Voir le wiki, page « Fonctionner sans internet », section « Sauvegarde de
# survie du projet lui-même ».
#
# Ne remplace pas la « Sauvegarde complète » de l'interface d'administration (Gestion › Sauvegarde) : celle-ci
# contient les comptes, réglages, équipes, messages… et suppose qu'internet reste disponible pour retélécharger
# le relief et reconstruire l'image ensuite. Ce script couvre exactement ce que l'autre laisse de côté.
#
# Usage :
#   ./exporter-sauvegarde-complete.sh [options]
#
# Options :
#   --donnees DOSSIER       Dossier de données de la carte (le /data du conteneur), si accessible directement sur
#                           cette machine (bind mount). Par défaut : lu dans le conteneur Docker (--conteneur).
#   --conteneur NOM         Nom du conteneur Docker de la carte (défaut : déduit de docker-compose.yml).
#   --sans-relief           N'inclut pas le relief ni le fond de carte hors ligne (code source seul).
#   --avec-image-docker     Inclut aussi l'image Docker déjà construite (docker save), pour l'architecture de
#                           cette machine seulement (amd64 OU arm64, pas les deux). Gros fichier (plusieurs
#                           centaines de Mo) : à ne cocher que si une réinstallation 100 % hors ligne, sans même
#                           reconstruire l'image, est le scénario qui vous inquiète.
#   --ref REFERENCE         Référence git à exporter (défaut : HEAD, l'état actuel du dossier).
#   --sortie DOSSIER        Dossier où écrire l'archive (défaut : dossier courant).
#   -h, --help              Cette aide.
#
# L'archive produite peut être relue sans ce script : ce n'est qu'un tar.gz standard (tar -tzf, tar -xzf).

# Se relance tout seul sous bash si lancé avec « sh script.sh » ou un autre shell (les tableaux et [[ ]] en ont besoin)
if [ -z "${BASH_VERSION:-}" ]; then
  command -v bash >/dev/null 2>&1 || { echo "bash est nécessaire pour ce script (introuvable)" >&2; exit 1; }
  exec bash "$0" "$@"
fi
set -euo pipefail

info() { printf '\033[1;36m▶ %s\033[0m\n' "$*"; }
ok() { printf '\033[1;32m✔ %s\033[0m\n' "$*"; }
attention() { printf '\033[1;33m⚠ %s\033[0m\n' "$*"; }
erreur() { printf '\033[1;31m✖ %s\033[0m\n' "$*" >&2; exit 1; }

aide() {
  sed -n '2,29p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

DEPOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DEPOT"

REF="HEAD"
DOSSIER_SORTIE="$PWD"
DOSSIER_DONNEES=""
CONTENEUR=""
AVEC_RELIEF=1
AVEC_IMAGE=0

while [ $# -gt 0 ]; do
  case "$1" in
    --donnees) DOSSIER_DONNEES="${2:-}"; [ -n "$DOSSIER_DONNEES" ] || erreur "--donnees demande un dossier"; shift 2 ;;
    --conteneur) CONTENEUR="${2:-}"; [ -n "$CONTENEUR" ] || erreur "--conteneur demande un nom"; shift 2 ;;
    --sans-relief) AVEC_RELIEF=0; shift ;;
    --avec-image-docker) AVEC_IMAGE=1; shift ;;
    --ref) REF="${2:-}"; [ -n "$REF" ] || erreur "--ref demande une référence git"; shift 2 ;;
    --sortie) DOSSIER_SORTIE="${2:-}"; [ -n "$DOSSIER_SORTIE" ] || erreur "--sortie demande un dossier"; shift 2 ;;
    -h|--help) aide; exit 0 ;;
    *) erreur "Option inconnue : $1 (--help pour l'aide)" ;;
  esac
done

command -v git >/dev/null 2>&1 || erreur "git est nécessaire"
command -v tar >/dev/null 2>&1 || erreur "tar est nécessaire"
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || erreur "$DEPOT n'est pas un dépôt git (ce script doit rester dans le dépôt cloné)"
git rev-parse --verify "$REF" >/dev/null 2>&1 || erreur "référence git inconnue : $REF"

NOM_PROJET="$(grep -m1 '"name"' carte-live/package.json | sed -E 's/.*: *"([^"]+)".*/\1/')"
[ -n "$NOM_PROJET" ] || NOM_PROJET="$(basename "$DEPOT")"
DATE="$(date +%Y-%m-%d)"
COMMIT="$(git rev-parse --short "$REF")"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

info "Export du code source (git archive, $REF → $COMMIT)…"
git archive --format=tar.gz --output="$TMP/code-source.tar.gz" "$REF" || erreur "git archive a échoué"
ok "Code source : $(du -h "$TMP/code-source.tar.gz" | cut -f1)"

# Motif des fichiers de relief et de points hauts (voir src/relief.js, src/fonds.js, et la liste RE_FICHIER_PAQUET
# de src/server.js : même convention de noms, avec ou sans suffixe de département/zone). Le fond de carte hors
# ligne (PMTiles) est un dossier entier (fonds/) plutôt qu'un motif de noms.
MOTIF_RELIEF='^(mnt|sommets-osm|acces-sommets|realisme)(-[0-9A-Za-z]+)?\.(bin|json)$|^communes-sommets\.json$|^relief-monde-[0-9]+m(\.reprise)?\.(bin|json)$|^relief-public\.json$'

copier_relief_depuis_dossier() {
  local src="$1" dst="$2" trouve=0 f b
  mkdir -p "$dst"
  for f in "$src"/*; do
    [ -f "$f" ] || continue
    b="$(basename "$f")"
    if [[ "$b" =~ $MOTIF_RELIEF ]]; then cp -p "$f" "$dst/$b"; trouve=1; fi
  done
  if [ -d "$src/fonds" ]; then cp -rp "$src/fonds" "$dst/fonds"; trouve=1; fi
  [ "$trouve" = 1 ]
}

copier_relief_depuis_conteneur() {
  local c="$1" dst="$2" trouve=0 liste b
  mkdir -p "$dst"
  liste="$(docker exec "$c" sh -c 'cd /data 2>/dev/null && ls -1' 2>/dev/null || true)"
  while IFS= read -r b; do
    [ -n "$b" ] || continue
    if [[ "$b" =~ $MOTIF_RELIEF ]]; then
      docker cp "$c:/data/$b" "$dst/$b" >/dev/null 2>&1 && trouve=1
    fi
  done <<< "$liste"
  if docker exec "$c" sh -c '[ -d /data/fonds ]' >/dev/null 2>&1; then
    docker cp "$c:/data/fonds" "$dst/fonds" >/dev/null 2>&1 && trouve=1
  fi
  [ "$trouve" = 1 ]
}

# Nom du conteneur principal : premier « container_name » du docker-compose.yml du dépôt (le service de la carte
# est toujours listé en premier), sauf si --conteneur a été donné
conteneur_par_defaut() {
  [ -f docker-compose.yml ] || return 1
  grep -m1 'container_name:' docker-compose.yml | awk '{print $2}'
}

if [ "$AVEC_RELIEF" = 1 ]; then
  info "Recherche du relief et du fond de carte déjà téléchargés…"
  RELIEF_TROUVE=0
  if [ -n "$DOSSIER_DONNEES" ]; then
    [ -d "$DOSSIER_DONNEES" ] || erreur "--donnees $DOSSIER_DONNEES : dossier introuvable"
    copier_relief_depuis_dossier "$DOSSIER_DONNEES" "$TMP/relief-et-fonds" && RELIEF_TROUVE=1
  elif command -v docker >/dev/null 2>&1; then
    [ -n "$CONTENEUR" ] || CONTENEUR="$(conteneur_par_defaut || true)"
    if [ -n "$CONTENEUR" ] && docker inspect "$CONTENEUR" >/dev/null 2>&1; then
      copier_relief_depuis_conteneur "$CONTENEUR" "$TMP/relief-et-fonds" && RELIEF_TROUVE=1
    fi
  fi
  if [ "$RELIEF_TROUVE" = 1 ]; then
    ok "Relief et fond de carte : $(du -sh "$TMP/relief-et-fonds" | cut -f1)"
  else
    attention "Aucun relief ni fond de carte trouvé (pas encore téléchargé, ou dossier/conteneur introuvable : voyez --donnees et --conteneur). L'archive contiendra le code seul."
  fi
fi

if [ "$AVEC_IMAGE" = 1 ]; then
  command -v docker >/dev/null 2>&1 || erreur "--avec-image-docker demande Docker sur cette machine"
  [ -n "$CONTENEUR" ] || CONTENEUR="$(conteneur_par_defaut || true)"
  IMAGE="$(docker inspect "$CONTENEUR" --format '{{.Config.Image}}' 2>/dev/null || true)"
  [ -n "$IMAGE" ] || IMAGE="$(grep -m1 'image:' docker-compose.yml 2>/dev/null | awk '{print $2}')"
  [ -n "$IMAGE" ] || erreur "image Docker introuvable (conteneur arrêté et pas de ligne « image: » dans docker-compose.yml)"
  info "Export de l'image Docker $IMAGE (architecture de cette machine seulement : $(uname -m))…"
  docker image inspect "$IMAGE" >/dev/null 2>&1 || erreur "image $IMAGE absente localement (docker pull $IMAGE pendant que vous avez encore internet, puis relancez ce script)"
  docker save "$IMAGE" | gzip -1 > "$TMP/image-docker.tar.gz"
  ok "Image Docker : $(du -h "$TMP/image-docker.tar.gz" | cut -f1)"
fi

cat > "$TMP/LISEZ-MOI.txt" <<EOF
SAUVEGARDE DE SURVIE — $NOM_PROJET
Produite le $DATE depuis le commit $COMMIT.

Si vous lisez ce fichier, GitHub (ou internet en général) n'est pas joignable et il faut remettre la carte en
route à partir de cette seule archive.

Contenu :
- code-source.tar.gz   le code du projet à l'état où il était au moment de la sauvegarde (git archive)
- relief-et-fonds/     relief IGN/Copernicus, points hauts et fond de carte hors ligne déjà téléchargés, s'ils
                       existaient (absent si la carte n'avait encore rien téléchargé, ou si --sans-relief)
- image-docker.tar.gz  (si présent) l'image Docker déjà construite, pour une seule architecture de machine
- ce fichier

PAS dans cette archive : les comptes, réglages, équipes, messages et autres données saisies dans la carte.
Gardez pour cela, à part, un exemplaire de la « Sauvegarde complète » de l'interface d'administration (Gestion
› Sauvegarde) — elle redevient utilisable une fois la carte réinstallée grâce à cette archive-ci.

Réinstallation hors ligne, étape par étape
-------------------------------------------
1. Il faut un ordinateur Linux 64 bits (ou un NAS) avec Docker déjà installé. Réinstaller Docker lui-même sans
   internet est hors de portée de cette archive (l'installeur officiel de Docker a lui-même besoin d'internet) :
   gardez un paquet Docker hors ligne à part si ce risque vous préoccupe particulièrement.
2. Décompressez le code source :
     mkdir -p carte-live-restauree && cd carte-live-restauree
     tar -xzf /chemin/vers/code-source.tar.gz
3. Image Docker :
   - Si image-docker.tar.gz est présent : docker load -i /chemin/vers/image-docker.tar.gz, puis vérifiez avec
     « docker images » que docker-compose.yml pointe bien vers cette image (même nom, même étiquette).
   - Sinon : reconstruisez l'image (docker compose build, ou « image: » remplacé par « build: . » dans
     docker-compose.yml). Cette étape télécharge les dépendances (npm, Go) : elle a besoin d'internet. Seule
     l'image déjà chargée (docker load) permet une remise en route réellement 100 % hors ligne.
4. Démarrez une première fois pour créer le volume de données : docker compose up -d
5. S'il y a un dossier relief-et-fonds/ : copiez son contenu dans le volume de données de la carte, par exemple :
     docker cp relief-et-fonds/. <nom-du-conteneur>:/data/
   puis redémarrez : docker compose restart <nom-du-conteneur>
6. Ouvrez http://IP_DE_LA_MACHINE:8095 : l'assistant crée le compte administrateur. Si vous avez gardé à part
   une « Sauvegarde complète » (comptes, réglages…), proposez-la à cet assistant, ou restaurez-la depuis Gestion
   › Sauvegarde une fois connecté.

Documentation complète (dans code-source.tar.gz, dossier wiki/) : page « Fonctionner sans internet ».
EOF

mkdir -p "$DOSSIER_SORTIE"
ARCHIVE="$DOSSIER_SORTIE/sauvegarde-survie-${NOM_PROJET}-${DATE}.tar.gz"
tar -czf "$ARCHIVE" -C "$TMP" .
NB="$(tar -tzf "$ARCHIVE" | wc -l)"
[ "$NB" -gt 0 ] || erreur "l'archive produite est vide"

ok "Archive prête : $ARCHIVE ($(du -h "$ARCHIVE" | cut -f1), $NB fichiers)"
info "Gardez-la sur une clé USB ou un disque externe, loin du serveur (pas uniquement sur l'ordinateur qui héberge la carte)."

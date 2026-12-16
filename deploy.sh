#!/bin/sh
# Rebuild and restart the app without filling the server's disk.
#
#   ./deploy.sh              everything (backend, frontend, docs)
#   ./deploy.sh backend      one service (or several)
#   ./deploy.sh --rollback   back to the version before the last deploy
#   ./deploy.sh --check      only show the disk and what is kept
#
# Docker lives on /var, which is small (20 GB) next to the images (backend
# ~1.7 GB each). So every deploy keeps exactly ONE rollback per service, the
# tag :rollback (the version running before this deploy), and removes the
# rest: the image the rollback tag pointed to before, untagged images left by
# the build, older rollback-X tags, build cache unused for a week. It stops
# before building when /var is too full, and warns afterwards above 75 %.
# Use this script for every deploy; do not tag rollback sets by hand.
set -e
cd "$(dirname "$0")"

SERVICES="backend frontend docs"
MIN_FREE_GB=4      # a build needs room for the new image next to the old one
WARN_PERCENT=75    # the university's monitor warns at about 85 %

# The image a service runs, e.g. heattransplan-backend (from its container).
image_of() {
  docker inspect -f '{{.Config.Image}}' "heattransplan-$1" 2>/dev/null | sed 's/:.*//'
}

free_gb() { df -BG --output=avail /var | tail -1 | tr -dc '0-9'; }
used_percent() { df --output=pcent /var | tail -1 | tr -dc '0-9'; }

disk() {
  echo "/var: $(used_percent) % used, $(free_gb) GB free"
  if [ "$(used_percent)" -ge "$WARN_PERCENT" ]; then
    echo "WARNING: /var above $WARN_PERCENT %. See 'docker system df' and 'docker images'." >&2
  fi
}

# Images no container uses and no tag holds; older rollback-X tags; old cache.
clean() {
  for s in $SERVICES; do
    img=$(image_of "$s")
    [ -n "$img" ] || continue
    docker images --format '{{.Repository}}:{{.Tag}}' "$img" | grep ':rollback-' | while read -r old; do
      docker rmi "$old" >/dev/null && echo "removed old tag $old"
    done
  done
  docker image prune -f >/dev/null
  docker builder prune -f --filter until=168h >/dev/null
}

case "$1" in
  --check)
    disk
    docker images --format '{{.Repository}}:{{.Tag}}  {{.Size}}  {{.CreatedSince}}' | grep '^heattransplan-' || true
    exit 0
    ;;
  --rollback)
    for s in $SERVICES; do
      img=$(image_of "$s")
      if [ -n "$img" ] && docker image inspect "$img:rollback" >/dev/null 2>&1; then
        docker tag "$img:rollback" "$img:latest" && echo "$s: back to the rollback version"
      fi
    done
    docker compose up -d --no-build
    disk
    exit 0
    ;;
esac

TARGETS="${*:-$SERVICES}"

# 1. Room to build? Clean first if not; stop if still too little.
if [ "$(free_gb)" -lt "$MIN_FREE_GB" ]; then
  echo "Only $(free_gb) GB free on /var: cleaning up first."
  clean
fi
if [ "$(free_gb)" -lt "$MIN_FREE_GB" ]; then
  echo "Still only $(free_gb) GB free on /var (need $MIN_FREE_GB GB). Not building." >&2
  docker system df >&2
  exit 1
fi

# 2. The running version becomes the one rollback (moving the tag leaves the
#    previous rollback image untagged; step 4 removes it).
for s in $TARGETS; do
  img=$(image_of "$s")
  if [ -n "$img" ] && docker image inspect "$img:latest" >/dev/null 2>&1; then
    docker tag "$img:latest" "$img:rollback"
    echo "$s: running version kept as $img:rollback"
  fi
done

# 3. Build and restart. If the build fails, the running version stays.
docker compose up -d --build $TARGETS

# 4. Remove what is no longer needed, and say how full /var is.
clean
disk

#!/usr/bin/env bash
# pulls main and restarts everything. github actions runs this over ssh with a key
# that can only run this script

set -euo pipefail

# in a function because git reset can change this file while it's running
main() {
  cd "$(dirname "$0")/.."

  # one at a time
  exec 9>/tmp/squack-deploy.lock
  if ! flock -n 9; then
    echo "Another deploy is running, nothing to do."
    return 0
  fi

  git fetch --quiet origin main
  local target
  target=$(git rev-parse origin/main)

  # already deployed. only saved after it works, so failed ones retry
  local done_file="$HOME/.squack-deployed"
  if [ -f "$done_file" ] && [ "$(cat "$done_file")" = "$target" ]; then
    echo "Already on ${target:0:7}, nothing to do."
    return 0
  fi

  echo "Deploying ${target:0:7}…"
  # .env is untracked so it stays
  git reset --hard --quiet "$target"
  # or every build counts as new and restarts everything, even if nothing changed.
  # "provenance: false" in the compose file doesn't work on the server's version
  export BUILDX_NO_DEFAULT_ATTESTATIONS=1
  docker compose up -d --build --remove-orphans

  # coturn only reads the config on start
  local conf_hash conf_file="$HOME/.squack-turnconf"
  conf_hash=$(sha256sum deploy/turnserver.conf | cut -d' ' -f1)
  if [ -n "$(docker compose ps -q turn)" ] &&
    [ "$(cat "$conf_file" 2>/dev/null)" != "$conf_hash" ]; then
    echo "TURN settings changed, restarting coturn…"
    docker compose restart turn
  fi
  echo "$conf_hash" >"$conf_file"

  # old images and build files fill up the disk. keep some so builds stay fast.
  # it's already deployed here, so don't fail if this does
  docker image prune -f >/dev/null || echo "Couldn't clear old images."
  docker builder prune -f --keep-storage 5GB >/dev/null || echo "Couldn't clear old build files."

  echo "$target" >"$done_file"
  echo "Deployed ${target:0:7}."
}

main "$@"
exit

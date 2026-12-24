#!/usr/bin/env bash
# The ChocoTrack checks, run on this machine (this replaced the "app" job of the old GitHub Actions workflow):
# typecheck, lint, unit tests with the 80% coverage gate, and a production build. Stops at the first failure.
#
#   scripts/check.sh
#
# Run by the git pre-push hook (.githooks/pre-push) and by deploy/local-deploy.sh.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="$ROOT/choco-track"
MIN_NODE_MAJOR=22
MIN_NODE_MINOR=12

die() { printf 'check.sh: %s\n' "$*" >&2; exit 1; }

command -v node >/dev/null 2>&1 || die "node is not installed (need ${MIN_NODE_MAJOR}.${MIN_NODE_MINOR}+)."
node_version="$(node -p 'process.versions.node')"
IFS=. read -r node_major node_minor _ <<<"$node_version"
if [ "$node_major" -lt "$MIN_NODE_MAJOR" ] || { [ "$node_major" -eq "$MIN_NODE_MAJOR" ] && [ "$node_minor" -lt "$MIN_NODE_MINOR" ]; }; then
  die "Node $node_version is too old; need ${MIN_NODE_MAJOR}.${MIN_NODE_MINOR}+."
fi
printf 'check.sh: node %s\n' "$node_version"

cd "$APP_DIR"
# npm ci wipes node_modules, so only run it when the dependencies might have changed.
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules ]; then
  printf 'check.sh: installing dependencies (npm ci)\n'
  npm ci
fi

run() { printf '\ncheck.sh: %s\n' "$*"; "$@"; }
run npm run typecheck
run npm run lint
run npm run test:coverage
run npm run build
printf '\ncheck.sh: all checks passed\n'

#!/usr/bin/env bash
# Builds the production image on this machine, pushes it to ghcr.io, and deploys it to the Droplet by digest.
# This replaced the deploy job of the old GitHub Actions workflow. Run it yourself after a pull request is
# merged into main:
#
#   export DROPLET_HOST=<droplet ip or name>  DROPLET_ADMIN_USER=<admin account>
#   deploy/local-deploy.sh             check, build, push, ask, deploy
#   deploy/local-deploy.sh --dry-run   do the guards and the checks, then stop before building anything
#
# It refuses unless you are on main with a clean tree that equals origin/main, so what runs in production is
# exactly reviewed, merged code. One-time setup: docker login ghcr.io with a token that has only write:packages
# (Docker keeps it in the macOS keychain, never in this repo).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
IMAGE_REPO=ghcr.io/tigfox/chocotrack
REMOTE_DEPLOY=/usr/local/lib/chocotrack/deploy.sh
PLATFORM=linux/amd64

die() { printf 'local-deploy: %s\n' "$*" >&2; exit 1; }
say() { printf '%s\n' "$*"; }
usage() { printf 'usage: deploy/local-deploy.sh [--dry-run]\n' >&2; exit 2; }

dry_run=0
case "${1:-}" in
  "") ;;
  --dry-run) dry_run=1 ;;
  *) usage ;;
esac
[ "$#" -le 1 ] || usage

# --- the host: required, never defaulted, and shaped so it cannot be read as an ssh option or a command ---
: "${DROPLET_HOST:?local-deploy: set DROPLET_HOST to the Droplet address}"
: "${DROPLET_ADMIN_USER:?local-deploy: set DROPLET_ADMIN_USER to the admin account name}"
[[ "$DROPLET_HOST" =~ ^[A-Za-z0-9][A-Za-z0-9.:-]*$ ]] || die "DROPLET_HOST has characters that are not allowed."
[[ "$DROPLET_ADMIN_USER" =~ ^[a-z_][a-z0-9_-]*$ ]] || die "DROPLET_ADMIN_USER has characters that are not allowed."

# --- the code: main, clean, and identical to origin/main ---
cd "$ROOT"
branch="$(git rev-parse --abbrev-ref HEAD)"
[ "$branch" = main ] || die "you must be on main (this is '$branch'). Merge the pull request, then git checkout main."
[ -z "$(git status --porcelain)" ] || die "the working tree is not clean (uncommitted or untracked files). Commit or remove them."
git fetch -q origin main || die "could not fetch origin/main."
sha="$(git rev-parse HEAD)"
[ "$sha" = "$(git rev-parse origin/main)" ] || die "main does not match origin/main (behind or ahead). git pull, or push your reviewed work through a pull request first."
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || die "unexpected commit id '$sha'."

say "Checking $sha ..."
"$ROOT/scripts/check.sh" || die "the checks failed; nothing was built."

if [ "$dry_run" -eq 1 ]; then
  say "Dry run: guards and checks passed. Would build $IMAGE_REPO:$sha ($PLATFORM) and deploy it to $DROPLET_ADMIN_USER@$DROPLET_HOST."
  exit 0
fi

command -v docker >/dev/null 2>&1 || die "docker is not installed or not running."
meta="$(mktemp)"
trap 'rm -f "$meta"' EXIT

say "Building and pushing $IMAGE_REPO:$sha ($PLATFORM). A first build can take several minutes."
docker buildx build --platform "$PLATFORM" --push \
  --tag "$IMAGE_REPO:$sha" --metadata-file "$meta" "$ROOT/choco-track" \
  || die "the image build or push failed (is 'docker login ghcr.io' done?)."

digest="$(sed -n 's/.*"containerimage.digest": *"\(sha256:[0-9a-f]\{64\}\)".*/\1/p' "$meta" | head -n 1)"
[[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]] || die "could not read the pushed image digest."

say ""
say "  commit : $sha"
say "  image  : $IMAGE_REPO@$digest"
say "  target : $DROPLET_ADMIN_USER@$DROPLET_HOST (PRODUCTION)"
printf 'Deploy this to production? [y/N] '
read -r answer
[ "$answer" = y ] || [ "$answer" = Y ] || die "not deployed. The image is pushed; run again to deploy."

ssh -o BatchMode=yes "$DROPLET_ADMIN_USER@$DROPLET_HOST" "sudo -u deploy $REMOTE_DEPLOY $sha $digest"

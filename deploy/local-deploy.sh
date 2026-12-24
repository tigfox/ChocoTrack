#!/usr/bin/env bash
# Builds the production image on this machine, pushes it to ghcr.io, and deploys it to the Droplet by digest.
# This replaced the deploy job of the old GitHub Actions workflow. Run it yourself after a pull request is
# merged into main:
#
#   deploy/local-deploy.sh --host <droplet ip or name>             check, build, push, ask, deploy
#   deploy/local-deploy.sh --host <droplet ip or name> --dry-run   do the guards and the checks, then stop before building anything
#
# The host comes from --host, or else from the DROPLET_HOST environment variable (the option wins). There is no default.
#
# It refuses unless you are on main with a clean tree that equals origin/main, so what runs in production is
# exactly reviewed, merged code. It deploys over SSH as the deploy user with a dedicated key that can only run
# "deploy <sha> <digest>". One-time setup on this Mac:
#   - docker login ghcr.io with a classic token that has only write:packages (Docker keeps it in its credential store)
#   - deploy/setup-deploy-key.sh --apply   (creates the key and installs its public half on the Droplet)
# The key file is $DROPLET_DEPLOY_KEY, default ~/.ssh/chocotrack_deploy.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
IMAGE_REPO=ghcr.io/tigfox/chocotrack
DEPLOY_KEY="${DROPLET_DEPLOY_KEY:-$HOME/.ssh/chocotrack_deploy}"
DEPLOY_USER=deploy
PLATFORM=linux/amd64

die() { printf 'local-deploy: %s\n' "$*" >&2; exit 1; }
say() { printf '%s\n' "$*"; }
usage() { printf 'usage: deploy/local-deploy.sh [--host <droplet>] [--dry-run]   (--host defaults to $DROPLET_HOST)\n' >&2; exit 2; }

dry_run=0
host="${DROPLET_HOST:-}"
while [ "$#" -gt 0 ]; do
  case "$1" in
    --dry-run) dry_run=1; shift ;;
    --host) [ "$#" -ge 2 ] || usage; host="$2"; shift 2 ;;
    --host=*) host="${1#--host=}"; shift ;;
    *) usage ;;
  esac
done

# --- the host: required, never defaulted, and shaped so it cannot be read as an ssh option or a command ---
[ -n "$host" ] || die "give the Droplet address with --host <address> (or set DROPLET_HOST)."
[[ "$host" =~ ^[A-Za-z0-9][A-Za-z0-9.:-]*$ ]] || die "the host has characters that are not allowed."
DROPLET_HOST="$host"

# --- the deploy key: must exist and be private to you (checked now so a dry run finds setup problems) ---
[ -f "$DEPLOY_KEY" ] || die "the deploy key $DEPLOY_KEY does not exist. Run deploy/setup-deploy-key.sh first."
key_mode="$(stat -f %Lp "$DEPLOY_KEY" 2>/dev/null || stat -c %a "$DEPLOY_KEY")"
case "$key_mode" in 400|600) ;; *) die "the deploy key $DEPLOY_KEY has permissions $key_mode; run: chmod 600 $DEPLOY_KEY" ;; esac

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
  say "Dry run: guards and checks passed. Would build $IMAGE_REPO:$sha ($PLATFORM) and deploy it to $DEPLOY_USER@$DROPLET_HOST."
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
say "  target : $DEPLOY_USER@$DROPLET_HOST (PRODUCTION)"
printf 'Deploy this to production? [y/N] '
read -r answer
[ "$answer" = y ] || [ "$answer" = Y ] || die "not deployed. The image is pushed; run again to deploy."

# The key's forced command accepts only "deploy <sha> <digest>"; StrictHostKeyChecking=yes needs the host in known_hosts
# (connect once by hand, or run deploy/setup-deploy-key.sh, to record it).
ssh -i "$DEPLOY_KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes \
  "$DEPLOY_USER@$DROPLET_HOST" "deploy $sha $digest"

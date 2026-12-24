#!/usr/bin/env bash
# One-time (per Mac) setup of the SSH key that deploy/local-deploy.sh uses to deploy as the deploy user.
# Creates an ed25519 key pair if there is none, then installs the PUBLIC half on the Droplet, restricted so it can
# only run "deploy <sha> <digest>" (no shell, no file copy, no forwarding). Uses your admin account once for that.
#
#   export DROPLET_HOST=<droplet>  DROPLET_ADMIN_USER=<admin account>
#   deploy/setup-deploy-key.sh                   show what would change on the Droplet (creates the key if missing)
#   deploy/setup-deploy-key.sh --apply           install the key on the Droplet
#   deploy/setup-deploy-key.sh --generate-only   only create the key pair here; touch no server
#
# Key file: $DROPLET_DEPLOY_KEY, default ~/.ssh/chocotrack_deploy. In a terminal, ssh-keygen asks for a passphrase
# (recommended; load it with ssh-add --apple-use-keychain). Without a terminal the key has no passphrase, which
# is acceptable only because the key is restricted to deploying this one image.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
KEY="${DROPLET_DEPLOY_KEY:-$HOME/.ssh/chocotrack_deploy}"

die() { printf 'setup-deploy-key: %s\n' "$*" >&2; exit 1; }
say() { printf '%s\n' "$*"; }

mode=dry
case "${1:-}" in
  "") ;;
  --apply) mode=apply ;;
  --generate-only) mode=generate ;;
  *) die "usage: deploy/setup-deploy-key.sh [--apply | --generate-only]" ;;
esac
[ "$#" -le 1 ] || die "usage: deploy/setup-deploy-key.sh [--apply | --generate-only]"

if [ "$mode" != generate ]; then
  : "${DROPLET_HOST:?setup-deploy-key: set DROPLET_HOST to the Droplet address}"
  : "${DROPLET_ADMIN_USER:?setup-deploy-key: set DROPLET_ADMIN_USER to the admin account name}"
  [[ "$DROPLET_HOST" =~ ^[A-Za-z0-9][A-Za-z0-9.:-]*$ ]] || die "DROPLET_HOST has characters that are not allowed."
  [[ "$DROPLET_ADMIN_USER" =~ ^[a-z_][a-z0-9_-]*$ ]] || die "DROPLET_ADMIN_USER has characters that are not allowed."
fi

if [ -f "$KEY" ]; then
  say "The deploy key $KEY already exists; keeping it."
else
  command -v ssh-keygen >/dev/null 2>&1 || die "ssh-keygen is not installed."
  mkdir -p "$(dirname "$KEY")"; chmod 700 "$(dirname "$KEY")" 2>/dev/null || true
  if [ -t 0 ]; then
    ssh-keygen -q -t ed25519 -f "$KEY" -C "chocotrack-deploy@$(hostname -s)"
  else
    say "No terminal: creating the key WITHOUT a passphrase. Add one later with: ssh-keygen -p -f $KEY"
    ssh-keygen -q -t ed25519 -N "" -f "$KEY" -C "chocotrack-deploy@$(hostname -s)"
  fi
  chmod 600 "$KEY"
  say "Created $KEY and $KEY.pub"
fi
[ "$mode" != generate ] || exit 0

pub="$(awk '{print $1" "$2}' "$KEY.pub")"
[[ "$pub" =~ ^ssh-ed25519\ [A-Za-z0-9+/]+=*$ ]] || die "$KEY.pub is not an ed25519 public key."

flag=""; [ "$mode" = apply ] && flag="--apply"
target="$DROPLET_ADMIN_USER@$DROPLET_HOST"
say "Installing the PUBLIC key on $target ($([ "$mode" = apply ] && echo changes will be made || echo dry run))."
ssh -o BatchMode=yes "$target" 'rm -f /tmp/install-deploy-key.sh'
scp -q "$ROOT/deploy/droplet/install-deploy-key.sh" "$target:/tmp/install-deploy-key.sh"
# The key is validated above to contain only base64 characters, so it is safe inside single quotes.
ssh -o BatchMode=yes "$target" "sudo bash /tmp/install-deploy-key.sh $flag '$pub'; rc=\$?; rm -f /tmp/install-deploy-key.sh; exit \$rc"

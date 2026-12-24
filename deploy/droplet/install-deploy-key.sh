#!/usr/bin/env bash
# Runs ON THE DROPLET (as root, normally through deploy/setup-deploy-key.sh). Lets the deploy user log in with one
# public key, restricted to the forced command deploy-entry.sh, and lets sshd accept the deploy user.
#
#   sudo install-deploy-key.sh "ssh-ed25519 AAAA..."            show what would change (changes nothing)
#   sudo install-deploy-key.sh --apply "ssh-ed25519 AAAA..."    make the changes
#
# Idempotent. Each file it edits is copied to <file>.pre-deploy-key first. Needs deploy-entry.sh to be installed
# already (deploy/droplet/push-stack.sh does that).
set -euo pipefail

# ROOT_PREFIX exists so the tests can run this against a fake filesystem; leave it unset on the Droplet.
P="${ROOT_PREFIX:-}"
SSH_DIR="$P/home/deploy/.ssh"
KEYS="$SSH_DIR/authorized_keys"
ENTRY="$P/usr/local/lib/chocotrack/deploy-entry.sh"
ENTRY_FORCED="/usr/local/lib/chocotrack/deploy-entry.sh"   # the path sshd sees, never prefixed
HARDEN="$P/etc/ssh/sshd_config.d/00-hardening.conf"

usage() { echo 'usage: install-deploy-key.sh [--apply] "ssh-ed25519 AAAA..."' >&2; exit 2; }
apply=0
if [ "${1:-}" = "--apply" ]; then apply=1; shift; fi
[ "$#" -eq 1 ] || usage
pubkey="$1"
# One ed25519 key, key type and base64 only (no comment, quotes, spaces or shell characters beyond the single space).
[[ "$pubkey" =~ ^ssh-ed25519\ [A-Za-z0-9+/]+=*$ ]] || { echo "install-deploy-key: that is not a single ssh-ed25519 public key" >&2; exit 1; }
if [ -z "$P" ] && [ "$(id -u)" -ne 0 ]; then echo "run with sudo" >&2; exit 1; fi
[ -f "$ENTRY" ] || { echo "install-deploy-key: $ENTRY is missing; run deploy/droplet/push-stack.sh first" >&2; exit 1; }

say() { printf '%s\n' "$*"; }
act() { # act <description> <command...>: print it, and run it only with --apply
  local what="$1"; shift
  if [ "$apply" -eq 1 ]; then say "DO    $what"; "$@"; else say "WOULD $what"; fi
}

line="restrict,command=\"$ENTRY_FORCED\" $pubkey"

# 1. the key, with its restriction
if [ -f "$KEYS" ] && grep -qxF "$line" "$KEYS"; then
  say "ok    the key is already in $KEYS"
else
  act "add the restricted key to $KEYS (mode 600, owner deploy)" bash -c '
    install -d -m 700 "$1"
    if [ -z "${ROOT_PREFIX:-}" ]; then chown "$4:$4" "$1"; fi
    [ ! -f "$2" ] || cp -p "$2" "$2.pre-deploy-key"
    printf "%s\n" "$3" >> "$2"
    chmod 600 "$2"
    if [ -z "${ROOT_PREFIX:-}" ]; then chown "$4:$4" "$2"; fi' _ "$SSH_DIR" "$KEYS" "$line" deploy
fi

# 2. let sshd accept the deploy user (it has no password, so only this key can log in)
if [ -f "$HARDEN" ] && grep -Eq '^AllowUsers .*[[:space:]]deploy([[:space:]]|$)' "$HARDEN"; then
  say "ok    AllowUsers in $HARDEN already lists deploy"
else
  act "add 'deploy' to AllowUsers in $HARDEN, test with sshd -t, reload ssh" bash -c '
    cp -p "$1" "$1.pre-deploy-key"
    sed -E "/^AllowUsers /s/\$/ deploy/" "$1.pre-deploy-key" > "$1"
    if [ -z "${ROOT_PREFIX:-}" ]; then
      if sshd -t; then systemctl reload ssh; else cp -p "$1.pre-deploy-key" "$1"; echo "sshd -t failed; restored $1" >&2; exit 1; fi
    fi' _ "$HARDEN"
fi

[ "$apply" -eq 1 ] || say "Nothing was changed. Run again with --apply to make these changes."

#!/usr/bin/env bash
# One-time cleanup on an EXISTING Droplet after the move off GitHub Actions: removes the CI deploy key and its
# forced-command script, and stops the deploy user from logging in over SSH. Run on the Droplet as the admin:
#
#   sudo deploy/droplet/retire-ci.sh            show what would change (changes nothing)
#   sudo deploy/droplet/retire-ci.sh --apply    make the changes
#
# Only run it after deploy/local-deploy.sh has deployed successfully at least once. Every file it edits is
# copied to <file>.pre-retire-ci first. A fresh server built from the current bootstrap.sh does not need this.
set -euo pipefail

# ROOT_PREFIX exists so the tests can run this against a fake filesystem; leave it unset on the Droplet.
P="${ROOT_PREFIX:-}"
KEYS="$P/home/deploy/.ssh/authorized_keys"
ENTRY="$P/usr/local/lib/chocotrack/ci-entry.sh"
HARDEN="$P/etc/ssh/sshd_config.d/00-hardening.conf"

apply=0
case "${1:-}" in
  "") ;;
  --apply) apply=1 ;;
  *) echo "usage: retire-ci.sh [--apply]" >&2; exit 2 ;;
esac
[ "$#" -le 1 ] || { echo "usage: retire-ci.sh [--apply]" >&2; exit 2; }
if [ -z "$P" ] && [ "$(id -u)" -ne 0 ]; then echo "run with sudo" >&2; exit 1; fi

say() { printf '%s\n' "$*"; }
act() { # act <description> <command...>: print it, and run it only with --apply
  local what="$1"; shift
  if [ "$apply" -eq 1 ]; then say "DO    $what"; "$@"; else say "WOULD $what"; fi
}

# 1. the CI key (any authorized_keys line that forces ci-entry.sh)
if [ -f "$KEYS" ] && grep -q 'ci-entry\.sh' "$KEYS"; then
  count="$(grep -c 'ci-entry\.sh' "$KEYS")"
  act "remove $count CI key line(s) from $KEYS" bash -c '
    cp -p "$1" "$1.pre-retire-ci" && grep -v "ci-entry\.sh" "$1.pre-retire-ci" > "$1.new" || true
    chmod --reference="$1" "$1.new" 2>/dev/null || chmod 600 "$1.new"
    mv "$1.new" "$1"' _ "$KEYS"
else
  say "ok    no CI key line in $KEYS"
fi

# 2. the forced-command script
if [ -f "$ENTRY" ]; then act "delete $ENTRY" rm -f "$ENTRY"; else say "ok    $ENTRY is already gone"; fi

# 3. SSH access for the deploy user (the admin runs deploy.sh with sudo -u deploy instead)
if [ -f "$HARDEN" ] && grep -Eq '^AllowUsers .*[[:space:]]deploy([[:space:]]|$)' "$HARDEN"; then
  act "remove 'deploy' from AllowUsers in $HARDEN, test with sshd -t, reload ssh" bash -c '
    cp -p "$1" "$1.pre-retire-ci"
    sed -E "/^AllowUsers /s/[[:space:]]+deploy([[:space:]]|\$)/\1/" "$1.pre-retire-ci" > "$1"
    if [ -z "${ROOT_PREFIX:-}" ]; then
      if sshd -t; then systemctl reload ssh; else cp -p "$1.pre-retire-ci" "$1"; echo "sshd -t failed; restored $1" >&2; exit 1; fi
    fi' _ "$HARDEN"
else
  say "ok    AllowUsers in $HARDEN does not list deploy"
fi

[ "$apply" -eq 1 ] || say "Nothing was changed. Run again with --apply to make these changes."

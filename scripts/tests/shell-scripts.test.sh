#!/usr/bin/env bash
# Tests for the local check, pre-push hook and deploy scripts. They never touch the network, Docker or a server:
# each case runs the real scripts inside a throwaway git clone, with a stub check.sh and stub docker/ssh on PATH.
#   scripts/tests/shell-scripts.test.sh
set -uo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
PASS=0
FAIL=0

ok()   { PASS=$((PASS + 1)); printf '  ok   %s\n' "$1"; }
bad()  { FAIL=$((FAIL + 1)); printf '  FAIL %s\n' "$1"; [ -z "${2:-}" ] || printf '       %s\n' "$2"; }

# expect <name> <expected-exit: 0|nonzero> <expected-output-fragment> -- <command...>
expect() {
  local name="$1" want="$2" frag="$3"; shift 4
  local out code
  out="$("$@" 2>&1)"; code=$?
  if [ "$want" = 0 ] && [ "$code" -ne 0 ]; then bad "$name" "exit $code: $out"; return; fi
  if [ "$want" != 0 ] && [ "$code" -eq 0 ]; then bad "$name" "expected a failure, got success: $out"; return; fi
  case "$out" in *"$frag"*) ok "$name" ;; *) bad "$name" "output lacks '$frag': $out" ;; esac
}

# A bare origin and a clone holding the real scripts, with a check.sh stub that records that it ran.
new_clone() {
  local dir="$WORK/$1"
  mkdir -p "$dir"
  git init -q --bare -b main "$dir/origin.git"
  git clone -q "$dir/origin.git" "$dir/repo" 2>/dev/null
  (
    cd "$dir/repo"
    git config user.email t@example.com && git config user.name t
    mkdir -p scripts deploy .githooks choco-track
    cp "$REPO/deploy/local-deploy.sh" deploy/
    cp "$REPO/.githooks/pre-push" .githooks/
    printf '#!/usr/bin/env bash\necho CHECK-RAN >> "%s/check.log"\nexit "${STUB_CHECK_EXIT:-0}"\n' "$dir" > scripts/check.sh
    chmod +x scripts/check.sh deploy/local-deploy.sh .githooks/pre-push
    echo hello > choco-track/Dockerfile
    git add -A && git commit -q -m init && git push -q origin main 2>/dev/null
  )
  echo "$dir"
}

KEYFILE="$WORK/deploy_key"; : > "$KEYFILE"; chmod 600 "$KEYFILE"
ENVVARS=(DROPLET_HOST=203.0.113.9 DROPLET_DEPLOY_KEY="$KEYFILE")
run_deploy() { (cd "$1/repo" && shift && env "${ENVVARS[@]}" "$@"); }

echo "local-deploy.sh"
for f in "$REPO/deploy/local-deploy.sh" "$REPO/scripts/check.sh" "$REPO/.githooks/pre-push"; do
  [ -x "$f" ] && ok "executable: ${f#"$REPO"/}" || bad "executable: ${f#"$REPO"/}"
done

d="$(new_clone clean)"
expect "dry run on a clean main passes the guards and runs the checks" 0 "Dry run" -- \
  run_deploy "$d" deploy/local-deploy.sh --dry-run
[ -f "$d/check.log" ] && ok "dry run ran check.sh" || bad "dry run ran check.sh"

d="$(new_clone dirty)"; echo x >> "$d/repo/choco-track/Dockerfile"
expect "refuses a dirty working tree" nonzero "not clean" -- run_deploy "$d" deploy/local-deploy.sh --dry-run

d="$(new_clone untracked)"; echo x > "$d/repo/stray.txt"
expect "refuses an untracked file" nonzero "not clean" -- run_deploy "$d" deploy/local-deploy.sh --dry-run

d="$(new_clone branch)"; git -C "$d/repo" checkout -q -b feature
expect "refuses any branch but main" nonzero "must be on main" -- run_deploy "$d" deploy/local-deploy.sh --dry-run

d="$(new_clone ahead)"; echo y >> "$d/repo/choco-track/Dockerfile"; git -C "$d/repo" commit -q -am local
expect "refuses a main that is ahead of origin" nonzero "origin/main" -- run_deploy "$d" deploy/local-deploy.sh --dry-run

d="$(new_clone behind)"
git clone -q "$d/origin.git" "$d/other" 2>/dev/null
(cd "$d/other" && git config user.email t@example.com && git config user.name t && echo z >> choco-track/Dockerfile && git commit -q -am remote && git push -q origin main 2>/dev/null)
expect "refuses a main that is behind origin" nonzero "origin/main" -- run_deploy "$d" deploy/local-deploy.sh --dry-run

d="$(new_clone nohost)"
expect "requires DROPLET_HOST" nonzero "DROPLET_HOST" -- \
  bash -c 'cd "$1/repo" && env -u DROPLET_HOST DROPLET_DEPLOY_KEY="$2" deploy/local-deploy.sh --dry-run' _ "$d" "$KEYFILE"
expect "rejects a host that looks like an ssh option" nonzero "DROPLET_HOST" -- \
  bash -c 'cd "$1/repo" && DROPLET_HOST=-oProxyCommand=x DROPLET_DEPLOY_KEY="$2" deploy/local-deploy.sh --dry-run' _ "$d" "$KEYFILE"
expect "refuses a missing deploy key" nonzero "deploy key" -- \
  bash -c 'cd "$1/repo" && DROPLET_HOST=203.0.113.9 DROPLET_DEPLOY_KEY="$1/nokey" deploy/local-deploy.sh --dry-run' _ "$d"
open_key="$WORK/open_key"; : > "$open_key"; chmod 644 "$open_key"
expect "refuses a deploy key others can read" nonzero "permissions" -- \
  bash -c 'cd "$1/repo" && DROPLET_HOST=203.0.113.9 DROPLET_DEPLOY_KEY="$2" deploy/local-deploy.sh --dry-run' _ "$d" "$open_key"
expect "rejects unknown arguments" nonzero "usage" -- run_deploy "$d" deploy/local-deploy.sh --no-push-check

d="$(new_clone failcheck)"
expect "a failing check stops the deploy" nonzero "check" -- \
  run_deploy "$d" env STUB_CHECK_EXIT=1 deploy/local-deploy.sh --dry-run

echo "pre-push hook"
d="$(new_clone hook)"
expect "runs the checks on a normal push" 0 "" -- bash -c 'cd "$1/repo" && printf "refs/heads/x abc refs/heads/x def\n" | .githooks/pre-push origin url' _ "$d"
[ -f "$d/check.log" ] && ok "hook ran check.sh" || bad "hook ran check.sh"
expect "blocks the push when the checks fail" nonzero "" -- \
  bash -c 'cd "$1/repo" && printf "refs/heads/x abc refs/heads/x def\n" | STUB_CHECK_EXIT=1 .githooks/pre-push origin url' _ "$d"
d="$(new_clone hookdel)"
expect "skips the checks when only deleting a branch" 0 "" -- \
  bash -c 'cd "$1/repo" && printf "(delete) 0000000000000000000000000000000000000000 refs/heads/x def\n" | .githooks/pre-push origin url' _ "$d"
[ ! -f "$d/check.log" ] && ok "delete push did not run check.sh" || bad "delete push did not run check.sh"

echo "deploy-entry.sh (the deploy key's forced command)"
ENTRY_DIR="$WORK/entry"; mkdir -p "$ENTRY_DIR"
sed "s#/usr/local/lib/chocotrack/deploy.sh#$ENTRY_DIR/fake-deploy.sh#" "$REPO/deploy/droplet/deploy-entry.sh" > "$ENTRY_DIR/deploy-entry.sh"
printf '#!/usr/bin/env bash\necho "RAN $*"\n' > "$ENTRY_DIR/fake-deploy.sh"; chmod +x "$ENTRY_DIR/"*.sh
SHA40=0123456789abcdef0123456789abcdef01234567
DIG="sha256:$(printf 'ab%.0s' $(seq 32))"
entry() { env SSH_ORIGINAL_COMMAND="$1" bash "$ENTRY_DIR/deploy-entry.sh"; }
expect "accepts: deploy <sha> <digest>" 0 "RAN $SHA40 $DIG" -- entry "deploy $SHA40 $DIG"
expect "denies an empty command (an interactive shell)" nonzero "denied" -- entry ""
expect "denies any other command" nonzero "denied" -- entry "cat /opt/chocotrack/.env"
expect "denies a short sha" nonzero "denied" -- entry "deploy abc123 $DIG"
expect "denies a bad digest" nonzero "denied" -- entry "deploy $SHA40 sha256:zz"
expect "denies trailing commands" nonzero "denied" -- entry "deploy $SHA40 $DIG; id"
expect "denies a rollback form with no digest" nonzero "denied" -- entry "deploy $SHA40"
[ -x "$REPO/deploy/droplet/deploy-entry.sh" ] && ok "executable: deploy-entry.sh" || bad "executable: deploy-entry.sh"

echo "install-deploy-key.sh (runs on the Droplet)"
IK="$REPO/deploy/droplet/install-deploy-key.sh"
KEY='ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIJ8mTestKeyTestKeyTestKeyTestKeyTestKeyTestKe1'
fake_host() {
  local r="$WORK/$1"
  mkdir -p "$r/home/deploy" "$r/usr/local/lib/chocotrack" "$r/etc/ssh/sshd_config.d"
  echo '#!/bin/sh' > "$r/usr/local/lib/chocotrack/deploy-entry.sh"
  printf 'PasswordAuthentication no\nAllowUsers tigfox\n' > "$r/etc/ssh/sshd_config.d/00-hardening.conf"
  echo "$r"
}
r="$(fake_host ik-dry)"
expect "default run only reports" 0 "WOULD" -- env ROOT_PREFIX="$r" "$IK" "$KEY"
[ ! -e "$r/home/deploy/.ssh" ] && grep -q '^AllowUsers tigfox$' "$r/etc/ssh/sshd_config.d/00-hardening.conf" && ok "dry run changed nothing" || bad "dry run changed nothing"
r="$(fake_host ik-apply)"
expect "--apply succeeds" 0 "DO" -- env ROOT_PREFIX="$r" "$IK" --apply "$KEY"
AK="$r/home/deploy/.ssh/authorized_keys"
[ "$(cat "$AK")" = "restrict,command=\"/usr/local/lib/chocotrack/deploy-entry.sh\" $KEY" ] && ok "key installed with its restriction" || bad "key installed with its restriction" "$(cat "$AK" 2>&1)"
[ "$(stat -f %Lp "$AK" 2>/dev/null || stat -c %a "$AK")" = 600 ] && ok "authorized_keys is mode 600" || bad "authorized_keys is mode 600"
[ "$(grep '^AllowUsers' "$r/etc/ssh/sshd_config.d/00-hardening.conf")" = "AllowUsers tigfox deploy" ] && ok "deploy added to AllowUsers" || bad "deploy added to AllowUsers"
expect "second --apply changes nothing" 0 "ok" -- env ROOT_PREFIX="$r" "$IK" --apply "$KEY"
[ "$(grep -c deploy-entry "$AK")" = 1 ] && [ "$(grep -c '^AllowUsers.*deploy' "$r/etc/ssh/sshd_config.d/00-hardening.conf")" = 1 ] && ok "no duplicates after a second run" || bad "no duplicates after a second run"
expect "refuses a key with shell characters" nonzero "public key" -- env ROOT_PREFIX="$r" "$IK" --apply 'ssh-ed25519 AAAA";id;"'
expect "refuses a non-ed25519 key" nonzero "public key" -- env ROOT_PREFIX="$r" "$IK" --apply 'ssh-rsa AAAAB3NzaC1yc2E'
expect "refuses to run when deploy-entry.sh is not installed" nonzero "deploy-entry.sh" -- \
  bash -c 'r="$1"; rm "$r/usr/local/lib/chocotrack/deploy-entry.sh"; env ROOT_PREFIX="$r" "$2" --apply "$3"' _ "$r" "$IK" "$KEY"
[ -x "$IK" ] && ok "executable: install-deploy-key.sh" || bad "executable: install-deploy-key.sh"

echo "setup-deploy-key.sh (runs on the Mac)"
SD="$REPO/deploy/setup-deploy-key.sh"
expect "requires DROPLET_HOST" nonzero "DROPLET_HOST" -- env -u DROPLET_HOST DROPLET_ADMIN_USER=tigfox "$SD"
expect "requires DROPLET_ADMIN_USER" nonzero "DROPLET_ADMIN_USER" -- env -u DROPLET_ADMIN_USER DROPLET_HOST=203.0.113.9 "$SD"
expect "rejects an admin user with shell characters" nonzero "DROPLET_ADMIN_USER" -- env DROPLET_HOST=203.0.113.9 DROPLET_ADMIN_USER='a;b' "$SD"
GENKEY="$WORK/gen/chocotrack_deploy"
expect "--generate-only creates an ed25519 key pair" 0 "Created" -- env DROPLET_DEPLOY_KEY="$GENKEY" "$SD" --generate-only
[ -f "$GENKEY.pub" ] && [ "$(stat -f %Lp "$GENKEY" 2>/dev/null || stat -c %a "$GENKEY")" = 600 ] && head -c 11 "$GENKEY.pub" | grep -q ssh-ed25519 && ok "key pair is ed25519 and private key is mode 600" || bad "key pair is ed25519 and private key is mode 600"
before="$(cat "$GENKEY")"
expect "--generate-only keeps an existing key" 0 "already exists" -- env DROPLET_DEPLOY_KEY="$GENKEY" "$SD" --generate-only
[ "$before" = "$(cat "$GENKEY")" ] && ok "existing private key untouched" || bad "existing private key untouched"
[ -x "$SD" ] && ok "executable: setup-deploy-key.sh" || bad "executable: setup-deploy-key.sh"

printf '\n%d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]

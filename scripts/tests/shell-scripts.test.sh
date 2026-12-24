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

ENVVARS=(DROPLET_HOST=203.0.113.9 DROPLET_ADMIN_USER=admin)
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
  bash -c 'cd "$1/repo" && env -u DROPLET_HOST DROPLET_ADMIN_USER=admin deploy/local-deploy.sh --dry-run' _ "$d"
expect "requires DROPLET_ADMIN_USER" nonzero "DROPLET_ADMIN_USER" -- \
  bash -c 'cd "$1/repo" && env -u DROPLET_ADMIN_USER DROPLET_HOST=203.0.113.9 deploy/local-deploy.sh --dry-run' _ "$d"
expect "rejects a host that looks like an ssh option" nonzero "DROPLET_HOST" -- \
  bash -c 'cd "$1/repo" && DROPLET_HOST=-oProxyCommand=x DROPLET_ADMIN_USER=admin deploy/local-deploy.sh --dry-run' _ "$d"
expect "rejects an admin user with shell characters" nonzero "DROPLET_ADMIN_USER" -- \
  bash -c 'cd "$1/repo" && DROPLET_HOST=203.0.113.9 DROPLET_ADMIN_USER="a;b" deploy/local-deploy.sh --dry-run' _ "$d"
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

echo "retire-ci.sh"
RC="$REPO/deploy/droplet/retire-ci.sh"
fake_droplet() {
  local r="$WORK/$1"
  mkdir -p "$r/home/deploy/.ssh" "$r/usr/local/lib/chocotrack" "$r/etc/ssh/sshd_config.d"
  printf 'ssh-ed25519 AAAAother admin-laptop\nrestrict,command="/usr/local/lib/chocotrack/ci-entry.sh" ssh-ed25519 AAAAci github-actions\n' > "$r/home/deploy/.ssh/authorized_keys"
  chmod 600 "$r/home/deploy/.ssh/authorized_keys"
  echo '#!/bin/sh' > "$r/usr/local/lib/chocotrack/ci-entry.sh"; echo '#!/bin/sh' > "$r/usr/local/lib/chocotrack/deploy.sh"
  printf 'PasswordAuthentication no\nAllowUsers eric deploy\n' > "$r/etc/ssh/sshd_config.d/00-hardening.conf"
  echo "$r"
}
r="$(fake_droplet rc-dry)"
expect "default run only reports" 0 "WOULD" -- env ROOT_PREFIX="$r" "$RC"
[ -f "$r/usr/local/lib/chocotrack/ci-entry.sh" ] && grep -q ci-entry "$r/home/deploy/.ssh/authorized_keys" \
  && grep -q 'eric deploy' "$r/etc/ssh/sshd_config.d/00-hardening.conf" && ok "dry run changed nothing" || bad "dry run changed nothing"
r="$(fake_droplet rc-apply)"
expect "--apply succeeds" 0 "DO" -- env ROOT_PREFIX="$r" "$RC" --apply
grep -q ci-entry "$r/home/deploy/.ssh/authorized_keys" && bad "CI key line removed" || ok "CI key line removed"
grep -q 'admin-laptop' "$r/home/deploy/.ssh/authorized_keys" && ok "other keys kept" || bad "other keys kept"
[ ! -e "$r/usr/local/lib/chocotrack/ci-entry.sh" ] && ok "ci-entry.sh deleted" || bad "ci-entry.sh deleted"
[ -f "$r/usr/local/lib/chocotrack/deploy.sh" ] && ok "deploy.sh kept" || bad "deploy.sh kept"
[ "$(grep '^AllowUsers' "$r/etc/ssh/sshd_config.d/00-hardening.conf")" = "AllowUsers eric" ] && ok "deploy removed from AllowUsers" || bad "deploy removed from AllowUsers" "$(cat "$r/etc/ssh/sshd_config.d/00-hardening.conf")"
[ -f "$r/home/deploy/.ssh/authorized_keys.pre-retire-ci" ] && [ -f "$r/etc/ssh/sshd_config.d/00-hardening.conf.pre-retire-ci" ] && ok "backups written" || bad "backups written"
expect "second --apply is a no-op" 0 "ok" -- env ROOT_PREFIX="$r" "$RC" --apply
expect "rejects unknown arguments" nonzero "usage" -- env ROOT_PREFIX="$r" "$RC" --force
[ -x "$RC" ] && ok "executable: retire-ci.sh" || bad "executable: retire-ci.sh"

printf '\n%d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]

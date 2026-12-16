import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { capturePermissions, restorePermissions } from '../../deploy/preserve-permissions.mjs';

test('upgrade restores existing modes, protects dumps and secrets, and only adds owner execute for scripts', context => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-permissions-'));
  const root = path.join(temp, 'hub');
  fs.mkdirSync(root);
  context.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const modes = new Map([[root, 0o777]]);
  for (const [name, mode] of [['app.js', 0o777], ['notes.txt', 0o640], ['upgrade.sh', 0o660], ['.env', 0o777], ['tls.key', 0o777], ['manual.dump', 0o777]]) {
    const file = path.join(root, name);
    fs.writeFileSync(file, '');
    modes.set(file, mode);
  }
  fs.mkdirSync(path.join(root, '.git'));
  const realStat = fs.lstatSync;
  context.mock.method(fs, 'lstatSync', file => {
    const stat = realStat(file);
    stat.mode = (stat.mode & ~0o7777) | (modes.get(file) ?? 0o644);
    return stat;
  });
  context.mock.method(fs, 'chmodSync', (file, mode) => modes.set(file, mode));
  const snapshot = path.join(temp, 'permissions.json');
  capturePermissions(root, snapshot);
  assert.ok(!JSON.parse(fs.readFileSync(snapshot, 'utf8')).some(([file]) => file.startsWith('.git')));
  for (const file of modes.keys()) modes.set(file, 0o644);
  fs.writeFileSync(path.join(root, 'new.js'), '');
  fs.writeFileSync(path.join(root, 'new.key'), '');
  fs.writeFileSync(path.join(root, 'new.dump'), '');
  restorePermissions(root, snapshot);
  assert.equal(modes.get(root), 0o755);
  assert.equal(modes.get(path.join(root, 'app.js')), 0o755);
  assert.equal(modes.get(path.join(root, 'notes.txt')), 0o640);
  assert.equal(modes.get(path.join(root, 'upgrade.sh')), 0o740);
  for (const name of ['.env', 'tls.key', 'new.key', 'manual.dump', 'new.dump']) assert.equal(modes.get(path.join(root, name)), 0o600);
  assert.equal(modes.has(path.join(root, 'new.js')), false);
  for (const mode of modes.values()) {
    assert.equal(mode & 0o022, 0, 'application files and directories must not be group/world writable');
    assert.equal(mode & 0o6000, 0, 'application files and directories must not retain setuid/setgid bits');
  }
});

test('permission restoration rejects paths outside the install directory', context => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-permissions-'));
  context.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const root = path.join(temp, 'hub');
  fs.mkdirSync(root);
  const snapshot = path.join(temp, 'permissions.json');
  fs.writeFileSync(snapshot, JSON.stringify([['..', 0o777]]));
  assert.throws(() => restorePermissions(root, snapshot), /outside the install directory/);
});

test('upgrade does not change files through a directory replaced by an external symlink', context => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-permissions-'));
  context.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const root = path.join(temp, 'hub');
  const outside = path.join(temp, 'outside');
  fs.mkdirSync(root);
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, 'app.js'), '');
  fs.symlinkSync(outside, path.join(root, 'linked'), 'junction');
  const snapshot = path.join(temp, 'permissions.json');
  fs.writeFileSync(snapshot, JSON.stringify([[path.join('linked', 'app.js'), 0o777]]));
  const changed = [];
  context.mock.method(fs, 'chmodSync', file => changed.push(file));
  restorePermissions(root, snapshot);
  assert.deepEqual(changed, []);
});

const bash = process.platform === 'win32' ? 'C:\\Program Files\\Git\\bin\\bash.exe' : 'bash';
const hasBash = spawnSync(bash, ['--version']).status === 0;
const syncScript = fs.readFileSync(new URL('../../deploy/sync.sh', import.meta.url), 'utf8');
const configFunctions = syncScript.slice(syncScript.indexOf('sync_psql()'), syncScript.indexOf('cleanup_release_pull_state()'));
const pullFunctionStart = syncScript.indexOf('pull_latest_code() {');
const pullFunctionEnd = syncScript.indexOf('\n}\n', pullFunctionStart) + 3;
const pullFunction = syncScript.slice(pullFunctionStart, pullFunctionEnd);
const syncPreparationStart = syncScript.indexOf('prepare_sync_code() {');
const syncPullEnd = syncScript.indexOf('\n}\n', syncScript.indexOf('pull_sync_code() {')) + 3;
const syncCodeFunctions = syncScript.slice(syncPreparationStart, syncPullEnd);

test('offline sync keeps manually copied files and skips Git operations', { skip: !hasBash }, () => {
  const result = spawnSync(bash, ['-c', `
set -euo pipefail
info() { echo "$*"; }
git() { echo "unexpected git call" >&2; return 1; }
pull_latest_code() { echo "unexpected fetch" >&2; return 1; }
OFFLINE_MODE=true
GIT_BRANCH=main
${syncCodeFunctions}
prepare_sync_code "test auto-stash"
pull_sync_code
`], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Offline mode: using current working-tree files/);
  assert.doesNotMatch(result.stderr, /unexpected (git call|fetch)/);
});

test('upgrade fast-forwards to the fetched branch and receives newly committed files', { skip: !hasBash }, context => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-upgrade-pull-'));
  context.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const script = `
set -euo pipefail
fail() { echo "[FAIL] $*" >&2; exit 1; }
ok() { echo "[ OK ] $*"; }
${pullFunction}
root="$1"
git init --bare "$root/remote.git" >/dev/null
git init "$root/seed" >/dev/null
git -C "$root/seed" checkout -b main >/dev/null 2>&1
git -C "$root/seed" config user.name "Upgrade test"
git -C "$root/seed" config user.email "upgrade@example.invalid"
mkdir -p "$root/seed/scripts"
printf 'base\\n' > "$root/seed/scripts/backup.dump"
git -C "$root/seed" add scripts/backup.dump
git -C "$root/seed" commit -m base >/dev/null
git -C "$root/seed" remote add origin "$root/remote.git"
git -C "$root/seed" push -u origin main >/dev/null 2>&1
git clone -b main "$root/remote.git" "$root/install" >/dev/null 2>&1
git clone -b main "$root/remote.git" "$root/writer" >/dev/null 2>&1
git -C "$root/writer" config user.name "Upgrade test"
git -C "$root/writer" config user.email "upgrade@example.invalid"
printf 'PGDMP new baseline\\n' > "$root/writer/scripts/hcl-hub-manual-admin-v13-20261215-205154.dump"
git -C "$root/writer" add scripts/hcl-hub-manual-admin-v13-20261215-205154.dump
git -C "$root/writer" commit -m 'add new manual database dump' >/dev/null
git -C "$root/writer" push origin main >/dev/null 2>&1
cd "$root/install"
pull_latest_code main
test -s scripts/hcl-hub-manual-admin-v13-20261215-205154.dump
test "$(git rev-parse HEAD)" = "$(git -C "$root/writer" rev-parse HEAD)"
`;
  const result = spawnSync(bash, ['-c', script, 'bash', temp], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Code updated from origin\/main/);
});

test('upgrade stops instead of rebuilding stale code when fetching fails', { skip: !hasBash }, context => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-upgrade-fetch-failure-'));
  context.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const result = spawnSync(bash, ['-c', `
set -euo pipefail
fail() { echo "[FAIL] $*" >&2; exit 1; }
ok() { :; }
${pullFunction}
git init --bare "$1/remote.git" >/dev/null
git init "$1/install" >/dev/null
git -C "$1/install" remote add origin "$1/missing.git"
cd "$1/install"
pull_latest_code main
echo stale-build-should-not-run
`, 'bash', temp], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /git fetch failed for branch main/);
  assert.doesNotMatch(result.stdout, /stale-build-should-not-run/);
});

test('upgrade restores captured AI configuration unchanged and removes its temporary snapshot', { skip: !hasBash }, () => {
  const result = spawnSync(bash, ['-c', `
set -euo pipefail
fail() { echo "$*" >&2; exit 1; }
ok() { :; }
${configFunctions}
trap '[ -z "\${AI_CONFIG_SNAPSHOT:-}" ] || rm -f "$AI_CONFIG_SNAPSHOT"' EXIT
EXPECTED='INSERT INTO "Setting" (id, key, value) VALUES ('"'"'ai-id'"'"', '"'"'ai.provider'"'"', '"'"'{"endpoint":"http://hclswl2learninghub:11434"}'"'"') ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;'
sync_psql() {
  if [ "$#" -gt 0 ]; then printf '%s\\n' "$EXPECTED"; else RECEIVED="$(cat)"; fi
}
capture_ai_config
CAPTURED="$AI_CONFIG_SNAPSHOT"
restore_ai_config
[ "$RECEIVED" = "$EXPECTED" ]
[ ! -e "$CAPTURED" ]
`], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});

test('upgrade aborts before restore if AI configuration capture fails', { skip: !hasBash }, () => {
  const result = spawnSync(bash, ['-c', `
set -euo pipefail
fail() { echo "$*" >&2; exit 1; }
${configFunctions}
trap '[ -z "\${AI_CONFIG_SNAPSHOT:-}" ] || rm -f "$AI_CONFIG_SNAPSHOT"' EXIT
sync_psql() { return 2; }
capture_ai_config
echo restore-would-run
`], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /database restore aborted/);
  assert.doesNotMatch(result.stdout, /restore-would-run/);
});

test('upgrade retains recovery SQL and reports failure when AI configuration cannot be reapplied', { skip: !hasBash }, () => {
  const result = spawnSync(bash, ['-c', `
set -euo pipefail
fail() { echo "$*" >&2; exit 1; }
${configFunctions}
AI_CONFIG_SNAPSHOT="$(mktemp)"
printf '%s\\n' 'recovery SQL' > "$AI_CONFIG_SNAPSHOT"
trap '[ -s "$AI_CONFIG_SNAPSHOT" ] && echo snapshot-retained; rm -f "$AI_CONFIG_SNAPSHOT"' EXIT
sync_psql() { return 2; }
restore_ai_config
echo upgrade-would-continue
`], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Cannot restore AI provider configuration/);
  assert.match(result.stdout, /snapshot-retained/);
  assert.doesNotMatch(result.stdout, /upgrade-would-continue/);
});

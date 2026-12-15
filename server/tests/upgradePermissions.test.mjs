import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { capturePermissions, restorePermissions } from '../../deploy/preserve-permissions.mjs';

test('upgrade restores existing modes, restricts secrets, and only adds owner execute for scripts', context => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-permissions-'));
  const root = path.join(temp, 'hub');
  fs.mkdirSync(root);
  context.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const modes = new Map([[root, 0o777]]);
  for (const [name, mode] of [['app.js', 0o777], ['notes.txt', 0o640], ['upgrade.sh', 0o660], ['.env', 0o777], ['tls.key', 0o777]]) {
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
  restorePermissions(root, snapshot);
  assert.equal(modes.get(root), 0o777);
  assert.equal(modes.get(path.join(root, 'app.js')), 0o777);
  assert.equal(modes.get(path.join(root, 'notes.txt')), 0o640);
  assert.equal(modes.get(path.join(root, 'upgrade.sh')), 0o760);
  for (const name of ['.env', 'tls.key', 'new.key']) assert.equal(modes.get(path.join(root, name)), 0o600);
  assert.equal(modes.has(path.join(root, 'new.js')), false);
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

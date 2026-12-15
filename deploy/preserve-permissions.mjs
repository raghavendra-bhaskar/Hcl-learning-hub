import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function walk(root, visit) {
  const stat = fs.lstatSync(root);
  if (stat.isSymbolicLink()) return;
  visit(root, stat);
  if (!stat.isDirectory()) return;
  for (const entry of fs.readdirSync(root)) {
    if (entry !== '.git') walk(path.join(root, entry), visit);
  }
}

function isSecret(file) {
  const name = path.basename(file);
  return name === '.env' || name.startsWith('.env.') || name === 'hub.env'
    || name === '.hub-token' || name === '.deploy-credentials' || name.endsWith('.key')
    || name.toLowerCase().endsWith('.dump');
}

function safeMode(mode) {
  return mode & 0o1755;
}

export function capturePermissions(root, snapshot) {
  const entries = [];
  walk(root, (file, stat) => {
    entries.push([path.relative(root, file), stat.mode & 0o7777]);
  });
  fs.writeFileSync(snapshot, JSON.stringify(entries), { mode: 0o600 });
}

export function restorePermissions(root, snapshot) {
  const realRoot = fs.realpathSync(root);
  const entries = JSON.parse(fs.readFileSync(snapshot, 'utf8'));
  for (const [relative, mode] of entries) {
    const file = path.resolve(root, relative);
    if (file !== root && !file.startsWith(root + path.sep)) throw new Error('Permission snapshot path is outside the install directory');
    if (!fs.existsSync(file)) continue;
    const realFile = fs.realpathSync(file);
    if (realFile !== realRoot && !realFile.startsWith(realRoot + path.sep)) continue;
    const stat = fs.lstatSync(file);
    if (stat.isSymbolicLink()) continue;
    const targetMode = stat.isFile() && isSecret(file) ? 0o600 : safeMode(mode);
    if ((stat.mode & 0o7777) !== targetMode) fs.chmodSync(file, targetMode);
  }
  walk(root, (file, stat) => {
    if (!stat.isFile()) return;
    const mode = stat.mode & 0o7777;
    const targetMode = isSecret(file) ? 0o600 : file.endsWith('.sh') ? safeMode(mode) | 0o100 : safeMode(mode);
    if (mode !== targetMode) fs.chmodSync(file, targetMode);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [action, root, snapshot] = process.argv.slice(2);
  if (!['capture', 'restore'].includes(action) || !root || !snapshot) {
    throw new Error('Usage: node deploy/preserve-permissions.mjs <capture|restore> <install-directory> <snapshot>');
  }
  if (action === 'capture') capturePermissions(path.resolve(root), snapshot);
  else restorePermissions(path.resolve(root), snapshot);
}

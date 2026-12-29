// Home-network game: this computer serves the game and the match server to everyone on the same Wi-Fi or cable.
//   npm run lan            (or double-click play-lan.bat)
//   npm run lan -- --no-open   do not open the browser
// Builds the game first when it is missing or older than the source. No internet or accounts needed.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { networkInterfaces } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const WEB = 3000;
const GAME = 3001;
const next = join(root, 'node_modules/next/dist/bin/next');
const tsx = join(root, 'node_modules/tsx/dist/cli.mjs');
const fail = (msg) => { console.error(`\n${msg}\n`); process.exit(1); };
if (!existsSync(next) || !existsSync(tsx)) fail('Run "npm install" once in this folder, then try again.');

/** Addresses other computers can reach, real network cards before virtual ones. */
function addresses() {
  const virtual = /vethernet|wsl|virtualbox|vmware|hyper-v|docker|tailscale|zerotier|vpn|loopback/i;
  return Object.entries(networkInterfaces())
    .flatMap(([name, list]) => (list ?? []).filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')).map((a) => ({ ip: a.address, bad: virtual.test(name) })))
    .sort((a, b) => a.bad - b.bad || b.ip.startsWith('192.168.') - a.ip.startsWith('192.168.'))
    .map((a) => a.ip);
}

const free = (port) => new Promise((done) => {
  const s = createServer().once('error', () => done(false)).once('listening', () => s.close(() => done(true)));
  s.listen(port, '0.0.0.0');
});

function newest(path) {
  const st = statSync(path);
  return st.isDirectory() ? Math.max(0, ...readdirSync(path).map((f) => newest(join(path, f)))) : st.mtimeMs;
}
function buildIsFresh() {
  const id = join(root, '.next/BUILD_ID');
  return existsSync(id) && statSync(id).mtimeMs > Math.max(...['src', 'public', 'package.json', 'next.config.ts'].map((p) => join(root, p)).filter(existsSync).map(newest));
}

for (const port of [WEB, GAME]) {
  if (!(await free(port))) fail(`Port ${port} is already in use. Close the other copy of the game (or "npm run dev") and try again.`);
}
if (!buildIsFresh()) {
  console.log('Preparing the game. This is only needed after a change and can take a few minutes...');
  // OneDrive turns finished build folders into links that Next.js cannot delete; the build makes them again.
  const old = join(root, '.next', 'static');
  if (process.platform === 'win32' && existsSync(old)) spawnSync('cmd', ['/d', '/s', '/c', `"rmdir /s /q "${old}""`], { windowsVerbatimArguments: true, stdio: 'ignore' });
  if (spawnSync(process.execPath, [next, 'build'], { cwd: root, stdio: 'inherit' }).status !== 0) fail('The game could not be built. The message above says why.');
}

const ips = addresses();
const url = `http://${ips[0] ?? 'localhost'}:${WEB}`;
const procs = [
  spawn(process.execPath, [next, 'start', '-H', '0.0.0.0', '-p', String(WEB)], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] }),
  spawn(process.execPath, [tsx, '--env-file-if-exists=.env.local', 'server/index.ts'], {
    cwd: root, stdio: ['ignore', 'ignore', 'inherit'],
    // A home network has room for 60 updates a second, which shows the others sooner.
    env: { ...process.env, PORT: String(GAME), ALLOW_GUESTS: 'true', ALLOWED_ORIGINS: '', LAN_URL: url, SNAPSHOT_HZ: '60' },
  }),
];
let stopping = false;
const stop = (code = 0) => { if (stopping) return; stopping = true; for (const p of procs) p.kill(); process.exit(code); };
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
for (const p of procs) p.on('exit', () => { if (!stopping) { console.error('The game stopped unexpectedly.'); stop(1); } });

const up = async (u) => { try { return (await fetch(u)).ok; } catch { return false; } };
for (let i = 0; !(await up(`http://127.0.0.1:${WEB}/online`)) || !(await up(`http://127.0.0.1:${GAME}/healthz`)); i++) {
  if (i > 120) { console.error('The game did not start in time.'); stop(1); }
  await new Promise((r) => setTimeout(r, 500));
}
console.log(`
  STIKABOOM is running on your network.

  Everyone (this computer too) opens:   ${url}/online
${ips.slice(1).map((ip) => `  If that does not open, try:           http://${ip}:${WEB}/online\n`).join('')}
  If Windows asks about the firewall, choose "Allow" for private networks.
  Keep this window open while you play. Press Ctrl+C to stop.
`);
if (!process.argv.includes('--no-open')) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', `${url}/online`]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [`${url}/online`]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

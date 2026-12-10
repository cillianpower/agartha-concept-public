// the local bridge (2026-12-09, round 1: liveable). a small process on the mac that gives the desktop real things over
// a websocket: a pty (the owner's shell) for the terminal, the home folder for files and the editor, the mac's state
// for the bar and the control centre, and (bridge/web.mjs) real web for the browser.
//
// IT TYPES INTO THE MAC. so:
// - it listens on 127.0.0.1 only. the dev server is on the network for phones (vite's network url); the bridge is not.
// - every socket must come from the dev server's own page (the origin header) and say hello with a token within two
//   seconds. the token is made fresh each start and handed out by the dev server at /__bridge, to loopback requests
//   that name localhost only (guard.mayHaveToken): a phone on the network url is refused, and falls back to the mock.
// - pictures are read over http with a second token that is good for nothing else, so the socket's token never sits
//   in a url. the web proxy is on another port with a third.
//
// the dev server starts it (vite.config.js); AGARTHA_BRIDGE=0 leaves it off. `node bridge/server.mjs` runs it alone and
// prints its ports, for the tests.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { sameToken, isLoopback, originAllowed } from './guard.mjs';
import * as files from './files.mjs';
import { watchSystem, setVolume, mediaAction, mediaArt } from './sys.mjs';
import { startWebProxy } from './web.mjs';

const require = createRequire(import.meta.url);

// node-pty's prebuilt helper loses its executable bit in npm's unpacking, and every spawn then fails
function loadPty() {
  try {
    const dir = path.dirname(require.resolve('node-pty/package.json'));
    const helper = path.join(dir, 'prebuilds', `${process.platform}-${process.arch}`, 'spawn-helper');
    if (fs.existsSync(helper)) fs.chmodSync(helper, 0o755);
    return require('node-pty');
  } catch (e) {
    console.warn(`bridge: no pty (${e.message}); the terminal stays the mock shell`);
    return null;
  }
}

// the shell's environment: the owner's, without what npm and vite added to this process
function shellEnv() {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^(npm_|VITE_|INIT_CWD$|NODE_ENV$|NODE$|COLOR$)/.test(k)) env[k] = v;
  return { ...env, TERM: 'xterm-256color', COLORTERM: 'truecolor', TERM_PROGRAM: 'agartha-concept' };
}

export async function startBridge({ devPort = () => 0, log = console.log } = {}) {
  const token = randomBytes(24).toString('hex');
  const fileToken = randomBytes(24).toString('hex');
  const webToken = randomBytes(16).toString('hex');
  const pty = loadPty();
  const web = startWebProxy({ token: webToken });
  const clients = new Set();
  let system = null;

  // ---- http: pictures only, for the viewer and files' thumbnails ----
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    const m = u.pathname.match(/^\/file\/([a-f0-9]+)$/);
    const p = u.searchParams.get('p');
    const type = p && files.IMAGE_TYPES[path.extname(p).slice(1).toLowerCase()];
    if (req.method !== 'GET' || !m || !sameToken(m[1], fileToken) || !type || !path.isAbsolute(p)) { res.writeHead(404); return res.end(); }
    const stream = fs.createReadStream(path.normalize(p));
    stream.on('error', () => { if (!res.headersSent) res.writeHead(404); res.end(); });
    stream.once('open', () => res.writeHead(200, { 'content-type': type, 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'cache-control': 'private, max-age=60' }));
    stream.pipe(res);
  });

  // ---- the socket ----
  const wss = new WebSocketServer({
    server, maxPayload: 8 * 1024 * 1024,
    verifyClient: ({ origin, req }) => isLoopback(req.socket.remoteAddress) && originAllowed(origin, devPort()),
  });
  wss.on('connection', (ws) => {
    let authed = false;
    const ptys = new Map();
    let nextPty = 1;
    const send = (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
    const watch = files.watcher((dir) => send({ ev: 'fs', dir }));
    const hello = setTimeout(() => { if (!authed) ws.close(4401, 'no hello'); }, 2000);

    const ops = {
      'pty.open'({ cols = 80, rows = 24, cwd }) {
        if (!pty) throw new Error('no pty on this machine');
        const shell = process.env.SHELL || '/bin/zsh';
        let dir = files.HOME;
        try { if (cwd && fs.statSync(cwd).isDirectory()) dir = cwd; } catch {}
        const id = nextPty++;
        const p = pty.spawn(shell, ['-l'], { name: 'xterm-256color', cols: Math.max(2, cols | 0), rows: Math.max(2, rows | 0), cwd: dir, env: shellEnv() });
        // output is gathered for a few ms, so a flood is a handful of messages rather than thousands
        let buf = '';
        let timer = null;
        p.onData((d) => { buf += d; timer ??= setTimeout(() => { send({ ev: 'pty', id, data: buf }); buf = ''; timer = null; }, 6); });
        p.onExit(({ exitCode }) => { clearTimeout(timer); if (buf) send({ ev: 'pty', id, data: buf }); ptys.delete(id); send({ ev: 'pty-exit', id, code: exitCode }); });
        ptys.set(id, p);
        return { pty: id, shell: path.basename(shell), pid: p.pid }; // not `id`: that is the request's
      },
      'pty.write'({ id, data }) { ptys.get(id)?.write(String(data)); },
      'pty.resize'({ id, cols, rows }) { try { ptys.get(id)?.resize(Math.max(2, cols | 0), Math.max(2, rows | 0)); } catch {} },
      'pty.close'({ id }) { try { ptys.get(id)?.kill(); } catch {} },
      async 'fs.list'({ path: p }) { const r = await files.list(p); watch.watch(r.path); return r; },
      'fs.stat': ({ path: p }) => files.stat(p),
      'fs.read': ({ path: p }) => files.read(p),
      'fs.write': ({ path: p, content }) => files.write(p, content),
      'fs.mkdir': ({ path: p, parents }) => files.mkdir(p, parents),
      'fs.mv': ({ from, to }) => files.move(from, to),
      'fs.cp': ({ from, to }) => files.copy(from, to),
      'fs.touch': ({ path: p }) => files.touch(p),
      'fs.rm': ({ path: p }) => files.remove(p),
      'sys.get': () => system?.state ?? null,
      async 'sys.volume'({ value }) { const ok = await setVolume(value); system?.refresh('volume'); return { ok }; },
      async 'sys.art'() { return { url: await mediaArt() }; },
      async 'sys.media'({ action }) { const ok = await mediaAction(action); setTimeout(() => system?.refresh('media'), 300); return { ok }; },
    };

    ws.on('message', async (raw) => {
      let m;
      try { m = JSON.parse(raw); } catch { return ws.close(4400, 'not json'); }
      if (!authed) {
        if (m.op !== 'hello' || !sameToken(m.token, token)) return ws.close(4401, 'bad token');
        authed = true;
        clearTimeout(hello);
        clients.add(send);
        system ??= watchSystem((state) => { for (const c of clients) c({ ev: 'sys', state }); });
        return send({ id: m.id, ok: true, home: files.HOME, user: os.userInfo().username, host: os.hostname().replace(/\.local$/, ''), platform: process.platform, pty: !!pty, sys: system.state });
      }
      const op = ops[m.op];
      if (!op) return send({ id: m.id, ok: false, error: `no such op: ${m.op}` });
      try { send({ id: m.id, ok: true, ...(await op(m) ?? {}) }); } catch (e) { send({ id: m.id, ok: false, error: e.message, code: e.code }); }
    });
    ws.on('close', () => {
      clearTimeout(hello);
      clients.delete(send);
      watch.close();
      for (const p of ptys.values()) { try { p.kill(); } catch {} }
      if (!clients.size && system) { system.stop(); system = null; }
    });
  });

  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const webPort = await web.ready;
  const port = server.address().port;
  log(`  bridge: 127.0.0.1:${port} (pty${pty ? '' : ' off'}, files, system) · web proxy :${webPort} · this machine only`);
  return {
    // what the page is told, by the dev server, when it may be (guard.mayHaveToken)
    info: () => ({ port, token, fileToken, webPort, webToken }),
    close() { system?.stop(); wss.clients.forEach((c) => c.terminate()); wss.close(); server.close(); web.close(); },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const b = await startBridge({ devPort: () => Number(process.env.DEV_PORT ?? 0) });
  console.log(JSON.stringify(b.info()));
}

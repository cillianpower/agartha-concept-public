import { defineConfig } from 'vite';
import { readdirSync, existsSync, writeFileSync, readFileSync, mkdirSync, appendFileSync, unlinkSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { execFile } from 'node:child_process';
import { startBridge } from './bridge/server.mjs';
import { mayHaveToken, isLoopback } from './bridge/guard.mjs';

const root = import.meta.dirname;
const concepts = readdirSync(join(root, 'concepts'), { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(root, 'concepts', d.name, 'index.html')))
  .map((d) => d.name);

// the review loop, as agartha's labs do it (experiments/glyph-lab, motion-lab): the page writes verdicts.json and
// notes.json beside the concept as you click, and "send feedback to claude" writes submitted.json, which the agent
// session watches. only these names, only inside an existing concept folder.
const REVIEW_FILES = new Set(['verdicts.json', 'notes.json', 'submitted.json']);
function review() {
  return {
    name: 'agartha-review',
    configureServer(server) {
      server.middlewares.use('/__review', (req, res) => {
        const [, concept, file] = (req.url ?? '').split('?')[0].split('/');
        if (!concepts.includes(concept) || !REVIEW_FILES.has(file)) {
          res.statusCode = 404;
          return res.end();
        }
        const path = join(root, 'concepts', concept, file);
        if (req.method === 'GET') {
          res.setHeader('content-type', 'application/json');
          return res.end(existsSync(path) ? readFileSync(path) : '{}');
        }
        if (req.method !== 'POST') {
          res.statusCode = 405;
          return res.end();
        }
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          try {
            writeFileSync(path, JSON.stringify(JSON.parse(body), null, 2) + '\n');
            res.end('{"ok":true}');
          } catch (e) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: String(e) }));
          }
        });
      });
    },
  };
}

// the local bridge (bridge/server.mjs): a real pty, the home folder, the mac's state and real web for the desktop. it
// listens on 127.0.0.1 only; this endpoint hands its token to the page, and only to a loopback request that names
// localhost. the network url vite prints for phones gets a 403 here, and the page falls back to the mock.
function bridge() {
  return {
    name: 'agartha-bridge',
    apply: 'serve',
    async configureServer(server) {
      if (process.env.AGARTHA_BRIDGE === '0') return;
      let running = null;
      try {
        running = await startBridge({ devPort: () => server.httpServer?.address()?.port ?? 0, log: (m) => server.config.logger.info(m) });
      } catch (e) {
        server.config.logger.warn(`  bridge: not started (${e.message}); the desktop runs on its mocks`);
      }
      server.httpServer?.once('close', () => running?.close());
      server.middlewares.use('/__bridge', (req, res) => {
        res.setHeader('cache-control', 'no-store');
        if (!running || !mayHaveToken(req)) { res.statusCode = 403; return res.end('{}'); }
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(running.info()));
      });
    },
  };
}

// the round's file (2026-12-09): notes dropped from inside the desktop with the note hotkey, each pinned to its moment
// (the state, a screenshot of the mac's screen), and the usage log beside it (surfaces opened, chords used, errors),
// so the next round reads the friction. concepts/<name>/round/: notes.md, usage.jsonl, shots/. git-ignored: it holds
// what was on the owner's screen.
function round() {
  const body = (req, limit = 512 * 1024) => new Promise((res, rej) => {
    let text = '';
    req.on('data', (c) => { text += c; if (text.length > limit) { rej(new Error('too large')); req.destroy(); } });
    req.on('end', () => res(text));
    req.on('error', rej);
  });
  const SHOT = /^shots\/[\w.-]+\.jpg$/;
  return {
    name: 'agartha-round',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__round', async (req, res) => {
        const [, concept, what] = (req.url ?? '').split('?')[0].split('/');
        if (!concepts.includes(concept) || req.method !== 'POST') { res.statusCode = 404; return res.end(); }
        const dir = join(root, 'concepts', concept, 'round');
        const json = (o) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
        try {
          mkdirSync(join(dir, 'shots'), { recursive: true });
          if (what === 'usage') {
            // one json object per line, as sent; the server stamps nothing, the page's clock is the mac's
            const lines = (await body(req)).split('\n').filter((l) => { try { return typeof JSON.parse(l) === 'object'; } catch { return false; } });
            if (lines.length) appendFileSync(join(dir, 'usage.jsonl'), lines.join('\n') + '\n');
            return json({ ok: true });
          }
          if (what === 'shot') {
            // the mac's screen, as it is now: only for this machine's own page
            if (!isLoopback(req.socket.remoteAddress) || process.platform !== 'darwin') return json({ shot: null, why: 'screenshots are taken on the mac only' });
            const name = `shots/${new Date().toISOString().replace(/[:.]/g, '-')}.jpg`;
            return execFile('screencapture', ['-x', '-t', 'jpg', join(dir, name)], { timeout: 5000 }, (err) => {
              json(err || !existsSync(join(dir, name)) ? { shot: null, why: 'screencapture failed: the terminal running the dev server needs screen recording permission' } : { shot: name });
            });
          }
          if (what === 'discard') {
            const { shot } = JSON.parse(await body(req));
            if (SHOT.test(shot ?? '') && existsSync(join(dir, shot))) unlinkSync(join(dir, shot));
            return json({ ok: true });
          }
          if (what === 'note') {
            const { text = '', state = {}, shot = null, at = new Date().toISOString() } = JSON.parse(await body(req));
            const safeShot = SHOT.test(shot ?? '') ? shot : null;
            const entry = [`## ${at}`, '', String(text).trim(), '', ...(safeShot ? [`![the screen](${safeShot})`, ''] : []),
              '```json', JSON.stringify(state, null, 1), '```', '', ''].join('\n');
            appendFileSync(join(dir, 'notes.md'), entry);
            return json({ ok: true });
          }
          res.statusCode = 404;
          res.end();
        } catch (e) {
          res.statusCode = 400;
          json({ error: String(e.message ?? e) });
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [review(), bridge(), round()],
  // reachable from a phone or ipad on the same network or the tailnet, for the small-screen views. vite refuses unknown
  // host names, so tailscale's magicdns names are allowed by suffix (2026-12-07: "expose the canvases over tailnet").
  server: { host: true, allowedHosts: ['.ts.net'] },
  build: {
    rollupOptions: {
      input: Object.fromEntries([
        ['index', resolve(root, 'index.html')],
        ...concepts.map((c) => [c, resolve(root, 'concepts', c, 'index.html')]),
      ]),
    },
  },
});

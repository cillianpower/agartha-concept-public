// the page's end of the local bridge (bridge/server.mjs): a real pty, the mac's home folder, its state, and real web.
// the dev server hands the token to this machine's own page only (/__bridge); anywhere else (a phone on the network
// url, a built copy, the bridge switched off) connect() resolves null and the desktop runs on its mocks, as it does
// for ?fresh and ?mock.
import { toProxy, fromProxy } from './web/proxy-address.js';

export async function connectBridge({ timeout = 2500 } = {}) {
  let info;
  try {
    const r = await fetch('/__bridge', { cache: 'no-store' });
    if (!r.ok) return null;
    info = await r.json();
  } catch { return null; }
  if (!info?.port || !info.token) return null;

  return new Promise((resolve) => {
    let ws;
    try { ws = new WebSocket(`ws://127.0.0.1:${info.port}`); } catch { return resolve(null); }
    const waiting = new Map(); // id → { resolve, reject }
    const listeners = new Map(); // event → Set(fn)
    let nextId = 1;
    let open = false;
    const giveUp = setTimeout(() => { if (!open) { try { ws.close(); } catch {} resolve(null); } }, timeout);
    const emit = (ev, m) => { for (const fn of listeners.get(ev) ?? []) { try { fn(m); } catch (e) { console.error(e); } } };

    const bridge = {
      info: null, // { home, user, host, platform, pty, sys }
      get open() { return open; },
      // a request that is answered
      call(op, args = {}) {
        if (!open) return Promise.reject(new Error('the bridge is closed'));
        const id = nextId++;
        return new Promise((res, rej) => { waiting.set(id, { res, rej }); ws.send(JSON.stringify({ ...args, id, op })); });
      },
      // one that isn't (keystrokes)
      send(op, args = {}) { if (open) ws.send(JSON.stringify({ ...args, op })); },
      on(ev, fn) {
        if (!listeners.has(ev)) listeners.set(ev, new Set());
        listeners.get(ev).add(fn);
        return () => listeners.get(ev).delete(fn);
      },
      // a picture in the home folder, as a url an <img> can load
      fileUrl: (path) => `http://127.0.0.1:${info.port}/file/${info.fileToken}?p=${encodeURIComponent(path)}`,
      // a real web address, through the proxy (its own origin per site), and back
      webUrl: (url) => toProxy(url, { token: info.webToken, port: info.webPort }),
      realUrl: (url) => fromProxy(url),
      webOrigin: (origin) => { try { return /\.web\.localhost$/.test(new URL(origin).hostname); } catch { return false; } },
    };

    ws.onopen = () => ws.send(JSON.stringify({ id: 0, op: 'hello', token: info.token }));
    ws.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.id === 0 && !open) {
        clearTimeout(giveUp);
        if (!m.ok) return resolve(null);
        open = true;
        bridge.info = m;
        return resolve(bridge);
      }
      if (m.ev) return emit(m.ev, m);
      const w = waiting.get(m.id);
      if (!w) return;
      waiting.delete(m.id);
      if (m.ok) w.res(m);
      else w.rej(Object.assign(new Error(m.error ?? 'failed'), { code: m.code }));
    };
    ws.onclose = () => {
      clearTimeout(giveUp);
      const was = open;
      open = false;
      for (const w of waiting.values()) w.rej(new Error('the bridge closed'));
      waiting.clear();
      if (was) emit('close', {});
      else resolve(null);
    };
    ws.onerror = () => {};
  });
}

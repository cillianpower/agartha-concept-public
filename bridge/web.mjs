// real web for the browser: a local proxy. most sites refuse to be framed (x-frame-options, csp frame-ancestors), so
// the browser's page is an iframe on this proxy, which fetches the site and drops those headers.
//
// the choice (2026-12-09, round 1): a proxy rather than the mac host's webview laid over the window. the proxy's page is
// an element of the desktop like any other: it follows the window's springs, clips to its corners, sits under the
// shell's surfaces, shows in captures, and works in a browser as well as the host. what it costs: sites see a different
// origin, cookies are dropped (so nothing can be logged into), websockets and service workers are off, and some sites
// break. the host's webview stays the answer for logging in, when that matters.
//
// how it stays safe:
// - its own port, so a proxied page shares no origin with the bridge's socket or files, and can't read the token.
// - each site gets its own origin: <base32 host>.<s|p>.<web token>.web.localhost (guard.mjs), so sites are apart
//   from each other too, and a site's own absolute paths just work.
// - it never fetches this machine, the lan or the tailnet (guard.privateAddress, checked on the resolved address).
// - the web token is only good for this proxy.
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import zlib from 'node:zlib';
import { sameToken, privateAddress, fromProxyHost, fromProxy, toProxy } from './guard.mjs';

const DROP_RESPONSE = new Set(['x-frame-options', 'content-security-policy', 'content-security-policy-report-only', 'strict-transport-security',
  'set-cookie', 'set-cookie2', 'cross-origin-opener-policy', 'cross-origin-embedder-policy', 'cross-origin-resource-policy', 'permissions-policy',
  'report-to', 'nel', 'alt-svc', 'connection', 'keep-alive', 'transfer-encoding', 'public-key-pins', 'clear-site-data',
  'access-control-allow-origin', 'access-control-allow-credentials', 'access-control-allow-methods', 'access-control-allow-headers', 'access-control-expose-headers']);
const PASS_REQUEST = ['accept', 'accept-language', 'user-agent', 'content-type', 'range', 'cache-control', 'pragma', 'if-none-match', 'if-modified-since',
  'x-requested-with', 'authorization'];

// resolve, then refuse anything private: the address that was checked is the address that is connected to
function guardedLookup(hostname, options, callback) {
  if (typeof options === 'function') { callback = options; options = {}; }
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err);
    const ok = addresses.filter((a) => !privateAddress(a.address));
    if (!ok.length) return callback(Object.assign(new Error(`${hostname} is a private address`), { code: 'EPRIVATE' }));
    if (options.all) callback(null, ok);
    else callback(null, ok[0].address, ok[0].family);
  });
}

// absolute urls in the markup go through the proxy too, each to its own origin; a site's own paths need nothing
function rewriteHtml(html, opts, base) {
  const map = (url) => {
    try {
      const u = new URL(url.replace(/&amp;/g, '&'), base);
      return (u.protocol === 'http:' || u.protocol === 'https:') ? toProxy(u.href, opts).replace(/&/g, '&amp;') : url;
    } catch { return url; }
  };
  return html
    .replace(/(\s(?:src|href|action|poster|data-src)\s*=\s*)(["'])((?:https?:)?\/\/[^"']+)\2/gi, (_, a, q, url) => `${a}${q}${map(url)}${q}`)
    .replace(/(\ssrcset\s*=\s*)(["'])([^"']+)\2/gi, (_, a, q, set) => `${a}${q}${set.split(',').map((part) => {
      const [url, ...size] = part.trim().split(/\s+/);
      return [/^(https?:)?\/\//.test(url) ? map(url) : url, ...size].join(' ');
    }).join(', ')}${q}`)
    .replace(/\s+integrity\s*=\s*(["'])[^"']*\1/gi, '') // the bytes are the site's, but a rewritten page can't promise it
    .replace(/<meta[^>]+http-equiv\s*=\s*["']?content-security-policy[^>]*>/gi, '');
}

// runs first in every proxied page: tells the desktop where it is, hands the desktop's keys and horizontal swipes back
// to it (a frame keeps its own input), and sends the page's own requests and links through the proxy.
function shim(cfg) {
  const real = () => cfg.origin + location.pathname + location.search + location.hash;
  const tell = (m) => { try { parent.postMessage({ agarthaWeb: true, ...m }, '*'); } catch {} };
  const b32 = (s) => { const A = 'abcdefghijklmnopqrstuvwxyz234567'; let bits = 0, v = 0, o = ''; for (const c of new TextEncoder().encode(s)) { v = (v << 8) | c; bits += 8; while (bits >= 5) { o += A[(v >>> (bits - 5)) & 31]; bits -= 5; } v &= 31; } if (bits) o += A[(v << (5 - bits)) & 31]; return o; };
  const via = (url) => {
    try {
      const u = new URL(url, location.href);
      if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.host.endsWith(cfg.suffix)) return u.href;
      return `http://${b32(u.host.toLowerCase()).match(/.{1,60}/g).join('.')}.${u.protocol === 'https:' ? 's' : 'p'}.${cfg.suffix}${u.pathname}${u.search}${u.hash}`;
    } catch { return url; }
  };
  const report = (type) => tell({ type, url: real(), title: document.title });
  addEventListener('DOMContentLoaded', () => report('load'));
  addEventListener('load', () => report('title'));
  addEventListener('hashchange', () => report('nav'));
  addEventListener('popstate', () => report('nav'));
  for (const fn of ['pushState', 'replaceState']) {
    const orig = history[fn];
    history[fn] = function (...a) { const r = orig.apply(this, a); report('nav'); return r; };
  }
  const fetch0 = window.fetch;
  window.fetch = (input, init) => fetch0(typeof input === 'string' || input instanceof URL ? via(String(input)) : input, init);
  const open0 = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) { return open0.call(this, method, via(String(url)), ...rest); };
  window.open = (url) => { if (url) tell({ type: 'newtab', url: new URL(url, real()).href }); return null; };
  try { navigator.serviceWorker && (navigator.serviceWorker.register = () => Promise.reject(new Error('no service workers behind the proxy'))); } catch {}
  navigator.sendBeacon = () => true;
  addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href]');
    if (!a || e.defaultPrevented) return;
    const href = a.getAttribute('href');
    if (!href || href.startsWith('#') || /^(javascript|mailto|tel):/i.test(href)) return;
    const url = new URL(href, real()).href;
    if (a.target === '_blank' || e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1) { e.preventDefault(); tell({ type: 'newtab', url, background: !e.shiftKey && a.target !== '_blank' }); }
    else if (new URL(a.href).host.endsWith(cfg.suffix) === false) { e.preventDefault(); location.href = via(a.href); }
  });
  addEventListener('submit', (e) => { const f = e.target; try { if (f.action && !new URL(f.action).host.endsWith(cfg.suffix)) f.action = via(f.action); } catch {} }, true);
  addEventListener('pointerdown', () => tell({ type: 'pointerdown' }), true);
  // the desktop's chords (its modifier is option in a browser and command in the host)
  const key = (e) => {
    // and the browser's own, which a frame would otherwise keep: tabs, the address, back and forward, reload
    const browsers = e.ctrlKey && !e.altKey && !e.metaKey && /^(t|w|l|r|\[|\]|Tab|PageUp|PageDown|[1-9])$/.test(e.key);
    if (!(e.altKey || e.metaKey || browsers || (e.ctrlKey && e.code === 'Space') || e.key === 'Alt' || e.key === 'Meta')) return;
    tell({ type: e.type, key: e.key, code: e.code, altKey: e.altKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, repeat: e.repeat });
    if (e.altKey || browsers || (e.ctrlKey && e.code === 'Space')) e.preventDefault();
  };
  addEventListener('keydown', key, true);
  addEventListener('keyup', key, true);
  addEventListener('wheel', (e) => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) tell({ type: 'wheel', deltaX: e.deltaX, deltaY: e.deltaY }); }, { passive: true });
}

function errorPage(res, status, title, detail) {
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(`<!doctype html><meta charset="utf-8"><title>${esc(title)}</title><body style="font:14px/1.5 system-ui;color:#ddd;background:#18181b;padding:48px;max-width:560px;margin:auto"><h1 style="font-weight:500;font-size:20px">${esc(title)}</h1><p>${esc(detail)}</p><p style="color:#888">through agartha concept's local proxy.</p>`);
}

export function startWebProxy({ token }) {
  let port = 0;
  const opts = () => ({ token, port });
  const handler = (req, res) => {
    const site = fromProxyHost(req.headers.host);
    if (!site || !sameToken(site.token, token)) { res.writeHead(404); return res.end(); }
    const reqOrigin = req.headers.origin;
    const cors = reqOrigin ? { 'access-control-allow-origin': reqOrigin, 'access-control-allow-credentials': 'true', vary: 'origin' } : {};
    if (req.method === 'OPTIONS' && req.headers['access-control-request-method']) {
      res.writeHead(204, { ...cors, 'access-control-allow-methods': req.headers['access-control-request-method'], 'access-control-allow-headers': req.headers['access-control-request-headers'] ?? '*', 'access-control-max-age': '600' });
      return res.end();
    }
    let target;
    try { target = new URL(req.url, site.origin); } catch { return errorPage(res, 400, 'that address isn’t valid', req.url); }
    if (net.isIP(target.hostname.replace(/^\[|\]$/g, '')) && privateAddress(target.hostname.replace(/^\[|\]$/g, ''))) return errorPage(res, 403, 'not through the proxy', `${target.hostname} is on this machine or its network.`);
    const headers = { host: target.host, 'accept-encoding': 'gzip, deflate, br' };
    for (const h of PASS_REQUEST) if (req.headers[h]) headers[h] = req.headers[h];
    const referer = req.headers.referer && fromProxy(req.headers.referer);
    if (referer) headers.referer = referer;
    const origin = reqOrigin && fromProxy(reqOrigin + '/');
    if (origin && req.method !== 'GET' && req.method !== 'HEAD') headers.origin = new URL(origin).origin;
    const lib = target.protocol === 'https:' ? https : http;
    const up = lib.request({ protocol: target.protocol, hostname: target.hostname, port: target.port || undefined, path: target.pathname + target.search, method: req.method, headers, lookup: guardedLookup, timeout: 30000 }, (r) => {
      const out = { ...cors };
      for (const [k, v] of Object.entries(r.headers)) if (!DROP_RESPONSE.has(k)) out[k] = v;
      if (out.location) { try { out.location = toProxy(new URL(out.location, target).href, opts()) ?? out.location; } catch {} }
      out['referrer-policy'] = 'same-origin';
      const type = String(r.headers['content-type'] ?? '');
      if (!/^text\/html|^application\/xhtml/i.test(type) || req.method === 'HEAD') { res.writeHead(r.statusCode, out); return r.pipe(res); }
      const enc = r.headers['content-encoding'];
      const stream = enc === 'gzip' ? r.pipe(zlib.createGunzip()) : enc === 'br' ? r.pipe(zlib.createBrotliDecompress()) : enc === 'deflate' ? r.pipe(zlib.createInflate()) : r;
      const chunks = [];
      let size = 0;
      stream.on('data', (c) => { chunks.push(c); size += c.length; if (size > 24e6) up.destroy(new Error('the page is too large')); });
      stream.on('error', (e) => { if (!res.headersSent) errorPage(res, 502, 'problem loading page', e.message); else res.end(); });
      stream.on('end', () => {
        const charset = type.match(/charset=([\w-]+)/i)?.[1] ?? 'utf-8';
        let html;
        try { html = new TextDecoder(charset).decode(Buffer.concat(chunks)); } catch { html = Buffer.concat(chunks).toString('utf8'); }
        const cfg = { origin: site.origin, suffix: `${token}.web.localhost:${port}` };
        const inject = `<script>(${shim})(${JSON.stringify(cfg)})</script>`;
        html = rewriteHtml(html, opts(), target.href);
        html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + inject) : inject + html;
        delete out['content-encoding'];
        delete out['content-length'];
        out['content-type'] = 'text/html; charset=utf-8';
        res.writeHead(r.statusCode, out);
        res.end(html);
      });
    });
    up.on('timeout', () => up.destroy(new Error('the site took too long')));
    up.on('error', (e) => {
      if (res.headersSent) return res.end();
      if (e.code === 'EPRIVATE') return errorPage(res, 403, 'not through the proxy', `${target.hostname} is on this machine or its network. the proxy only reaches the public web.`);
      errorPage(res, 502, e.code === 'ENOTFOUND' ? 'hmm. we can’t find that site.' : 'problem loading page', `${target.hostname}: ${e.message}`);
    });
    req.pipe(up);
  };
  // *.localhost resolves to ::1 first on macos and to 127.0.0.1 in chrome: listen on both, same port
  const v4 = http.createServer(handler);
  const v6 = http.createServer(handler);
  const ready = new Promise((resolve, reject) => {
    v4.once('error', reject);
    v4.listen(0, '127.0.0.1', () => {
      port = v4.address().port;
      v6.once('error', () => resolve(port)); // no ipv6 loopback: ipv4 alone will do
      v6.listen(port, '::1', () => resolve(port));
    });
  });
  return { ready, get port() { return port; }, url: (u) => toProxy(u, opts()), close() { v4.close(); v6.close(); v4.closeAllConnections?.(); v6.closeAllConnections?.(); } };
}

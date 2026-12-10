// the bridge's checks, pure so they can be tested (test/bridge.test.mjs). the bridge types into the mac, so each of
// these is a line that keeps it on this machine: who may ask for the token, who may open the socket, which addresses
// the web proxy will fetch, and where files may be written.
import { timingSafeEqual } from 'node:crypto';
import net from 'node:net';
import path from 'node:path';

// a token compared without leaking where it differs
export function sameToken(given, expected) {
  if (typeof given !== 'string' || typeof expected !== 'string' || !expected) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// the socket's peer is this machine
export function isLoopback(address) {
  if (!address) return false;
  const a = address.replace(/^::ffff:/, '');
  return a === '::1' || a === '127.0.0.1' || /^127\.\d+\.\d+\.\d+$/.test(a);
}

// the host header names this machine by a loopback name. a request that came through the network url, a tailnet name or
// a reverse proxy carries some other name here even when its peer address is loopback, and is refused.
export function localHost(hostHeader) {
  if (typeof hostHeader !== 'string') return false;
  const host = hostHeader.replace(/:\d+$/, '').toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

// may this request be told the token? the dev server asks this before answering /__bridge
export function mayHaveToken(req) {
  if (!isLoopback(req.socket?.remoteAddress)) return false;
  if (!localHost(req.headers?.host)) return false;
  // a page on another site in the same browser reaches localhost too: it is cross-site, and refused
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const origin = req.headers.origin;
  if (origin) {
    try { if (!localHost(new URL(origin).host)) return false; } catch { return false; }
  }
  return true;
}

// the websocket's origin: the dev server's own page, on a loopback name and the dev server's port
export function originAllowed(origin, port) {
  if (typeof origin !== 'string') return false;
  let u;
  try { u = new URL(origin); } catch { return false; }
  if (u.protocol !== 'http:' || !localHost(u.host)) return false;
  return !port || Number(u.port || 80) === Number(port);
}

// addresses the web proxy must never fetch: this machine, the lan, link-local, the tailnet's range, multicast. a page
// behind the proxy could otherwise ask it for the router's admin page or another local server.
export function privateAddress(ip) {
  const v = net.isIP(ip);
  if (!v) return true; // not an address at all: refuse
  if (v === 4) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  const s = ip.toLowerCase();
  const mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return privateAddress(mapped[1]);
  return s === '::' || s === '::1' || /^f[cd]/.test(s) || /^fe[89ab]/.test(s) || s.startsWith('ff') || s.startsWith('64:ff9b:');
}

// is `abs` the folder `root` or inside it? both already resolved (no .., no symlinks)
export function inside(root, abs) {
  const rel = path.relative(root, abs);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

// the web proxy's addresses (one origin per site) are shared with the page
export * from '../src/lib/web/proxy-address.js';

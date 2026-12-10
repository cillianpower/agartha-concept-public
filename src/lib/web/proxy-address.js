// the web proxy's addresses: one origin per site, as a subdomain of localhost. shared by the bridge (bridge/web.mjs)
// and the browser app, so no node imports here.
// https://en.wikipedia.org/wiki/Niri → http://<base32 of the host>.s.<token>.web.localhost:<port>/wiki/Niri
// (s for https, p for http). macos and chrome both resolve *.localhost to loopback. base32, since host names are
// case-insensitive; split into labels of 63 at most.
const B32 = 'abcdefghijklmnopqrstuvwxyz234567';
export function b32encode(text) {
  let bits = 0, value = 0, out = '';
  for (const byte of new TextEncoder().encode(text)) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits) out += B32[(value << (5 - bits)) & 31];
  return out;
}
export function b32decode(text) {
  let bits = 0, value = 0;
  const out = [];
  for (const c of text) {
    const i = B32.indexOf(c);
    if (i < 0) return null;
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new TextDecoder().decode(new Uint8Array(out));
}
export function proxyHost(url, { token, port }) {
  const u = typeof url === 'string' ? new URL(url) : url;
  const labels = b32encode(u.host.toLowerCase()).match(/.{1,60}/g).join('.');
  return `${labels}.${u.protocol === 'https:' ? 's' : 'p'}.${token}.web.localhost:${port}`;
}
export function toProxy(url, opts) {
  const u = new URL(url);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  return `http://${proxyHost(u, opts)}${u.pathname}${u.search}${u.hash}`;
}
// the host header of a proxied request → { origin: 'https://en.wikipedia.org', token } or null
export function fromProxyHost(hostHeader) {
  const m = String(hostHeader ?? '').toLowerCase().match(/^([a-z2-7.]+)\.([sp])\.([a-z0-9]+)\.web\.localhost(?::\d+)?$/);
  if (!m) return null;
  const host = b32decode(m[1].replaceAll('.', ''));
  if (!host || !/^[a-z0-9.-]+(:\d+)?$/.test(host)) return null;
  return { origin: `${m[2] === 's' ? 'https' : 'http'}://${host}`, token: m[3] };
}
// a proxied url back to the real one (for the address bar, the referer and the origin header)
export function fromProxy(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const site = fromProxyHost(u.host);
  return site ? `${site.origin}${u.pathname}${u.search}${u.hash}` : null;
}

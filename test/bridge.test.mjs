// the bridge's guards (bridge/guard.mjs, bridge/files.mjs): it types into the mac, so who gets the token, who may open
// the socket, what the web proxy will fetch and where files may be written are each pinned here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { sameToken, isLoopback, localHost, mayHaveToken, originAllowed, privateAddress, inside, toProxy, fromProxy, fromProxyHost } from '../bridge/guard.mjs';
import { writable, HOME } from '../bridge/files.mjs';

const req = (remoteAddress, headers) => ({ socket: { remoteAddress }, headers });

test('the token goes to this machine\'s own page only', () => {
  assert.equal(mayHaveToken(req('127.0.0.1', { host: 'localhost:5173' })), true);
  assert.equal(mayHaveToken(req('::1', { host: 'localhost:5173', 'sec-fetch-site': 'same-origin' })), true);
  // a phone on the network url vite prints
  assert.equal(mayHaveToken(req('192.168.0.20', { host: '192.168.0.176:5173' })), false);
  // through a reverse proxy or the tailnet: the peer is loopback, the name is not
  assert.equal(mayHaveToken(req('127.0.0.1', { host: 'mac.tail1234.ts.net' })), false);
  assert.equal(mayHaveToken(req('127.0.0.1', { host: '192.168.0.176:5173' })), false);
  // another site's page in the same browser
  assert.equal(mayHaveToken(req('127.0.0.1', { host: 'localhost:5173', 'sec-fetch-site': 'cross-site' })), false);
  assert.equal(mayHaveToken(req('127.0.0.1', { host: 'localhost:5173', origin: 'https://example.com' })), false);
});

test('loopback, local names and tokens', () => {
  assert.equal(isLoopback('::ffff:127.0.0.1'), true);
  assert.equal(isLoopback('10.0.0.2'), false);
  assert.equal(localHost('LOCALHOST:5173'), true);
  assert.equal(localHost('localhost.example.com'), false);
  assert.equal(sameToken('abc', 'abc'), true);
  assert.equal(sameToken('abd', 'abc'), false);
  assert.equal(sameToken('', ''), false);
  assert.equal(sameToken(undefined, 'abc'), false);
});

test('the socket takes the dev server\'s page only', () => {
  assert.equal(originAllowed('http://localhost:5173', 5173), true);
  assert.equal(originAllowed('http://127.0.0.1:5173', 5173), true);
  assert.equal(originAllowed('http://localhost:8080', 5173), false);
  assert.equal(originAllowed('https://example.com', 5173), false);
  assert.equal(originAllowed('http://192.168.0.176:5173', 5173), false);
  assert.equal(originAllowed(undefined, 5173), false);
  // a proxied page's origin is not the desktop's
  assert.equal(originAllowed(new URL(toProxy('https://example.com/', { token: 'ab12', port: 4000 })).origin, 4000), false);
});

test('the web proxy never fetches this machine, the lan or the tailnet', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.1', '172.16.0.1', '169.254.1.1', '100.64.0.1', '0.0.0.0', '::1', 'fe80::1', 'fd00::1', '::ffff:192.168.0.1', 'not-an-ip']) assert.equal(privateAddress(ip), true, ip);
  for (const ip of ['1.1.1.1', '93.184.216.34', '172.32.0.1', '2606:4700::1111']) assert.equal(privateAddress(ip), false, ip);
});

test('a site\'s address goes to its own proxy origin and back', () => {
  const opts = { token: 'ab12cd', port: 4321 };
  for (const url of ['https://en.wikipedia.org/wiki/Niri?x=1#top', 'http://example.com:8080/', 'https://a-very-long-subdomain-name.of-a-rather-long-domain-name.example.co.uk/path']) {
    const p = toProxy(url, opts);
    const host = new URL(p).hostname;
    assert.ok(host.endsWith('.ab12cd.web.localhost'), host);
    assert.ok(host.split('.').every((l) => l.length <= 63), host);
    assert.equal(fromProxy(p), url);
  }
  assert.notEqual(new URL(toProxy('https://a.example/', opts)).origin, new URL(toProxy('https://b.example/', opts)).origin);
  assert.equal(toProxy('file:///etc/passwd', opts), null);
  assert.equal(fromProxyHost('localhost:4321'), null);
  assert.equal(fromProxyHost('evil.example'), null);
});

test('files are written inside the home folder only', async () => {
  assert.equal(inside('/Users/a', '/Users/a/b'), true);
  assert.equal(inside('/Users/a', '/Users/ab'), false);
  assert.equal(inside('/Users/a', '/Users'), false);
  await assert.rejects(writable('/etc/hosts'), { code: 'EACCES' });
  await assert.rejects(writable(os.tmpdir() + '/x'), { code: 'EACCES' });
  await assert.rejects(writable(HOME), { code: 'EACCES' });
  await assert.rejects(writable(`${HOME}/../outside`), { code: 'EACCES' });
  await assert.rejects(writable('relative/path'), { code: 'EINVAL' });
  assert.equal(await writable(`${HOME}/a-new-file-that-is-not-there.txt`), `${HOME}/a-new-file-that-is-not-there.txt`);
  // a link inside the home folder that points out of it
  const link = path.join(HOME, `.agartha-bridge-test-${process.pid}`);
  fs.symlinkSync(os.tmpdir(), link);
  try { await assert.rejects(writable(`${link}/x`), { code: 'EACCES' }); } finally { fs.unlinkSync(link); }
});

// capture a page's frames in real time over the devtools protocol, for motion that headless --virtual-time-budget
// can't show (it runs too few animation frames): node tools/cdp-frames.mjs <url> <outprefix> <ms,ms,...> [js] [js-at-ms]
// writes <outprefix>-0.png … at each time after navigation; js, if given, runs in the page at js-at-ms (a click, a
// hover, an unlock). PRINT=<expression> prints its value at the end. needs playwright's chrome for testing (no npm
// package): ~/Library/Caches/ms-playwright/chromium-*/.
import { spawn } from 'node:child_process';
const [url, out, times, js, jsAt] = process.argv.slice(2);
const CH = `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
const port = 9333;
const ch = spawn(CH, ['--headless=new', `--remote-debugging-port=${port}`, '--hide-scrollbars', '--use-angle=metal', '--force-device-scale-factor=2',
  '--window-size=1800,1250', `--user-data-dir=${process.env.TMPDIR ?? '/tmp'}/agartha-cdp-profile`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 50 && !ws; i++) { await sleep(200); try { const l = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); const p = l.find((x) => x.type === 'page'); if (p) ws = new WebSocket(p.webSocketDebuggerUrl); } catch {} }
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const wait = new Map();
const errs = []; // uncaught exceptions and console errors, printed at the end
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && wait.has(m.id)) { wait.get(m.id)(m.result); wait.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errs.push(m.params.args.map((x) => x.value ?? x.description).join(' '));
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const fs = await import('node:fs');
await send('Page.enable');
await send('Runtime.enable');
// a capture runs on the desktop's mocks (the mock home and shell), not the owner's own files and shell through the
// local bridge: the page reads this flag. ?real in the url asks for the real thing.
await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.agarthaCapture = true;' });
await send('Page.navigate', { url });
const t0 = Date.now();
if (js) setTimeout(() => send('Runtime.evaluate', { expression: js }), +jsAt);
for (const [k, t] of times.split(',').map(Number).entries()) {
  await sleep(Math.max(0, t - (Date.now() - t0)));
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`${out}-${k}.png`, Buffer.from(data, 'base64'));
}
if (errs.length) console.log('errors:', errs.join('\n'));
if (process.env.PRINT) console.log(JSON.stringify((await send('Runtime.evaluate', { expression: process.env.PRINT, returnByValue: true })).result.value));
ws.close(); ch.kill();

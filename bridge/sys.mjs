// the mac's state, for the bar and the control centre: battery, wi-fi, bluetooth, volume, now playing, load, uptime.
// read with the tools macos ships (pmset, networksetup, osascript, system_profiler); each is optional, and a reading
// that fails is left out so the page keeps its stand-in for it.
//
// what macos doesn't allow, said on the page too: other apps' notifications can't be read; brightness has no stock
// tool; the wi-fi's name is withheld from tools without location permission (the state still reads on or off); now
// playing is asked of Music and Spotify only (macos closed the system-wide source in 15.4), and only while one runs.
// written back: the output volume, and play, pause, next and previous to that player. wi-fi and bluetooth are read only.
import { execFile } from 'node:child_process';
import os from 'node:os';

const run = (cmd, args, timeout = 5000, maxBuffer = 1024 * 1024) => new Promise((res) => {
  execFile(cmd, args, { timeout, encoding: 'utf8', maxBuffer }, (err, out) => res(err ? null : out));
});
const mac = process.platform === 'darwin';

async function battery() {
  const out = mac && await run('pmset', ['-g', 'batt']);
  const m = out?.match(/(\d+)%;\s*([\w ]+?);/);
  if (!m) return null;
  return { percent: +m[1], charging: /AC Power/.test(out), state: m[2].trim() };
}

async function volume() {
  const out = mac && await run('osascript', ['-e', 'get volume settings']);
  if (!out) return null;
  const num = (k) => { const m = out.match(new RegExp(`${k}:(\\d+)`)); return m ? +m[1] : null; };
  return { output: num('output volume'), input: num('input volume'), muted: /output muted:true/.test(out) };
}

let wifiDevice;
async function wifi() {
  if (!mac) return null;
  if (wifiDevice === undefined) {
    const ports = await run('networksetup', ['-listallhardwareports']);
    wifiDevice = ports?.match(/Hardware Port: Wi-Fi\s+Device: (\w+)/)?.[1] ?? null;
  }
  if (!wifiDevice) return null;
  const power = await run('networksetup', ['-getairportpower', wifiDevice]);
  if (!power) return null;
  const on = /: On/.test(power);
  let name = null;
  let connected = false;
  if (on) {
    const net = await run('networksetup', ['-getairportnetwork', wifiDevice]);
    name = net?.match(/Current Wi-Fi Network: (.+)/)?.[1]?.trim() ?? null;
    connected = !!name || !!(await run('ipconfig', ['getifaddr', wifiDevice]))?.trim();
  }
  return { on, connected, name };
}

async function bluetooth() {
  const out = mac && await run('system_profiler', ['SPBluetoothDataType', '-json'], 15000);
  if (!out) return null;
  try {
    const d = JSON.parse(out).SPBluetoothDataType?.[0] ?? {};
    const kind = (t = '') => (/head|airpod|ear/i.test(t) ? 'headphones' : /keyboard/i.test(t) ? 'keyboard' : /mouse|trackpad/i.test(t) ? 'mouse' : 'device');
    const list = (items, connected) => (items ?? []).flatMap((o) => Object.entries(o).map(([name, v]) => ({
      name, connected, kind: kind(`${v.device_minorType ?? ''} ${name}`),
      battery: parseInt(v.device_batteryLevelMain ?? v.device_batteryLevelLeft ?? '', 10) || null,
    })));
    return {
      on: d.controller_properties?.controller_state === 'attrib_on',
      devices: [...list(d.device_connected, true), ...list(d.device_not_connected, false).slice(0, 6)],
    };
  } catch { return null; }
}

// now playing, from whichever of Music and Spotify is running (asked through apple events: macos asks the owner once)
const PLAYERS = ['Music', 'Spotify'];
let player = null;
async function media() {
  if (!mac) return null;
  for (const app of PLAYERS) {
    if (!(await run('pgrep', ['-x', app]))) continue;
    const out = await run('osascript', ['-e', `tell application "${app}" to if player state is playing or player state is paused then return (name of current track) & "\n" & (artist of current track) & "\n" & (player state as text)`]);
    const [title, artist, state] = (out ?? '').trim().split('\n');
    if (title) { player = app; return { app, title, artist: artist ?? '', playing: state === 'playing' }; }
  }
  player = null;
  return null;
}
// the playing track's artwork, as a data url, asked for once a track (the page asks when the title changes). Spotify
// gives a url on its own image servers (only those are fetched); Music gives the image's bytes, printed as hex. null when
// there is none: the page draws its stand-in then.
const ART_MAX = 3 * 1024 * 1024;
const ART_HOSTS = /(^|\.)(scdn\.co|spotifycdn\.com)$/;
let art = { key: null, url: null };
const imageType = (b) => (b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b[0] === 0x89 && b[1] === 0x50 ? 'image/png' : null);
export async function mediaArt() {
  const now = await media();
  if (!now) return null;
  const key = `${now.app}\n${now.title}\n${now.artist}`;
  if (art.key === key) return art.url;
  let url = null;
  try {
    if (now.app === 'Spotify') {
      const out = (await run('osascript', ['-e', 'tell application "Spotify" to return artwork url of current track']))?.trim();
      const u = out ? new URL(out) : null;
      if (u?.protocol === 'https:' && ART_HOSTS.test(u.hostname)) {
        const r = await fetch(u, { signal: AbortSignal.timeout(5000), redirect: 'error' });
        const buf = Buffer.from(await r.arrayBuffer());
        const type = imageType(buf);
        if (r.ok && type && buf.length <= ART_MAX) url = `data:${type};base64,${buf.toString('base64')}`;
      }
    } else if (now.app === 'Music') {
      const out = await run('osascript', ['-e', 'tell application "Music" to return raw data of artwork 1 of current track'], 8000, 4 * ART_MAX);
      const hex = out?.match(/«data \w{4}([0-9A-Fa-f]+)»/)?.[1];
      const buf = hex ? Buffer.from(hex, 'hex') : null;
      const type = buf && imageType(buf);
      if (type && buf.length <= ART_MAX) url = `data:${type};base64,${buf.toString('base64')}`;
    }
  } catch { url = null; }
  art = { key, url };
  return url;
}

export async function mediaAction(action) {
  const verb = { toggle: 'playpause', next: 'next track', previous: 'previous track' }[action];
  if (!mac || !player || !verb) return false;
  return (await run('osascript', ['-e', `tell application "${player}" to ${verb}`])) !== null;
}

export async function setVolume(v) {
  const n = Math.max(0, Math.min(100, Math.round(Number(v))));
  if (!mac || !Number.isFinite(n)) return false;
  return (await run('osascript', ['-e', `set volume output volume ${n}`])) !== null;
}

let lastCpu = null;
function cpu() {
  const now = os.cpus().reduce((a, c) => { const t = c.times; a.idle += t.idle; a.total += t.user + t.nice + t.sys + t.idle + t.irq; return a; }, { idle: 0, total: 0 });
  const was = lastCpu;
  lastCpu = now;
  if (!was || now.total === was.total) return null;
  return Math.round(100 * (1 - (now.idle - was.idle) / (now.total - was.total)));
}

// polls while anyone is listening, each reading at its own rate, and calls back with the whole state when it changes
export function watchSystem(onChange) {
  const state = { battery: null, volume: null, wifi: null, bluetooth: null, media: null, cpu: null, uptime: Math.round(os.uptime()) };
  let stopped = false;
  let sent = '';
  const push = () => {
    if (stopped) return;
    state.uptime = Math.round(os.uptime() / 60) * 60;
    const now = JSON.stringify(state);
    if (now !== sent) { sent = now; onChange(structuredClone(state)); }
  };
  const every = (ms, key, read) => {
    let busy = false;
    const tick = async () => {
      if (busy || stopped) return;
      busy = true;
      try { state[key] = await read(); } catch { state[key] = null; }
      busy = false;
      push();
    };
    tick();
    return setInterval(tick, ms);
  };
  const timers = [
    every(3000, 'volume', volume),
    every(3000, 'cpu', async () => cpu() ?? state.cpu),
    every(5000, 'media', media),
    every(20000, 'battery', battery),
    every(15000, 'wifi', wifi),
    every(60000, 'bluetooth', bluetooth),
  ];
  return {
    state,
    refresh: async (key) => { if (key === 'volume') state.volume = await volume(); if (key === 'media') state.media = await media(); push(); },
    stop() { stopped = true; timers.forEach(clearInterval); },
  };
}

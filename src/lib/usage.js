// the usage log (2026-12-09, round 1): what was opened, which chords were used, what went wrong, written beside the
// round's notes (concepts/<name>/round/usage.jsonl, by the dev server's /__round) so the next round can read the
// friction and ask about it. names and counts only: never what was typed, never a file's contents.
//
//   const usage = usageLog({ concept: 'desktop', off })   → { log(kind, name, detail?), recent(n) }
//
// kinds: session · surface (open/close) · chord · app · window · gesture · note · bridge · error

export function usageLog({ concept, off = false }) {
  const recent = [];
  let pending = [];
  let timer = 0;
  const flush = (beacon = false) => {
    clearTimeout(timer);
    timer = 0;
    if (!pending.length) return;
    const body = pending.map((e) => JSON.stringify(e)).join('\n');
    pending = [];
    const url = `/__round/${concept}/usage`;
    if (beacon && navigator.sendBeacon) navigator.sendBeacon(url, body);
    else fetch(url, { method: 'POST', body, keepalive: true }).catch(() => {});
  };
  function log(kind, name, detail) {
    const e = { at: new Date().toISOString(), kind, name, ...(detail === undefined ? {} : { detail }) };
    recent.push(e);
    if (recent.length > 60) recent.shift();
    if (off) return;
    pending.push(e);
    timer ||= setTimeout(flush, 2000);
  }
  if (!off) {
    addEventListener('pagehide', () => flush(true));
    addEventListener('error', (e) => log('error', e.message ?? 'error', { at: `${(e.filename ?? '').split('/').slice(-2).join('/')}:${e.lineno ?? 0}` }));
    addEventListener('unhandledrejection', (e) => log('error', String(e.reason?.message ?? e.reason ?? 'rejection').slice(0, 300)));
  }
  return { log, recent: (n = 20) => recent.slice(-n), flush };
}

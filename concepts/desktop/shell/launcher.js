// the launcher's results (agartha design/components/launcher.md: "should find apps, files, do simple tasks, etc."):
// apps from the registry, files from the shared filesystem, a calculator, and a web search in the browser.
// pure: main.js draws the list and runs the chosen result.

// arithmetic without eval: numbers, + - * / % ^, parentheses, unary minus. null when it isn't arithmetic.
export function calculate(text) {
  const src = text.replace(/\s+/g, '').replace(/×/g, '*').replace(/÷/g, '/');
  if (!/^[\d.+\-*/%^()]+$/.test(src) || !/\d/.test(src) || !/[+\-*/%^]/.test(src.replace(/^-/, ''))) return null;
  let i = 0;
  const peek = () => src[i];
  const number = () => {
    const m = /^\d*\.?\d+(e[+-]?\d+)?/i.exec(src.slice(i)) ?? /^\d+\.?/.exec(src.slice(i));
    if (!m) throw new Error('number');
    i += m[0].length;
    return parseFloat(m[0]);
  };
  const atom = () => {
    if (peek() === '-') { i++; return -atom(); }
    if (peek() === '+') { i++; return atom(); }
    if (peek() === '(') { i++; const v = sum(); if (src[i++] !== ')') throw new Error(')'); return v; }
    return number();
  };
  const power = () => { const b = atom(); if (peek() === '^') { i++; return b ** power(); } return b; };
  const product = () => {
    let v = power();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = src[i++];
      const r = power();
      v = op === '*' ? v * r : op === '/' ? v / r : v % r;
    }
    return v;
  };
  const sum = () => {
    let v = product();
    while (peek() === '+' || peek() === '-') v = src[i++] === '+' ? v + product() : v - product();
    return v;
  };
  try {
    const v = sum();
    if (i !== src.length || !Number.isFinite(v)) return null;
    return Math.round(v * 1e10) / 1e10;
  } catch {
    return null;
  }
}

// → [{ kind: 'calc'|'app'|'file'|'web', label, sub, app?, path?, value? }], best first
export function search(query, { apps, vfs, appFor }) {
  const q = query.trim().toLowerCase();
  const out = [];
  const value = calculate(query);
  if (value !== null) out.push({ kind: 'calc', label: `= ${value}`, sub: 'copy the result', value });
  const appHits = apps
    .filter((a) => a.launchable)
    .map((a) => {
      const hay = `${a.label} ${a.about} ${(a.keywords ?? []).join(' ')}`.toLowerCase();
      const score = !q ? 1 : a.label.toLowerCase().startsWith(q) ? 3 : hay.split(/\s+/).some((w) => w.startsWith(q)) ? 2 : hay.includes(q) ? 1 : 0;
      return { a, score };
    })
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score || x.a.label.localeCompare(y.a.label));
  for (const { a } of appHits) out.push({ kind: 'app', label: a.label, sub: a.about, app: a.id });
  if (q.length >= 2 && vfs) {
    const files = vfs.walk('~').filter((e) => e.name.toLowerCase().includes(q) && appFor(e));
    files.sort((x, y) => (x.name.toLowerCase().startsWith(q) ? 0 : 1) - (y.name.toLowerCase().startsWith(q) ? 0 : 1) || x.path.length - y.path.length);
    for (const f of files.slice(0, 5)) out.push({ kind: 'file', label: f.name, sub: vfs.pretty(f.path), path: f.path });
  }
  if (q) out.push({ kind: 'web', label: `search the web for “${query.trim()}”`, sub: 'in the browser', value: query.trim() });
  return out;
}

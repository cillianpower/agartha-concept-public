// the review loop agartha's labs use: click a variant's tag for out → liked → neutral (verdicts.json), write notes
// (notes.json), and "send feedback to claude" (submitted.json, which the agent session watches). the dev server's
// /__review endpoint writes the files beside the concept (vite.config.js).

const NEXT = { neutral: 'liked', liked: 'out', out: 'neutral' };
const css = `
.review { position: fixed; right: 12px; bottom: 12px; width: 300px; z-index: 10000; font: 13px system-ui;
  color: #eee; background: rgba(28,28,32,.92); border: 1px solid #333; border-radius: 10px; padding: 10px; }
.review h3 { margin: 0 0 8px; font-size: 13px; font-weight: 600; }
.review .row { display: flex; align-items: center; gap: 6px; margin: 3px 0; }
.review button { font: inherit; color: inherit; background: #2a2a30; border: 1px solid #3a3a42; border-radius: 6px;
  padding: 3px 8px; cursor: pointer; }
.review button:hover { border-color: #888; }
.review button[aria-pressed=true] { background: #3d4a66; border-color: #7a92c8; }
.review .tag { margin-left: auto; min-width: 58px; }
.review .tag[data-v=liked] { background: #2d5a3a; } .review .tag[data-v=out] { background: #5a2d2d; opacity: .8; }
.review textarea { width: 100%; box-sizing: border-box; min-height: 54px; margin-top: 6px; font: inherit;
  color: inherit; background: #1b1b1f; border: 1px solid #333; border-radius: 6px; }
.review .status { color: #999; font-size: 11px; margin-top: 4px; min-height: 14px; }
.review[data-collapsed] > :not(h3) { display: none; }
`;

export function reviewPanel({ concept, variants, onSelect, extra = [], initial }) {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
  const get = async (f) => (await fetch(`/__review/${concept}/${f}`).catch(() => null))?.json().catch(() => ({})) ?? {};
  const put = (f, data) =>
    fetch(`/__review/${concept}/${f}`, { method: 'POST', body: JSON.stringify(data) }).then((r) => r.ok, () => false);

  // drawn at once; what was saved last time fills in when it arrives
  const verdicts = {};
  const notes = {};
  const painters = [];
  const panel = document.createElement('div');
  panel.className = 'review';
  panel.innerHTML = `<h3>${concept} <small style="color:#888;font-weight:400">(h hides)</small></h3>`;
  let current = variants.some((v) => v.id === initial) ? initial : variants[0]?.id;

  const status = document.createElement('div');
  status.className = 'status';
  const say = (t) => (status.textContent = t);

  const rows = variants.map((v) => {
    const row = document.createElement('div');
    row.className = 'row';
    const pick = document.createElement('button');
    pick.textContent = v.label ?? v.id;
    pick.title = v.what ?? '';
    pick.onclick = () => select(v.id);
    const tag = document.createElement('button');
    tag.className = 'tag';
    const paint = () => ((tag.dataset.v = verdicts[v.id] ?? 'neutral'), (tag.textContent = tag.dataset.v));
    paint();
    painters.push(paint);
    tag.onclick = async () => {
      verdicts[v.id] = NEXT[verdicts[v.id] ?? 'neutral'];
      paint();
      say((await put('verdicts.json', verdicts)) ? 'saved' : 'not saved: is the dev server running?');
    };
    row.append(pick, tag);
    panel.append(row);
    return { id: v.id, pick };
  });

  for (const e of extra) panel.append(e);

  const area = document.createElement('textarea');
  area.placeholder = 'notes for this round';
  let timer;
  area.oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => say((await put('notes.json', { ...notes, round: area.value })) ? 'notes saved' : 'not saved'), 400);
  };
  area.onkeydown = (e) => e.stopPropagation();

  const send = document.createElement('button');
  send.textContent = 'send feedback to claude';
  send.style.marginTop = '6px';
  send.onclick = async () => {
    const ok = await put('submitted.json', { at: new Date().toISOString(), verdicts, notes: { ...notes, round: area.value } });
    say(ok ? 'sent: the session watching submitted.json picks it up' : 'not sent: is the dev server running?');
  };
  panel.append(area, send, status);
  document.body.append(panel);
  // h hides the panel, unless something that takes typing has focus (a page's own fields, or an app in a concept that
  // routes keys to apps: such a page marks its typing surfaces with data-takes-keys)
  addEventListener('keydown', (e) => {
    if (e.key !== 'h' || e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable], [data-takes-keys]')) return;
    panel.toggleAttribute('data-collapsed');
  });
  // the title toggles it too, for pages where every key goes to an app
  panel.querySelector('h3').style.cursor = 'pointer';
  panel.querySelector('h3').onclick = () => panel.toggleAttribute('data-collapsed');

  function select(id) {
    current = id;
    for (const r of rows) r.pick.setAttribute('aria-pressed', String(r.id === id));
    onSelect?.(id);
  }
  if (current) select(current);
  Promise.all([get('verdicts.json'), get('notes.json')]).then(([v, n]) => {
    Object.assign(verdicts, v);
    Object.assign(notes, n);
    painters.forEach((p) => p());
    if (!area.value) area.value = notes.round ?? '';
  });
  return { get current() { return current; }, select, say };
}

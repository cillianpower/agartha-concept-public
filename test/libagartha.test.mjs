// libagartha's switches: every override in OVERRIDES has css under its id, every id in the css is listed, and each
// carries the spec line it comes from. applyToolkit writes the state the css selects on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OVERRIDES, normalize, applyToolkit, readToolkit } from '../src/lib/gtk/libagartha.js';

const css = readFileSync(new URL('../src/lib/gtk/libagartha.css', import.meta.url), 'utf8');

test('every override has css, and every css block is an override', () => {
  const inCss = new Set([...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/data-la-off~="([^"]+)"/g)].map((m) => m[1]));
  const listed = new Set(OVERRIDES.map((o) => o.id));
  assert.deepEqual([...listed].filter((id) => !inCss.has(id)), []);
  assert.deepEqual([...inCss].filter((id) => !listed.has(id)), []);
});

test('every libagartha rule is scoped so it can be turned off', () => {
  const selectors = css.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map((r) => r.split('{')[0].trim()).filter(Boolean);
  for (const sel of selectors) for (const part of sel.split(',')) assert.match(part.trim(), /^\[data-gtk="libagartha"\]:not\(\[data-la-off~="[\w-]+"\]\)/, part);
});

test('each override quotes its source', () => {
  for (const o of OVERRIDES) {
    assert.ok(o.quote && o.source && o.what, o.id);
    assert.ok(['decided', 'open', 'extension'].includes(o.status), o.id);
  }
});

test('normalize drops unknown modes and ids', () => {
  assert.deepEqual(normalize({ mode: 'nope', off: ['radii', 'radii', 'bogus'] }), { mode: 'libagartha', off: ['radii'] });
  const el = { dataset: {} };
  applyToolkit(el, { mode: 'adwaita', off: ['type', 'compact'] });
  assert.equal(el.dataset.gtk, 'adwaita');
  assert.equal(el.dataset.laOff, 'type compact');
  assert.deepEqual(readToolkit(el), { mode: 'adwaita', off: ['type', 'compact'] });
});

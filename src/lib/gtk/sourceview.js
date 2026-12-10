// syntax colours as gnome text editor draws them in agartha: gtksourceview 5.22's Adwaita-dark scheme (the editor's
// "Adwaita" scheme following dark), read out of the vm's libgtksourceview-5.so on 2026-12-07. the colours and weights
// are the scheme's own; the tokenizer is a small stand-in for js.lang's rules, checked against the vm's editor on the
// same file (keywords orange and bold, built-in calls green, Object teal and bold, numbers and null violet, comments
// grey). porting needs nothing: the real editor uses the real scheme.

export const ADWAITA_DARK = {
  comment: { color: '#777777' }, // def:comment, dark_1
  statement: { color: '#FFA348', bold: true }, // def:statement, orange_2 (keyword and operator map to it in def.lang)
  string: { color: '#5BC8AF' }, // def:string, teal_2
  constant: { color: '#7D8AC7' }, // def:constant, violet_2 (numbers, booleans, null)
  type: { color: '#5BC8AF', bold: true }, // def:type, teal_2
  identifier: { color: '#4E9A06' }, // def:identifier, chameleon_3 (builtins and functions map to it)
  preprocessor: { color: '#E66100' }, // def:preprocessor, orange_4
};

export const sourceviewCss = Object.entries(ADWAITA_DARK)
  .map(([k, v]) => `.sv-${k} { color: ${v.color};${v.bold ? ' font-weight: 700;' : ''} }`)
  .join('\n');

const KEYWORDS = new Set(
  ('async await break case catch class const continue debugger default delete do else export extends finally for ' +
    'from function get if import in instanceof let new of return set static super switch this throw try typeof var ' +
    'void while with yield').split(' '),
);
const CONSTANTS = new Set('null undefined true false NaN Infinity'.split(' '));
const TYPES = new Set('Object Array Number String Boolean Symbol BigInt Function Promise Map Set WeakMap WeakSet Error Date RegExp JSON'.split(' '));
const BUILTINS = new Set('Math console globalThis window document constructor'.split(' '));

const LANGS = { js: 'js', mjs: 'js', cjs: 'js', json: 'js', ts: 'js' };
export const languageOf = (path) => LANGS[(path ?? '').split('.').pop()?.toLowerCase()] ?? null;

const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const wrap = (cls, s) => `<span class="sv-${cls}">${esc(s)}</span>`;

// one pass, left to right: comments, strings, numbers, words. anything else passes through as plain text.
const TOKEN = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:\\.|[^'\\\n])*'?|"(?:\\.|[^"\\\n])*"?|`(?:\\.|[^`\\])*`?)|(\b(?:0[xXbBoO][\da-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)n?\b)|([A-Za-z_$][\w$]*)/g;

export function highlight(text, lang) {
  if (lang !== 'js') return esc(text);
  let out = '';
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    out += esc(text.slice(last, m.index));
    last = m.index + m[0].length;
    const [all, comment, string, number, word] = m;
    if (comment) out += wrap('comment', all);
    else if (string) out += wrap('string', all);
    else if (number) out += wrap('constant', all);
    else if (word) {
      const prev = text[m.index - 1];
      const call = /^\s*\(/.test(text.slice(last, last + 4));
      if (prev === '.' && call) out += wrap('identifier', all); // a method call (sqrt, map, assign)
      else if (prev === '.') out += esc(all);
      else if (KEYWORDS.has(all)) out += wrap('statement', all);
      else if (CONSTANTS.has(all)) out += wrap('constant', all);
      else if (TYPES.has(all)) out += wrap('type', all);
      else if (BUILTINS.has(all)) out += wrap('identifier', all);
      else out += esc(all);
    }
  }
  return out + esc(text.slice(last));
}

// the shell's parser: a line into lists of pipelines, as bash reads them (the subset the desktop's terminal needs).
//   words with 'single' and "double" quotes, backslash escapes, ~, $VAR / ${VAR} / $?, unquoted globs (* ? [..])
//   pipelines with |, joined by ; && ||, redirects > >> < 2> 2>> 2>&1, and # comments
// words aren't expanded here: expansion needs the shell's state at the moment the command runs (export x=1; echo $x),
// so a word is a list of parts the shell expands later (shell.js). pure.

export class ParseError extends Error {}

// a word part: { t: 'lit', s, q } (q: quoted, so no glob or split) | { t: 'var', name, q } | { t: 'tilde' }
// a command: { words: [part[]], redirs: [{ op, fd, word }] }
// the result: [{ pipeline: [command], then: ';' | '&&' | '||' | null }]
export function parse(line) {
  const tokens = tokenize(line);
  const list = [];
  let pipeline = [];
  let cmd = { words: [], redirs: [] };
  const endCmd = () => {
    if (!cmd.words.length && !cmd.redirs.length) {
      if (pipeline.length) throw new ParseError("syntax error near unexpected token `|'");
      return false;
    }
    pipeline.push(cmd);
    cmd = { words: [], redirs: [] };
    return true;
  };
  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i];
    if (tk.type === 'word') cmd.words.push(tk.parts);
    else if (tk.type === 'redir') {
      if (tk.op === '2>&1') { cmd.redirs.push({ op: '2>&1', fd: 2 }); continue; }
      const next = tokens[++i];
      if (!next || next.type !== 'word') throw new ParseError(`syntax error near unexpected token \`${next ? next.op : 'newline'}'`);
      cmd.redirs.push({ op: tk.op.replace(/^2/, ''), fd: tk.op.startsWith('2') ? 2 : tk.op === '<' ? 0 : 1, word: next.parts });
    } else if (tk.op === '|') {
      if (!endCmd()) throw new ParseError("syntax error near unexpected token `|'");
    } else {
      // ; && ||
      const had = endCmd();
      if (!had && !pipeline.length) {
        if (tk.op === ';' && !list.length) throw new ParseError("syntax error near unexpected token `;'");
        if (tk.op !== ';') throw new ParseError(`syntax error near unexpected token \`${tk.op}'`);
        continue;
      }
      list.push({ pipeline, then: tk.op });
      pipeline = [];
    }
  }
  endCmd();
  if (pipeline.length) list.push({ pipeline, then: null });
  else if (list.length && list.at(-1).then !== ';') throw new ParseError('syntax error: unexpected end of line');
  return list;
}

const OPS = ['2>&1', '2>>', '&&', '||', '>>', '2>', '|', ';', '>', '<'];

export function tokenize(line) {
  const tokens = [];
  let i = 0;
  const n = line.length;
  while (i < n) {
    const ch = line[i];
    if (ch === ' ' || ch === '\t' || ch === '\n') { i++; continue; }
    if (ch === '#') break; // a comment runs to the end
    // 2> counts only at a word's start
    const op = OPS.find((o) => line.startsWith(o, i));
    if (op) {
      tokens.push(op.includes('>') || op === '<' ? { type: 'redir', op } : { type: 'op', op });
      i += op.length;
      continue;
    }
    if (ch === '&') throw new ParseError("background jobs (&) aren't supported here");
    // a word
    const parts = [];
    let lit = '';
    let litQ = false;
    let quoted = false; // '' and "" make a word even when empty
    const flush = () => {
      if (lit) parts.push({ t: 'lit', s: lit, q: litQ });
      lit = '';
    };
    const pushLit = (s, q) => {
      if (lit && litQ !== q) flush();
      litQ = q;
      lit += s;
    };
    if (line[i] === '~' && (i + 1 === n || /[\s/;|&<>]/.test(line[i + 1]))) { parts.push({ t: 'tilde' }); i++; }
    while (i < n) {
      const c = line[i];
      if (/[\s;|&<>]/.test(c)) break;
      if (c === '\\') {
        if (i + 1 < n) pushLit(line[i + 1], true);
        i += 2;
      } else if (c === "'") {
        const end = line.indexOf("'", i + 1);
        if (end < 0) throw new ParseError('unexpected EOF while looking for matching `\'\'');
        pushLit(line.slice(i + 1, end), true);
        quoted = true;
        i = end + 1;
      } else if (c === '"') {
        i++;
        let closed = false;
        quoted = true;
        while (i < n) {
          const d = line[i];
          if (d === '"') { closed = true; i++; break; }
          if (d === '\\' && i + 1 < n && '"\\$`'.includes(line[i + 1])) { pushLit(line[i + 1], true); i += 2; continue; }
          if (d === '$') {
            const v = readVar(line, i);
            if (v) { flush(); parts.push({ t: 'var', name: v.name, q: true }); i = v.end; continue; }
          }
          pushLit(d, true);
          i++;
        }
        if (!closed) throw new ParseError('unexpected EOF while looking for matching `"\'');
      } else if (c === '$') {
        const v = readVar(line, i);
        if (v) { flush(); parts.push({ t: 'var', name: v.name, q: false }); i = v.end; }
        else { pushLit('$', false); i++; }
      } else {
        pushLit(c, false);
        i++;
      }
    }
    flush();
    if (!parts.length && quoted) parts.push({ t: 'lit', s: '', q: true });
    tokens.push({ type: 'word', parts });
  }
  return tokens;
}

function readVar(line, i) {
  if (line[i + 1] === '{') {
    const end = line.indexOf('}', i + 2);
    if (end < 0) throw new ParseError('bad substitution');
    return { name: line.slice(i + 2, end), end: end + 1 };
  }
  if (line[i + 1] === '?' || line[i + 1] === '$' || line[i + 1] === '0' || line[i + 1] === '#') return { name: line[i + 1], end: i + 2 };
  const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(line.slice(i + 1));
  return m ? { name: m[0], end: i + 1 + m[0].length } : null;
}

// a word's text with nothing expanded (for aliases, assignments, and completion)
export const rawWord = (parts) => parts.map((p) => (p.t === 'lit' ? p.s : p.t === 'tilde' ? '~' : `$${p.name}`)).join('');
export const hasGlob = (parts) => parts.some((p) => p.t === 'lit' && !p.q && /[*?[]/.test(p.s));

// a glob pattern (one path component) as a regex
export function globToRegex(pat) {
  let re = '^';
  for (let i = 0; i < pat.length; i++) {
    const ch = pat[i];
    if (ch === '*') re += '[^/]*';
    else if (ch === '?') re += '[^/]';
    else if (ch === '[') {
      const end = pat.indexOf(']', i + 1);
      if (end < 0) re += '\\[';
      else {
        let set = pat.slice(i + 1, end).replace(/\\/g, '\\\\');
        if (set.startsWith('!')) set = '^' + set.slice(1);
        re += `[${set}]`;
        i = end;
      }
    } else re += ch.replace(/[.+^${}()|\\]/g, '\\$&');
  }
  return new RegExp(re + '$');
}

// ansi colour codes, the way the shell's commands write colour and the terminal draws it. commands write sgr escapes
// (ESC[…m) as a real terminal's programs do; the terminal turns them into spans with the palette's classes. pure.

export const ESC = '\x1b[';
export const sgr = (...codes) => `${ESC}${codes.join(';')}m`;
export const RESET = sgr(0);
// a few names for the commands
export const c = {
  bold: (t) => `${sgr(1)}${t}${sgr(22)}`,
  dim: (t) => `${sgr(2)}${t}${sgr(22)}`,
  red: (t) => `${sgr(31)}${t}${sgr(39)}`,
  green: (t) => `${sgr(32)}${t}${sgr(39)}`,
  yellow: (t) => `${sgr(33)}${t}${sgr(39)}`,
  blue: (t) => `${sgr(34)}${t}${sgr(39)}`,
  magenta: (t) => `${sgr(35)}${t}${sgr(39)}`,
  cyan: (t) => `${sgr(36)}${t}${sgr(39)}`,
  grey: (t) => `${sgr(90)}${t}${sgr(39)}`,
  fg: (n, t) => `${sgr(n < 8 ? 30 + n : 82 + n)}${t}${sgr(39)}`,
};

export const strip = (s) => String(s).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
// the width a string takes on screen (escapes take none)
export const visibleLength = (s) => [...strip(s)].length;

const escapeHtml = (s) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

// a stateful converter: colour carries across chunks, as in a terminal. toHtml(chunk) → html.
export class AnsiHtml {
  constructor() {
    this.reset();
  }
  reset() {
    this.fg = null; // 0–15
    this.bg = null;
    this.bold = false;
    this.dim = false;
    this.italic = false;
    this.underline = false;
    this.inverse = false;
  }
  apply(codes) {
    if (!codes.length) codes = [0];
    for (let i = 0; i < codes.length; i++) {
      const n = codes[i];
      if (n === 0) this.reset();
      else if (n === 1) this.bold = true;
      else if (n === 2) this.dim = true;
      else if (n === 3) this.italic = true;
      else if (n === 4) this.underline = true;
      else if (n === 7) this.inverse = true;
      else if (n === 22) this.bold = this.dim = false;
      else if (n === 23) this.italic = false;
      else if (n === 24) this.underline = false;
      else if (n === 27) this.inverse = false;
      else if (n >= 30 && n <= 37) this.fg = n - 30;
      else if (n === 39) this.fg = null;
      else if (n >= 40 && n <= 47) this.bg = n - 40;
      else if (n === 49) this.bg = null;
      else if (n >= 90 && n <= 97) this.fg = n - 82;
      else if (n >= 100 && n <= 107) this.bg = n - 92;
      else if ((n === 38 || n === 48) && codes[i + 1] === 5) {
        // 256 colours: the first 16 map to the palette, the rest to the nearest of them (rare here)
        const v = codes[i + 2] ?? 7;
        if (n === 38) this.fg = v < 16 ? v : 7;
        else this.bg = v < 16 ? v : 0;
        i += 2;
      }
    }
  }
  classes() {
    const cls = [];
    if (this.inverse) {
      // inverse: the text takes the background's colour and the background the text's (finv / binv when default)
      cls.push(this.bg !== null ? `f${this.bg}` : 'finv', this.fg !== null ? `b${this.fg}` : 'binv');
    } else {
      if (this.fg !== null) cls.push(`f${this.fg}`);
      if (this.bg !== null) cls.push(`b${this.bg}`);
    }
    if (this.bold) cls.push('bd');
    if (this.dim) cls.push('dm');
    if (this.italic) cls.push('it');
    if (this.underline) cls.push('ul');
    return cls.join(' ');
  }
  toHtml(chunk) {
    let html = '';
    const re = /\x1b\[([0-9;?]*)([A-Za-z])/g;
    let last = 0;
    let m;
    const text = (t) => {
      if (!t) return;
      const cls = this.classes();
      html += cls ? `<span class="${cls}">${escapeHtml(t)}</span>` : escapeHtml(t);
    };
    while ((m = re.exec(chunk))) {
      text(chunk.slice(last, m.index));
      last = re.lastIndex;
      if (m[2] === 'm') this.apply(m[1] ? m[1].split(';').map(Number) : []);
      // other escapes (cursor movement) aren't drawn; the full-screen programs draw themselves
    }
    text(chunk.slice(last));
    return html;
  }
}

export { escapeHtml };

// a small markdown renderer for the browser's pages: the encyclopedia's articles, the repo's .md files on the code
// host, and file:// views. pure (strings in, html out). covers what the repo's own files use: headings, paragraphs,
// nested lists, fenced code, inline code, bold, italic, links, images, pipe tables, quotes and rules. raw html is
// escaped, never passed through.
//
//   markdown(text, { link: (href) => href })   link rewrites every link and image target (relative paths on the code host)

export const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const slug = (s) => s.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');

function inline(text, link) {
  // code spans first, held out of the rest
  const codes = [];
  let s = text.replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`);
  s = escapeHtml(s);
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, src) => `<img alt="${alt}" src="${escapeHtml(link(unescape(src)))}">`);
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, href) => `<a href="${escapeHtml(link(unescape(href)))}">${t}</a>`);
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^\w*])\*([^*\s][^*]*)\*(?!\w)/g, '$1<em>$2</em>');
  s = s.replace(/(^|[^\w])_([^_\s][^_]*)_(?!\w)/g, '$1<em>$2</em>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${escapeHtml(codes[+i])}</code>`);
}
// links were escaped with the rest; undo that for the target before rewriting it
const unescape = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

const LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;

export function markdown(src, { link = (h) => h } = {}) {
  const lines = String(src).replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  const para = [];
  const flush = () => {
    if (para.length) out.push(`<p>${inline(para.join(' '), link)}</p>`);
    para.length = 0;
  };
  while (i < lines.length) {
    const line = lines[i];
    // fenced code
    const fence = line.match(/^\s*(```|~~~)\s*([\w+-]*)/);
    if (fence) {
      flush();
      const body = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) body.push(lines[i++]);
      i++;
      out.push(`<pre><code${fence[2] ? ` data-lang="${escapeHtml(fence[2])}"` : ''}>${escapeHtml(body.join('\n'))}</code></pre>`);
      continue;
    }
    if (!line.trim()) { flush(); i++; continue; }
    const h = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (h) {
      flush();
      const html = inline(h[2], link);
      out.push(`<h${h[1].length} id="${slug(html)}">${html}</h${h[1].length}>`);
      i++;
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { flush(); out.push('<hr>'); i++; continue; }
    if (/^\s*>/.test(line)) {
      flush();
      const body = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ''));
      out.push(`<blockquote>${markdown(body.join('\n'), { link })}</blockquote>`);
      continue;
    }
    // a pipe table: a header row, then a |---| row
    if (line.includes('|') && i + 1 < lines.length && lines[i + 1].includes('|') && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1])) {
      flush();
      const cells = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => inline(c.trim().replace(/\\\|/g, '|'), link));
      const head = cells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(cells(lines[i++]));
      out.push(`<table><thead><tr>${head.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows
        .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }
    if (LIST.test(line)) {
      flush();
      const block = [];
      while (i < lines.length && (LIST.test(lines[i]) || (lines[i].trim() && /^\s+/.test(lines[i])) )) block.push(lines[i++]);
      out.push(list(block, link));
      continue;
    }
    para.push(line.trim());
    i++;
  }
  flush();
  return out.join('\n');
}

// a list block: items at the block's least indent; deeper lines belong to the item above (nested lists, wrapped text)
function list(block, link) {
  const indent = (l) => l.match(/^\s*/)[0].length;
  const base = Math.min(...block.filter((l) => LIST.test(l)).map(indent));
  const ordered = /^\s*\d/.test(block.find((l) => LIST.test(l) && indent(l) === base));
  const items = [];
  for (const l of block) {
    const m = l.match(LIST);
    if (m && indent(l) === base) items.push({ text: [m[3]], sub: [] });
    else if (items.length) {
      const it = items.at(-1);
      if (LIST.test(l) || it.sub.length) it.sub.push(l);
      else it.text.push(l.trim());
    }
  }
  const tag = ordered ? 'ol' : 'ul';
  return `<${tag}>${items.map((it) => `<li>${inline(it.text.join(' '), link)}${it.sub.length ? list(it.sub, link) : ''}</li>`).join('')}</${tag}>`;
}

// plain text of some html, for the search index and snippets
export const textOf = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/\s+/g, ' ').trim();

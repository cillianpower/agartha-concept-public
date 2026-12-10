// the browser's one live source: a wikipedia article, fetched from wikipedia's rest api (which allows cross-origin
// reads) only when the owner navigates to an en.wikipedia.org/wiki/… address. what comes back is sanitised to plain
// structure before it's shown: no scripts, styles, frames or event handlers; text, headings, links, lists, tables and
// images (by their https address). wiki links are rewritten to stay in the browser. needs a dom (DOMParser).
import { escapeHtml } from './markdown.js';

const KEEP = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'a', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption',
  'b', 'strong', 'i', 'em', 'code', 'pre', 'blockquote', 'sup', 'sub', 'br', 'hr', 'img', 'figure', 'figcaption', 'span', 'div', 'section', 'small', 'abbr', 'cite', 'q', 's', 'u', 'kbd', 'var', 'mark']);
const DROP = new Set(['script', 'style', 'link', 'meta', 'iframe', 'object', 'embed', 'noscript', 'form', 'input', 'button', 'select', 'textarea', 'svg', 'math', 'video', 'audio', 'base', 'template']);

export async function fetchWikipedia(title, { signal } = {}) {
  const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/html/${encodeURIComponent(title)}?redirect=true`, { signal, headers: { accept: 'text/html' } });
  if (!res.ok) throw new Error(res.status === 404 ? 'wikipedia has no article with that title' : `wikipedia answered ${res.status}`);
  const html = await res.text();
  return sanitise(html, title);
}

export function sanitise(html, title) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const heading = doc.querySelector('title')?.textContent?.trim() || title.replace(/_/g, ' ');
  // wikipedia's own clutter: edit links, navboxes, hidden metadata, reference lists' back-links
  doc.querySelectorAll('.mw-editsection, .navbox, .metadata, .mw-empty-elt, .noprint, [role="navigation"], .hatnote-container > .noprint').forEach((n) => n.remove());
  const out = clean(doc.body);
  return { title: heading, html: out.innerHTML };
}

function clean(root) {
  const fresh = document.createElement('div');
  const walk = (src, dst) => {
    for (const node of [...src.childNodes]) {
      if (node.nodeType === Node.TEXT_NODE) { dst.append(node.textContent); continue; }
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = node.tagName.toLowerCase();
      if (DROP.has(tag)) continue;
      if (!KEEP.has(tag)) { walk(node, dst); continue; } // unwrap, keep the text
      const el = document.createElement(tag);
      if (tag === 'a') {
        const href = rewrite(node.getAttribute('href') ?? '');
        if (href) el.setAttribute('href', href);
      } else if (tag === 'img') {
        const src = image(node.getAttribute('src'));
        if (!src) continue;
        el.setAttribute('src', src);
        el.setAttribute('alt', node.getAttribute('alt') ?? '');
        el.setAttribute('loading', 'lazy');
        const w = node.getAttribute('width');
        if (w && /^\d+$/.test(w)) el.setAttribute('width', w);
      } else if (tag === 'td' || tag === 'th') {
        for (const a of ['colspan', 'rowspan']) if (/^\d+$/.test(node.getAttribute(a) ?? '')) el.setAttribute(a, node.getAttribute(a));
      }
      if (tag === 'table' && node.classList.contains('infobox')) el.className = 'wp-infobox';
      if (/^h[1-6]$/.test(tag) && node.id) el.id = node.id.replace(/[^\w-]/g, '');
      walk(node, el);
      dst.append(el);
    }
  };
  walk(root, fresh);
  return fresh;
}

// ./Title and /wiki/Title stay in the browser (as live wikipedia pages); #notes stay on the page; http(s) links stay
function rewrite(href) {
  if (!href) return '';
  if (href.startsWith('#')) return href;
  if (href.startsWith('./')) return `https://en.wikipedia.org/wiki/${href.slice(2)}`;
  if (href.startsWith('/wiki/')) return `https://en.wikipedia.org${href}`;
  if (href.startsWith('//')) return `https:${href}`;
  if (/^https?:\/\//.test(href)) return href;
  return '';
}
function image(src) {
  if (!src) return '';
  if (src.startsWith('//')) return `https:${src}`;
  return /^https:\/\//.test(src) ? src : '';
}

export function livePage(url, { title, html }) {
  return {
    url, site: 'wikipedia', title: `${title} — wikipedia`,
    html: `<div class="wp"><p class="wp-live">live from wikipedia · <a href="${escapeHtml(url)}">${escapeHtml(url.replace(/^https:\/\//, ''))}</a> · text under cc by-sa 4.0</p><h1>${escapeHtml(title)}</h1>${html}</div>`,
  };
}

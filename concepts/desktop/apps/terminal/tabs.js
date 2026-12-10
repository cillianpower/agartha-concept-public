// ghostty's tabs. ghostty on linux keeps them in libadwaita's tab bar; with window-decoration off there is no header
// bar, and the tab bar shows only while there are two tabs or more (window-show-tab-bar = auto), so a lone terminal is
// all terminal. the bar grows in on the surface spring when a second tab opens and folds away when it closes. drawn as
// libagartha's aqua tab bar:
// 32 tall, tabs 22 sharing the width, the open one lit and sliding between tabs (sliding-selection), a tab's × on
// hover. keys: ctrl+t, ctrl+w, ctrl+tab and ctrl+shift+tab, ctrl+pageup/pagedown. args.tabs opens that many (captures).
import { Spring } from '../../../../src/lib/spring.js';
import { slideSelection } from '../../../../src/lib/gtk/slide.js';
import tokens from '../../../../tokens/agartha.json';
import './tabs.css';

const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** ctx is the app's (apps/index.js); make(ctx) makes one terminal in a tab's page */
export function tabbed(ctx, make) {
  const host = ctx.el;
  host.classList.add('tabhost');
  host.innerHTML = '<div class="tabbar gtk-app"><div class="tabs"></div><button class="newtab" title="new tab (ctrl+t)">+</button></div><div class="pages"></div>';
  const bar = host.querySelector('.tabbar'), tabsEl = host.querySelector('.tabs'), pages = host.querySelector('.pages');
  const spring = new Spring({ value: [0], ...tokens.motion.surface });
  const tabs = [];
  let active = null, n = 0, raf = 0, last = 0;
  slideSelection(tabsEl);

  const show = () => tabs.length > 1;
  function paint() {
    tabsEl.innerHTML = tabs.map((t) => `<div class="tab" data-tab="${t.id}" aria-selected="${t === active}"><i class="x" title="close tab">×</i><span>${esc(t.title)}</span></div>`).join('');
    for (const t of tabs) t.page.hidden = t !== active;
    ctx.win.setTitle(active?.title ?? 'Ghostty');
  }
  function open(args = {}) {
    const page = document.createElement('div');
    page.className = 'page';
    pages.append(page);
    const t = { id: ++n, title: 'Ghostty', page };
    const win = { ...ctx.win, id: `${ctx.win.id}-${t.id}`, setTitle: (x) => { t.title = x; paint(); }, close: () => close(t),
      isFocused: () => ctx.win.isFocused() && active === t, newTab: () => open(), closeTab: () => close(active) };
    tabs.push(t);
    t.inst = make({ ...ctx, el: page, args, win }) ?? {};
    pick(t);
    return t;
  }
  function close(t) {
    if (!t) return;
    if (tabs.length < 2) { ctx.win.close(); return; } // the last tab closes the window, as ghostty does
    const i = tabs.indexOf(t);
    t.inst.destroy?.(); t.page.remove();
    tabs.splice(i, 1);
    pick(tabs[Math.min(i, tabs.length - 1)]);
  }
  function pick(t) {
    if (active && active !== t) active.inst.blur?.();
    active = t;
    paint(); grow();
    if (ctx.win.isFocused?.()) requestAnimationFrame(() => t.inst.focus?.());
  }
  function frame(now) {
    spring.advance(Math.min(0.05, (now - last) / 1000)); last = now;
    const v = Math.max(0, spring.value[0]);
    bar.style.height = `${32 * v}px`;
    bar.style.opacity = String(Math.min(1, v * 1.4));
    pages.style.top = `${32 * v}px`;
    raf = spring.running ? requestAnimationFrame(frame) : 0;
  }
  function grow() {
    spring.retarget([show() ? 1 : 0]);
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }
  bar.addEventListener('click', (e) => {
    if (e.target.closest('.newtab')) return open();
    const tab = e.target.closest('.tab'); if (!tab) return;
    const t = tabs.find((x) => x.id === +tab.dataset.tab);
    if (e.target.closest('.x')) close(t); else pick(t);
  });
  host.addEventListener('keydown', (e) => {
    if (!e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    const step = (d) => pick(tabs[(tabs.indexOf(active) + d + tabs.length) % tabs.length]);
    const act = { t: () => open(), w: () => close(active), tab: () => step(e.shiftKey ? -1 : 1), pagedown: () => step(1), pageup: () => step(-1) }[k];
    if (!act || (k === 't' && e.shiftKey) || (k === 'w' && e.shiftKey)) return; // ctrl+shift+t / w send the control code (the dotfiles)
    e.preventDefault(); e.stopPropagation(); act();
  }, true);

  const { tabs: count = 1, ...first } = ctx.args ?? {};
  open(first);
  for (let i = 1; i < count; i++) open(i === 1 ? { cwd: '~/Documents' } : {});
  if (tabs.length > 1) pick(tabs[0]);
  return {
    focus: () => active?.inst.focus?.(),
    blur: () => active?.inst.blur?.(),
    destroy: () => { cancelAnimationFrame(raf); tabs.forEach((t) => t.inst.destroy?.()); },
    newTab: () => open(),
  };
}

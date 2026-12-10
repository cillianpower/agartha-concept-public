// widgets: every component adwaita.css draws, on one page, to judge libagartha against adwaita (gtk4-widget-factory's
// job). the style switch in the headerbar is the same as the controls column's and settings' appearance page.
import { icon, h, esc, gtkRoot, headerbar, button, switchHtml, checkHtml, radioHtml, scaleHtml, wireControls, popoverMenu, toast, dialog } from '../../../src/lib/gtk/ui.js';
import './widgets.css';


export default {
  id: 'widgets',
  label: 'Widget Factory',
  about: 'every gtk component, to compare libagartha and adwaita',
  keywords: ['gtk', 'adwaita', 'libagartha', 'components', 'demo'],
  toolkit: 'gtk',
  create(ctx) {
    const { win } = ctx;
    const root = gtkRoot(ctx.el, 'widgets');
    const screen = () => root.closest('.screen') ?? root;

    const g = (title, body, desc = '') => `<div class="g-group"><div class="head"><span class="heading">${title}</span>${desc ? `<span class="caption">${desc}</span>` : ''}</div>${body}</div>`;

    root.style.display = 'flex';
    root.style.flexDirection = 'column';
    root.innerHTML = `<div class="g-content-pane">${headerbar({
      start: button('', { ic: 'menu', cls: 'flat', attrs: 'data-act="menu" aria-label="menu"' }),
      title: 'Widget Factory',
    })}
    <div class="g-banner" data-banner><span class="msg">a banner: one line of state, one action</span>${button('Dismiss', { attrs: 'data-act="banner"' })}</div>
    <div class="g-scroll g-view wf-page"><div class="g-clamp"><div class="cols">
      <div>
        ${g('Buttons', `<div class="line">${button('Button')}${button('Flat', { cls: 'flat' })}${button('Suggested', { cls: 'suggested' })}${button('Destructive', { cls: 'destructive' })}</div>
          <div class="line">${button('', { ic: 'edit', attrs: 'aria-label="edit"' })}${button('', { ic: 'search', cls: 'flat', attrs: 'aria-label="search"' })}${button('', { ic: 'plus', cls: 'circular', attrs: 'aria-label="add"' })}
            <span class="g-linked">${button('Left')}${button('Middle', { attrs: 'aria-pressed="true"' })}${button('Right')}</span>${button('Disabled', { attrs: 'disabled' })}</div>
          <div class="line">${button('Pill', { cls: 'pill suggested' })}${button('Pill', { cls: 'pill' })}</div>`, 'one fill, the primary action')}
        ${g('Entries', `<label class="g-entry"><input placeholder="Entry"></label>
          <label class="g-entry">${icon('search')}<input placeholder="Search"></label>
          <div class="line"><span class="g-spin">${button('', { ic: 'minus', attrs: 'data-spin="-1" aria-label="less"' })}<input value="42" data-spinv>${button('', { ic: 'plus', attrs: 'data-spin="1" aria-label="more"' })}</span>
            ${button('Choice one', { cls: 'g-dropdown', attrs: 'data-act="dropdown"' })}</div>`)}
        ${g('Toggles', `<div class="line">${switchHtml(true)}${switchHtml(false)}<span class="g-checkrow">${checkHtml(true)}<span>Check</span></span><span class="g-checkrow">${checkHtml(false)}<span>Check</span></span></div>
          <div class="line">${['One', 'Two', 'Three'].map((l, i) => `<span class="g-checkrow">${radioHtml(i === 0, 'data-group="r"')}<span>${l}</span></span>`).join('')}</div>`, 'the track carries the state')}
        ${g('Sliders and progress', `<div class="line">${scaleHtml(40)}</div><div class="line">${scaleHtml(75)}</div>
          <div class="line"><div class="g-progress" style="flex:1"><i style="width:60%"></i></div><div class="g-spinner"></div></div>`)}
        ${g('Type', `<div class="levels"><span class="title-1">Title 1</span><span class="title-2">Title 2</span><span class="title-4">Title 4</span>
          <span class="heading">Heading</span><span>Body: the quick brown fox jumps over the lazy dog</span>
          <span class="dim">Secondary: supplementary information</span><span class="dimmer">Tertiary: off, empty, disabled</span>
          <span class="caption">Caption</span><span class="monospace">monospace 0123456789</span></div>`, 'three levels')}
      </div>
      <div>
        ${g('Boxed list', `<div class="g-list">
          <div class="g-row"><div class="text"><span>Switch row</span><span class="subtitle">a subtitle</span></div>${switchHtml(true)}</div>
          <div class="g-row activatable" data-act="toast"><div class="text"><span>Action row</span><span class="subtitle">shows a toast</span></div><div class="suffix">${icon('chevron')}</div></div>
          <div class="g-row"><div class="text"><span>Check row</span></div>${checkHtml(true)}</div>
          <div class="g-row"><div class="text"><span>Combo row</span></div>${button('Automatic', { cls: 'flat g-dropdown', attrs: 'data-act="dropdown" style="min-width:0"' })}</div>
          <div class="g-row"><div class="text"><span>Slider row</span></div>${scaleHtml(30)}</div></div>`)}
        ${g('Card', `<div class="g-list card-demo"><span class="heading">A card</span><span class="dim">cards hold content that belongs together. libagartha drops the shadow.</span></div>`)}
        ${g('Popover menu', `<div class="stage" data-stage></div>`, 'translucent and blurred in libagartha (open)')}
        ${g('Tabs', `<div class="tabs-demo"><div class="g-tabbar">${['notes.md', 'main.js', 'style.css'].map((t, i) => `<div class="g-tab" data-tab aria-selected="${i === 0}"><span class="label">${t}</span>${button('', { ic: 'close', attrs: 'aria-label="close tab"' })}</div>`).join('')}</div><div class="body"></div></div>`)}
        ${g('Dialogs and toasts', `<div class="line">${button('Alert Dialog', { attrs: 'data-act="dialog"' })}${button('Toast', { attrs: 'data-act="toast"' })}${button('Context Menu', { attrs: 'data-act="ctx"' })}</div>`)}
      </div>
    </div></div></div></div>`;

    // a menu drawn open, in place, so it can be judged without a click
    const stage = root.querySelector('[data-stage]');
    stage.innerHTML = `<div class="g-popover menu" style="position:absolute"><div class="g-menuitem">Open</div><div class="g-menuitem sel">Rename…<span class="accel">F2</span></div><div class="g-menusep"></div><div class="g-menuitem destructive">Move to Trash<span class="accel">Delete</span></div></div>`;

    wireControls(root);
    root.addEventListener('click', (e) => {
      const t = e.target.closest('[data-act], [data-close], [data-mode], [data-spin], [data-tab]');
      if (!t) return;
      const d = t.dataset;
      if (d.close != null) return win.close();
      if (d.spin) { const inp = root.querySelector('[data-spinv]'); inp.value = (+inp.value || 0) + +d.spin; return; }
      if (d.tab != null) { root.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === t))); return; }
      ({
        banner: () => root.querySelector('[data-banner]').remove(),
        toast: () => toast(root, 'A toast, with an action', { action: 'Undo' }),
        dialog: () => dialog(root, { heading: 'Discard Changes?', body: 'Unsaved changes will be permanently lost.', actions: [{ label: 'Cancel' }, { label: 'Discard', style: 'destructive' }, { label: 'Save', style: 'suggested' }] }),
        dropdown: () => popoverMenu(root, t, ['Choice one', 'Choice two', 'Choice three'].map((l) => ({ label: l, action: () => (t.textContent = l) }))),
        ctx: () => popoverMenu(root, t, [{ label: 'Cut', accel: 'Ctrl+X' }, { label: 'Copy', accel: 'Ctrl+C' }, { label: 'Paste', accel: 'Ctrl+V', disabled: true }, 'sep', { label: 'Delete', destructive: true }]),
        menu: () => popoverMenu(root, t, [{ label: 'Keyboard Shortcuts' }, { label: 'About Widget Factory', action: () => dialog(root, { heading: 'Widget Factory', body: 'every component of adwaita.css, to judge libagartha’s changes one at a time.' }) }]),
      })[d.act]?.();
    });
    return {
      focus() {},
      destroy() {},
    };
  },
};

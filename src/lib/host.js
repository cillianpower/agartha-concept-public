// the mac host (host/mac): the page runs full-bleed in a window that covers the notch, and keys and trackpad gestures
// that macos would act on arrive as `agartha-host` events. browser testing never sets this: a concept shows its stage
// (with the notch framed) unless the page is hosted or the url has ?host=1 (to check the full-bleed look in a browser).
//
// the host sets window.agarthaHost before the page loads. the forwarded keys are re-dispatched as keydown/keyup at the
// focused element, so a concept's ordinary key handlers work in both modes.

const params = new URLSearchParams(location.search);
export const hosted = globalThis.agarthaHost === true || params.has('host');

// macos virtual key codes (ANSI) for the keys concepts use; everything else comes from the characters.
// (every key the desktop's chords read by code: the letters, the digits and the punctuation)
const CODES = { 0: 'KeyA', 1: 'KeyS', 2: 'KeyD', 3: 'KeyF', 4: 'KeyH', 5: 'KeyG', 6: 'KeyZ', 7: 'KeyX', 8: 'KeyC', 9: 'KeyV', 11: 'KeyB', 12: 'KeyQ', 13: 'KeyW', 14: 'KeyE', 15: 'KeyR', 16: 'KeyY', 17: 'KeyT', 31: 'KeyO', 32: 'KeyU', 34: 'KeyI', 35: 'KeyP', 37: 'KeyL', 38: 'KeyJ', 40: 'KeyK', 45: 'KeyN', 46: 'KeyM', 18: 'Digit1', 19: 'Digit2', 20: 'Digit3', 21: 'Digit4', 22: 'Digit6', 23: 'Digit5', 25: 'Digit9', 26: 'Digit7', 28: 'Digit8', 29: 'Digit0', 24: 'Equal', 27: 'Minus', 30: 'BracketRight', 33: 'BracketLeft', 39: 'Quote', 41: 'Semicolon', 42: 'Backslash', 43: 'Comma', 44: 'Slash', 47: 'Period', 48: 'Tab', 49: 'Space', 50: 'Backquote' };
const SPECIAL = { 123: 'ArrowLeft', 124: 'ArrowRight', 125: 'ArrowDown', 126: 'ArrowUp', 115: 'Home', 119: 'End', 53: 'Escape', 36: 'Enter', 48: 'Tab', 51: 'Backspace', 116: 'PageUp', 121: 'PageDown', 117: 'Delete' };

// what a key does in a text field, for keys the browser didn't type: a character, backspace, delete, enter
function typeInto(el, key) {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) || el.readOnly || el.disabled) return;
  let a = el.selectionStart, b = el.selectionEnd;
  if (a == null) return;
  let text = null;
  if (key.length === 1) text = key;
  else if (key === 'Enter' && el instanceof HTMLTextAreaElement) text = '\n';
  else if (key === 'Enter') return void el.form?.requestSubmit();
  else if (key === 'Backspace') { if (a === b) a = Math.max(0, a - 1); text = ''; }
  else if (key === 'Delete') { if (a === b) b = Math.min(el.value.length, b + 1); text = ''; }
  else if (key === 'ArrowLeft' || key === 'ArrowRight') { const p = Math.max(0, Math.min(el.value.length, (key === 'ArrowLeft' ? a : b) + (a !== b ? 0 : key === 'ArrowLeft' ? -1 : 1))); return el.setSelectionRange(p, p); }
  if (text === null) return;
  el.setRangeText(text, a, b, 'end');
  el.dispatchEvent(new InputEvent('input', { bubbles: true, data: text || null, inputType: text ? 'insertText' : 'deleteContentBackward' }));
}

if (hosted) {
  document.documentElement.dataset.host = '';
  const style = document.createElement('style');
  // the stage's hints and review panel are for the browser, not the mac host
  style.textContent = '[data-host] .keys, [data-host] .review, [data-host] .gestures, [data-host] .controls { display: none !important; }';
  document.head.append(style);

  // CGEvent types: 10 key down, 11 key up. the host forwards the unmodified characters, the mac's virtual key code
  // (for the layout-independent `code`) and the modifier flags, so a concept reads command/option as meta/alt.
  // the fn key as super. the owner's mac swaps command and globe (keyboard settings, modifier keys), so the physical
  // command keys, where agartha's super is, arrive as fn. fn is tracked by its own press (key 63, or 179 on a globe
  // key), not by the flag, which macos also sets on every arrow; while it is held it is super, and the keys fn makes of
  // the arrows and backspace (home, end, page up and down, forward delete) are the arrows and backspace again
  let fnHeld = false;
  const UNFN = { 115: 123, 119: 124, 116: 126, 121: 125, 117: 51 };
  addEventListener('agartha-host', (e) => {
    const d = e.detail ?? {};
    if (d.type === 12 && (d.keyCode === 63 || d.keyCode === 179)) fnHeld = !!((d.flags ?? 0) & 0x800000);
    if (d.type === 10 || d.type === 11) {
      const f = d.flags ?? 0;
      if (fnHeld && UNFN[d.keyCode] != null) d.keyCode = UNFN[d.keyCode];
      const init = {
        key: SPECIAL[d.keyCode] ?? d.characters ?? '',
        code: CODES[d.keyCode] ?? SPECIAL[d.keyCode] ?? '',
        repeat: !!d.repeat,
        metaKey: !!(f & 0x100000) || fnHeld, // command, or fn in its place
        ctrlKey: !!(f & 0x40000), // control
        altKey: !!(f & 0x80000), // option
        shiftKey: !!(f & 0x20000), // shift
      };
      // the key goes to whatever has focus and bubbles from there, as a real one does (2026-12-09: so the terminal's
      // pty and the fields get typing while the host is armed). a forwarded event is untrusted, so the browser won't
      // type it into a field itself: typeInto does the plain cases.
      const el = document.activeElement && document.activeElement !== document.body ? document.activeElement : window;
      const down = d.type === 10;
      const went = el.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { ...init, bubbles: true, cancelable: true }));
      if (down && went && !init.metaKey && !init.ctrlKey) typeInto(el, init.key);
    } else if (d.type === 22) {
      // two-finger trackpad scroll (and the wheel): the page gets it as a wheel event, as in a browser
      dispatchEvent(new WheelEvent('wheel', { deltaX: d.dx ?? 0, deltaY: d.dy ?? 0 }));
    }
  });
}

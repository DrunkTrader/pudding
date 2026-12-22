// Browser key codes (KeyboardEvent.code) to Windows virtual keys, and to names people recognise.
const VK = {
  ControlLeft: 0xA2, ControlRight: 0xA3, AltLeft: 0xA4, AltRight: 0xA5, ShiftLeft: 0xA0, ShiftRight: 0xA1, MetaLeft: 0x5B, MetaRight: 0x5C,
  Space: 0x20, CapsLock: 0x14, Tab: 9, Enter: 13, NumpadEnter: 13, Backspace: 8, Delete: 0x2E, Insert: 0x2D, Home: 0x24, End: 0x23,
  PageUp: 0x21, PageDown: 0x22, ArrowLeft: 0x25, ArrowUp: 0x26, ArrowRight: 0x27, ArrowDown: 0x28,
  ScrollLock: 0x91, Pause: 0x13, NumLock: 0x90, ContextMenu: 0x5D,
  Semicolon: 0xBA, Equal: 0xBB, Comma: 0xBC, Minus: 0xBD, Period: 0xBE, Slash: 0xBF, Backquote: 0xC0,
  BracketLeft: 0xDB, Backslash: 0xDC, BracketRight: 0xDD, Quote: 0xDE,
  NumpadMultiply: 0x6A, NumpadAdd: 0x6B, NumpadSubtract: 0x6D, NumpadDecimal: 0x6E, NumpadDivide: 0x6F
};
const SYMBOL = { BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`' };
const RANGES = [[/^F([1-9]|1\d|2[0-4])$/, n => 0x6F + +n], [/^Key([A-Z])$/, c => c.charCodeAt(0)], [/^Digit(\d)$/, n => 0x30 + +n], [/^Numpad(\d)$/, n => 0x60 + +n]];

function vk(code) {
  if (Object.hasOwn(VK, code)) return VK[code];
  for (const [re, to] of RANGES) { const m = re.exec(code); if (m) return to(m[1]); }
  return 0;
}

const label = code => SYMBOL[code] || code
  .replace(/^(Control|Alt|Shift|Meta)(Left|Right)$/, (_, k, side) => `${side} ${{ Control: 'Ctrl', Meta: 'Win' }[k] || k}`)
  .replace(/^(Key|Digit)/, '')
  .replace(/([a-z])([A-Z\d])/g, '$1 $2');

module.exports = { vk, label };

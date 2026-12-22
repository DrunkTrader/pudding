const test = require('node:test'), assert = require('node:assert/strict');
const { vk, label } = require('../src/keys');

test('keyboard codes map to Windows virtual keys', () => {
  const want = { ControlLeft: 0xA2, AltRight: 0xA5, KeyA: 0x41, Digit7: 0x37, Numpad3: 0x63, F9: 0x78, F24: 0x87, BracketLeft: 0xDB, CapsLock: 0x14 };
  for (const [code, n] of Object.entries(want)) assert.equal(vk(code), n, code);
  for (const code of ['Nope', 'F25', '', 'constructor', undefined]) assert.equal(vk(code), 0);
});

test('labels read like the keys on the keyboard', () => {
  assert.deepEqual(['ControlLeft', 'MetaRight', 'KeyA', 'F9', 'BracketLeft', 'CapsLock'].map(label), ['Left Ctrl', 'Right Win', 'A', 'F9', '[', 'Caps Lock']);
});

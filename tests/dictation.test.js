const test = require('node:test'), assert = require('node:assert/strict');
const createDictation = require('../src/dictation');

// A 16 kHz, 16-bit mono WAV of the given length.
const wav = secs => Buffer.alloc(44 + secs * 32000);

function setup(over = {}) {
  const log = { shown: [], pasted: [], saved: [] };
  const on = createDictation({
    audio: () => wav(2),
    groq: { transcribe: async () => 'um send the report tomorrow press enter', chat: async () => '' },
    listener: { paste: async (text, enter) => { log.pasted.push([text, enter]); }, selection: async () => '' },
    store: { state: { mode: 'clean', dict: [], snips: [] }, add: (raw, out) => log.saved.push(out) },
    show: (phase, note) => log.shown.push(note ? `${phase}: ${note}` : phase),
    ...over
  });
  return { on, log };
}

test('hold, speak, release: the clean text is pasted and saved', async () => {
  const { on, log } = setup();
  on('down'); await on('saved');
  assert.deepEqual(log.shown, ['rec', 'busy', 'done']);
  assert.deepEqual(log.pasted, [['Send the report tomorrow.', true]]);
  assert.deepEqual(log.saved, ['Send the report tomorrow.']);
});

test('a tap is ignored without an error', async () => {
  const { on, log } = setup({ audio: () => wav(0.2) });
  on('down'); await on('saved');
  assert.deepEqual(log.shown, ['rec', 'idle']);
});

test('double-tap shows that recording is locked on', () => {
  const { on, log } = setup();
  on('down'); on('locked');
  assert.deepEqual(log.shown, ['rec', 'locked']);
});

test('a press while the last one is still working does not disturb it', async () => {
  let release; const gate = new Promise(r => { release = r; });
  const { on, log } = setup({ groq: { transcribe: async () => { await gate; return 'hello there'; } } });
  on('down'); const first = on('saved');
  on('down'); on('locked'); await on('saved');
  release(); await first;
  assert.deepEqual(log.shown, ['rec', 'busy', 'done']);
  assert.equal(log.pasted.length, 1);
});

test('silence and failures are explained, and the next dictation works', async () => {
  const replies = [async () => '', async () => { throw new Error('No internet.'); }, async () => 'hello there'];
  const { on, log } = setup({ groq: { transcribe: () => replies.shift()() } });
  for (let i = 0; i < 3; i++) { on('down'); await on('saved'); }
  assert.deepEqual(log.shown.filter(s => s !== 'rec' && s !== 'busy'), ["error: Didn't catch that. Check your microphone.", 'error: No internet.', 'done']);
});

test('if pasting fails, the text is still saved', async () => {
  const { on, log } = setup({ listener: { paste: async () => { throw new Error('blocked'); }, selection: async () => '' } });
  on('down'); await on('saved');
  assert.deepEqual(log.saved, ['Send the report tomorrow.']);
  assert.match(log.shown.at(-1), /^error: .*saved/i);
});

test('nothing but a filler is "didn\'t catch that"; nothing but "press enter" just presses Enter', async () => {
  const replies = ['um', 'press enter'];
  const { on, log } = setup({ groq: { transcribe: async () => replies.shift() } });
  for (let i = 0; i < 2; i++) { on('down'); await on('saved'); }
  assert.match(log.shown[2], /Didn't catch that/);
  assert.deepEqual(log.pasted, [['', true]]);
  assert.deepEqual(log.saved, []);
});

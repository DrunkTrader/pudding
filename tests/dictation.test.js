const test = require('node:test'), assert = require('node:assert/strict');
const createDictation = require('../src/dictation');

// A 16 kHz, 16-bit mono WAV of the given length.
const wav = secs => Buffer.alloc(44 + secs * 32000);

function setup(over = {}) {
  const log = { shown: [], pasted: [], saved: [] };
  const { on, retry, missed } = createDictation({
    audio: () => wav(2),
    groq: { transcribe: async () => 'um send the report tomorrow press enter', chat: async () => '' },
    listener: { paste: async (text, enter) => { log.pasted.push([text, enter]); }, selection: async () => '' },
    store: { state: { mode: 'clean', dict: [], snips: [] }, add: (raw, out) => log.saved.push(out) },
    show: (phase, note, canRetry) => log.shown.push((note ? `${phase}: ${note}` : phase) + (canRetry ? ' [retry]' : '')),
    ...over
  });
  return { on, retry, missed, log };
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
  assert.deepEqual(log.shown.filter(s => s !== 'rec' && s !== 'busy'), ["error: Didn't catch that. Check your microphone.", 'error: No internet. [retry]', 'done']);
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

const offline = async () => { throw new Error('No internet.'); };

test('a recording that never got through can be tried again, and is pasted then', async () => {
  const replies = [offline, offline, async () => 'hello there'];
  const heard = [];
  const { on, retry, missed, log } = setup({ groq: { transcribe: w => { heard.push(w); return replies.shift()(); } } });
  on('down'); await on('saved');
  assert.equal(missed(), true);
  await retry(true);
  assert.equal(missed(), true, 'still kept after a second failure');
  await retry(true);
  assert.equal(missed(), false);
  assert.equal(new Set(heard).size, 1, 'the same recording each time');
  assert.deepEqual(log.shown, ['rec', 'busy', 'error: No internet. [retry]', 'busy', 'error: No internet. [retry]', 'busy', 'done']);
  assert.deepEqual(log.pasted, [['Hello there.', false]]);
  await retry(true);
  assert.equal(log.pasted.length, 1, 'nothing left to retry');
});

test('a retry can save the text without pasting it', async () => {
  const replies = [offline, async () => 'hello there press enter'];
  const { on, retry, log } = setup({ groq: { transcribe: () => replies.shift()() } });
  on('down'); await on('saved'); await retry(false);
  assert.deepEqual(log.saved, ['Hello there.']);
  assert.deepEqual(log.pasted, []);
});

test('retry waits its turn while you are recording or it is already working', async () => {
  const replies = [offline, async () => 'hello there'];
  const { on, retry, log } = setup({ groq: { transcribe: () => replies.shift()() } });
  on('down'); await on('saved');
  on('down'); await retry(true);
  assert.equal(replies.length, 1);
  const working = on('saved'); await retry(true); await working;
  assert.equal(log.pasted.length, 1);
});

test('no retry when there is nothing to send again', async () => {
  let wavs = [() => wav(2), () => { throw new Error("Couldn't record."); }];
  const { on, missed, log } = setup({ audio: () => wavs.shift()(), groq: { transcribe: offline } });
  on('down'); await on('saved');
  on('down'); await on('saved');
  assert.equal(log.shown.at(-1), "error: Couldn't record.");
  assert.equal(missed(), true, 'the earlier recording is still there');
});

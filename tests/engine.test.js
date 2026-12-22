const test = require('node:test'), assert = require('node:assert/strict');
const E = require('../src/engine');

const LONG = 'this is a much longer dictation that has plenty of words in it';
const ctx = (over = {}) => ({ mode: 'clean', dict: [{ from: 'n eight n', to: 'n8n' }], snips: [{ trigger: 'my link', text: 'https://x.test' }], ...over });
const io = (chat, selection = async () => '') => ({ chat, selection });
const never = io(() => assert.fail('the AI should not be called'));

/* ---------- text rules ---------- */
test('replace swaps whole words only, in any case', () => {
  const pairs = [['n eight n', 'n8n'], ['go', 'Go']];
  assert.equal(E.replace('use N eight N today, go ahead, goal', pairs), 'use n8n today, Go ahead, goal');
});

test('replace treats both sides literally, never as a pattern', () => {
  assert.equal(E.replace('price', [['price', 'cost $& $1']]), 'cost $& $1');
  assert.equal(E.replace('ok c.t cat', [['c.t', 'X']]), 'ok X cat');
});

test('replace works on phrases that start or end with punctuation, or are not Latin', () => {
  assert.equal(E.replace('i write c++ daily', [['c++', 'C++']]), 'i write C++ daily');
  assert.equal(E.replace('je suis à paris', [['à paris', 'in Paris']]), 'je suis in Paris');
});

test('basic removes fillers and fixes punctuation', () => {
  assert.equal(E.basic('um so like send it tomorrow'), 'So like send it tomorrow.');
  assert.equal(E.basic('  '), '');
  assert.equal(E.basic('Already done!'), 'Already done!');
});

test('parity with the Rattle port (src/rattle/text.rs): same inputs, same outputs', () => {
  // If you change one of these, change the matching test in text.rs.
  assert.equal(E.basic('uh, ummm so  ok'), 'So ok.');
  assert.equal(E.basic('umbrella and uhura'), 'Umbrella and uhura.');
  assert.equal(E.basic('the term is erm'), 'The term is.');
  assert.equal(E.words('  one  two\nthree '), 3);
});

/* ---------- plan ---------- */
test('"Hey Pudding" routes to a command; the bare word does not', () => {
  assert.deepEqual(E.plan('Hey Pudding, make this formal', ctx()), { command: 'make this formal' });
  assert.equal(E.plan('okay pudding write a haiku', ctx()).command, 'write a haiku');
  assert.equal(E.plan('pudding is tasty', ctx()).command, undefined);
  assert.equal(E.plan('hey puddings are tasty', ctx()).command, undefined);
});

test('the AI is used for long text, corrections and lists, and never in Raw', () => {
  assert.equal(E.plan('um send it tomorrow', ctx()).ai, false);
  assert.equal(E.plan(LONG, ctx()).ai, true);
  assert.equal(E.plan('coffee at 2 actually 3', ctx()).ai, true);
  assert.equal(E.plan('first milk second eggs', ctx()).ai, true);
  assert.equal(E.plan('1 eggs, 2 milk, 3 bread', ctx()).ai, true); // Whisper writes spoken numbers as digits
  assert.equal(E.plan('meet at 1 on May 12', ctx()).ai, false);
  assert.equal(E.plan('hi there', ctx({ mode: 'email' })).ai, true);
  assert.equal(E.plan(LONG, ctx({ mode: 'raw' })).ai, false);
});

test('voice commands: enter and a trailing break are lifted out of the text', () => {
  const p = E.plan('thanks for the update new paragraph press enter', ctx());
  assert.equal(p.enter, true);
  assert.equal(p.trail, '\n\n');
  assert.equal(p.text, 'thanks for the update');
});

/* ---------- run ---------- */
test('run: short dictations are cleaned locally', async () => {
  assert.deepEqual(await E.run('um send it to n eight n press enter', ctx(), never), { out: 'Send it to n8n.', enter: true });
  assert.equal((await E.run('sounds good new line thanks', ctx(), never)).out, 'Sounds good\nThanks.');
});

test('run: Raw keeps the words, but still applies dictionary and snippets', async () => {
  assert.equal((await E.run('um use n eight n and my link', ctx({ mode: 'raw' }), never)).out, 'um use n8n and https://x.test');
});

test('run: the prompt carries the style, the terms and the text', async () => {
  let seen;
  await E.run(LONG, ctx({ mode: 'email' }), io(async (prompt, big) => { seen = { prompt, big }; return 'x'; }));
  assert.match(seen.prompt, /email body/);
  assert.match(seen.prompt, /exactly: n8n\./);
  assert.ok(seen.prompt.includes(LONG));
  assert.equal(seen.big, true);
});

test('run: the AI answer gets dictionary spelling and real line breaks', async () => {
  assert.equal((await E.run(LONG, ctx(), io(async () => 'Use n eight n.[[NL]]ok'))).out, 'Use n8n.\nOk');
});

test('run: stray spaces at line ends are removed', async () => {
  assert.equal((await E.run(LONG, ctx(), io(async () => 'One.  \n\nTwo.'))).out, 'One.\n\nTwo.');
});

test('run: if the AI fails, the words still come out', async () => {
  const want = 'This is a much longer dictation that has plenty of words in it.';
  assert.equal((await E.run('um ' + LONG, ctx(), io(async () => { throw new Error('offline'); }))).out, want);
  assert.equal((await E.run('um ' + LONG, ctx(), io(async () => ''))).out, want);
});

test('run: a command rewrites the selection, and reports failure instead of hiding it', async () => {
  let prompt;
  const r = await E.run('hey pudding make it shorter', ctx(), io(async p => { prompt = p; return 'Short.'; }, async () => 'A very long sentence.'));
  assert.deepEqual(r, { out: 'Short.', enter: false });
  assert.match(prompt, /make it shorter[\s\S]*A very long sentence\./);
  await assert.rejects(E.run('hey pudding do x', ctx(), io(async () => { throw new Error('offline'); })), /offline/);
});

test('every mode is complete', () => {
  for (const m of E.MODES) assert.ok(m.id && m.name && m.about, m.id);
});

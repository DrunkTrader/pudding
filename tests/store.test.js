const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const createStore = require('../src/store');

const vault = { isAsyncEncryptionAvailable: async () => true, encryptStringAsync: async s => Buffer.from(s).reverse(), decryptStringAsync: async b => ({ result: Buffer.from(b).reverse().toString() }) };
const fresh = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pudding-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const onDisk = d => JSON.parse(fs.readFileSync(path.join(d, 'pudding-data.json'), 'utf8'));

test('a new user gets sensible defaults', async t => {
  const { state } = await createStore(fresh(t), vault);
  assert.equal(state.mode, 'clean');
  assert.deepEqual(state.holdKeys, ['ControlLeft', 'AltLeft']);
  assert.deepEqual(state.hist, []);
});

test('data from early builds carries over; removed settings do not', async t => {
  const d = fresh(t);
  fs.writeFileSync(path.join(d, 'pudding-data.json'), JSON.stringify({
    cfg: { engine: 'groq', localCmd: 'x', holdKeys: ['F9'], mic: 'Desk mic', mode: 'custom', lang: 'fr', wake: 'Pudding', notify: true },
    hist: [{ t: 1, raw: 'hi', out: 'Hi.', words: 1, rw: 1, secs: 1, mode: 'clean' }],
    dict: [{ from: 'a', to: 'b' }], snips: [{ trigger: 'c', text: 'd\ne' }], use: [1]
  }));
  const s = await createStore(d, vault);
  assert.deepEqual(s.state, { mode: 'clean', lang: 'fr', mic: 'Desk mic', holdKeys: ['F9'], dict: [{ from: 'a', to: 'b' }], snips: [{ trigger: 'c', text: 'd\ne' }], hist: [{ t: 1, raw: 'hi', out: 'Hi.' }] });
});

test('people who had AI clean-up off are not opted in to sending transcripts', async t => {
  const d = fresh(t);
  fs.writeFileSync(path.join(d, 'pudding-data.json'), JSON.stringify({ cfg: { mode: 'email', aiClean: false } }));
  assert.equal((await createStore(d, vault)).state.mode, 'raw');
});

test('a damaged file is set aside, not overwritten', async t => {
  const d = fresh(t);
  fs.writeFileSync(path.join(d, 'pudding-data.json'), '{oops');
  (await createStore(d, vault)).set('mode', 'email');
  assert.equal(fs.readFileSync(path.join(d, 'pudding-data.json.bad'), 'utf8'), '{oops');
  assert.equal(onDisk(d).mode, 'email');
});

test('set saves valid values and refuses the rest', async t => {
  const d = fresh(t), s = await createStore(d, vault);
  assert.equal(s.set('lang', 'de'), true);
  assert.equal(onDisk(d).lang, 'de');
  for (const [k, v] of [['lang', 'deutsch'], ['mode', 'nope'], ['holdKeys', []], ['holdKeys', ['NoSuchKey']], ['dict', 'x'], ['hist', []], ['__proto__', {}]]) assert.equal(s.set(k, v), false, k);
  assert.equal(s.state.lang, 'de');
});

test('history is newest first, capped, and removable', async t => {
  const s = await createStore(fresh(t), vault);
  for (let i = 0; i < 505; i++) s.add('r' + i, 'o' + i);
  assert.equal(s.state.hist.length, 500);
  assert.equal(s.state.hist[0].out, 'o504');
  assert.equal(new Set(s.state.hist.map(h => h.t)).size, 500);
  s.remove(s.state.hist[0].t);
  assert.equal(s.state.hist[0].out, 'o503');
});

test('the key is stored encrypted and never in the state', async t => {
  const d = fresh(t), s = await createStore(d, vault), key = 'gsk_' + 'a'.repeat(30);
  assert.equal(s.key(), '');
  await assert.rejects(s.setKey('nope'), /doesn't look like/);
  await s.setKey(key);
  assert.equal(s.key(), key);
  assert.equal((await createStore(d, vault)).key(), key, 'still there after a restart');
  for (const f of fs.readdirSync(d)) assert.ok(!fs.readFileSync(path.join(d, f), 'utf8').includes(key));
  assert.ok(!JSON.stringify(s.state).includes('gsk_'));
});

test('a key that cannot be decrypted counts as no key', async t => {
  const d = fresh(t);
  fs.writeFileSync(path.join(d, 'groq.key'), 'junk');
  assert.equal((await createStore(d, { ...vault, decryptStringAsync: async () => { throw new Error('bad'); } })).key(), '');
});

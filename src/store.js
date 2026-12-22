// Settings, words and history in one JSON file, plus the Groq key in its own encrypted file.
const fs = require('fs'), path = require('path');
const { MODES } = require('./engine'), { vk } = require('./keys');

const MAX_HISTORY = 500;
const DEFAULTS = { mode: 'clean', lang: 'en', mic: '', holdKeys: ['ControlLeft', 'AltLeft'], dict: [{ from: 'claude code', to: 'Claude Code' }], snips: [], hist: [] };

const isText = v => typeof v === 'string';
const isPairs = (a, b) => v => Array.isArray(v) && v.length <= 200 && v.every(x => x && isText(x[a]) && isText(x[b]) && x[a].length <= 80);
const VALID = {
  mode: v => MODES.some(m => m.id === v),
  lang: v => /^(auto|[a-z]{2,3})$/.test(v),
  mic: isText,
  holdKeys: v => Array.isArray(v) && v.length > 0 && v.length <= 3 && v.every(vk),
  dict: isPairs('from', 'to'),
  snips: isPairs('trigger', 'text')
};

module.exports = async function createStore(dir, vault) {
  const data = path.join(dir, 'pudding-data.json'), keyFile = path.join(dir, 'groq.key');
  const write = (file, body) => { fs.writeFileSync(file + '.tmp', body); fs.renameSync(file + '.tmp', file); };
  const save = () => write(data, JSON.stringify(state));

  function load() {
    fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(data)) return structuredClone(DEFAULTS);
    let old;
    try { old = JSON.parse(fs.readFileSync(data, 'utf8')); } catch { fs.renameSync(data, data + '.bad'); return structuredClone(DEFAULTS); }
    old = { ...old.cfg, ...old }; // early builds kept settings under `cfg`
    if (old.aiClean === false) old.mode = 'raw'; // they opted out of AI clean-up, so keep their transcripts away from it
    const state = structuredClone(DEFAULTS);
    for (const k in VALID) if (k in old && VALID[k](old[k])) state[k] = old[k];
    state.hist = (Array.isArray(old.hist) ? old.hist : []).filter(h => h && isText(h.out)).map(({ t, raw, out }) => ({ t, raw, out }));
    return state;
  }
  const state = load();
  let key = '';
  try { key = (await vault.decryptStringAsync(fs.readFileSync(keyFile))).result; } catch {} // none yet, or it was made on another PC

  return {
    state,
    set(k, v) {
      if (!Object.hasOwn(VALID, k) || !VALID[k](v)) return false;
      state[k] = v; save();
      return true;
    },
    add(raw, out) {
      state.hist.unshift({ t: Math.max(Date.now(), (state.hist[0]?.t || 0) + 1), raw, out }); // `t` doubles as a unique id
      state.hist.length = Math.min(state.hist.length, MAX_HISTORY);
      save();
    },
    remove(t) { state.hist = state.hist.filter(h => h.t !== t); save(); },
    key: () => key,
    async setKey(k) {
      if (!/^[\w-]{20,}$/.test(k)) throw new Error("That doesn't look like a Groq key.");
      if (!await vault.isAsyncEncryptionAvailable()) throw new Error("Windows can't encrypt the key on this PC.");
      write(keyFile, await vault.encryptStringAsync(k));
      key = k;
    }
  };
};

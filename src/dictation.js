// The core loop: key down, listen, transcribe, tidy, paste. All I/O is passed in, so tests need no Windows and no network.
//   show(phase, note)   phase is rec | locked | busy | done | error | idle
// Returns a handler for the listener's events: down, locked, saved.
const { run } = require('./engine');

const MIN_SECONDS = 0.4; // anything shorter is a tap, not speech
const seconds = wav => (wav.length - 44) / 32000; // 16 kHz, 16-bit, mono

module.exports = ({ listener, audio, groq, store, show }) => {
  let busy = false, skip = false;

  async function finish() {
    const wav = audio();
    if (seconds(wav) < MIN_SECONDS) return show('idle');
    show('busy');
    const raw = await groq.transcribe(wav, store.state);
    const { out, enter } = await run(raw, store.state, { chat: groq.chat, selection: listener.selection });
    if (!out && !enter) throw new Error("Didn't catch that. Check your microphone.");
    if (out) store.add(raw, out);
    await listener.paste(out, enter).catch(() => { throw new Error("Couldn't paste. Your text is saved in Pudding."); });
    show('done');
  }

  return async event => {
    if (event === 'down') { skip = busy; if (!skip) show('rec'); }
    if (skip) return;
    if (event === 'locked') show('locked');
    if (event === 'saved') {
      busy = true;
      try { await finish(); } catch (e) { show('error', e.message); } finally { busy = false; }
    }
  };
};

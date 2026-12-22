// The core loop: key down, listen, transcribe, tidy, paste. All I/O is passed in, so tests need no Windows and no network.
//   show(phase, note, canRetry)   phase is rec | locked | busy | done | error | idle
// Returns { on, retry, missed }. `on` takes the listener's events: down, locked, saved.
const { run } = require('./engine');

const MIN_SECONDS = 0.4; // anything shorter is a tap, not speech
const seconds = wav => (wav.length - 44) / 32000; // 16 kHz, 16-bit, mono

module.exports = ({ listener, audio, groq, store, show }) => {
  let state = 'idle'; // idle | rec | busy
  let failed = null;  // the last recording that never became text, so it can be sent again

  async function work(record, paste) {
    let wav;
    state = 'busy';
    try {
      wav = record();
      if (seconds(wav) < MIN_SECONDS) return show('idle');
      show('busy');
      failed = wav;
      const raw = await groq.transcribe(wav, store.state);
      const { out, enter } = await run(raw, store.state, { chat: groq.chat, selection: listener.selection });
      failed = null;
      if (!out && !enter) throw new Error("Didn't catch that. Check your microphone.");
      if (out) store.add(raw, out);
      if (paste) await listener.paste(out, enter).catch(() => { throw new Error("Couldn't paste. Your text is saved in Pudding."); });
      show('done');
    } catch (e) { show('error', e.message, failed === wav); } finally { state = 'idle'; }
  }

  return {
    async on(event) {
      if (event === 'down' && state !== 'busy') { state = 'rec'; show('rec'); }
      if (event === 'locked' && state === 'rec') show('locked');
      if (event === 'saved' && state === 'rec') await work(audio, true);
    },
    async retry(paste) { if (failed && state === 'idle') await work(() => failed, paste); },
    missed: () => !!failed
  };
};

// The only file that talks to the internet. Errors come back as sentences the user can act on.
const API = 'https://api.groq.com/openai/v1/';
const PROBLEM = { 401: "Groq didn't accept your key. Paste a new one.", 413: 'That recording is too long for Groq.', 429: "You've reached Groq's limit. Try again in a few minutes." };

module.exports = getKey => {
  async function call(url, init = {}, timeout = 30000, key = getKey()) {
    if (!key) throw new Error('Add your Groq key in Settings.');
    let r;
    try { r = await fetch(API + url, { ...init, headers: { Authorization: 'Bearer ' + key, ...init.headers }, signal: AbortSignal.timeout(timeout) }); }
    catch { throw new Error("Can't reach Groq. Check your internet."); }
    if (!r.ok) throw new Error(PROBLEM[r.status] || `Groq had a problem (${r.status}). Try again.`);
    return r;
  }
  return {
    check: key => call('models', {}, 10000, key),
    async transcribe(wav, { lang, dict }) {
      const body = new FormData(), hint = dict.map(d => d.to).join(', ').slice(0, 400);
      body.append('model', 'whisper-large-v3-turbo');
      body.append('response_format', 'text');
      if (lang !== 'auto') body.append('language', lang);
      if (hint) body.append('prompt', hint);
      body.append('file', new Blob([wav], { type: 'audio/wav' }), 'audio.wav');
      return (await (await call('audio/transcriptions', { method: 'POST', body }, 60000)).text()).trim();
    },
    async chat(prompt, big) {
      const r = await call('chat/completions', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: big ? 'openai/gpt-oss-120b' : 'openai/gpt-oss-20b', temperature: 0.2, reasoning_effort: 'low', max_completion_tokens: 4000, messages: [{ role: 'user', content: prompt }] })
      }, 15000);
      const text = (await r.json()).choices?.[0]?.message?.content?.trim();
      if (!text) throw new Error('Groq sent an empty reply. Try again.');
      return text;
    }
  };
};

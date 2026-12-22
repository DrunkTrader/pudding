// The engine turns what was heard into what gets pasted. Pure functions: no Electron, no files, no network.
// See docs/ARCHITECTURE.md. The core text rules also exist in Rattle: src/rattle/.

const MODES = [
  { id: 'clean', name: 'Clean', about: 'Your words, minus the ums.', prompt: 'Clean up this dictated text: remove filler words (um, uh, like, you know), false starts and repetitions, fix punctuation, capitalization and obvious mis-hearings. Keep the speaker\'s wording, tone and meaning.' },
  { id: 'email', name: 'Email', about: 'Polished, with proper paragraphs.', big: true, prompt: 'Turn this dictated text into a polished, friendly, professional email body. Use short paragraphs. Keep every fact and request. Do not invent a subject, names or a signature that were not said.' },
  { id: 'chat', name: 'Chat', about: 'Short and casual.', prompt: 'Turn this dictated text into a short, casual chat message. Lowercase is fine, no greeting or sign-off, keep it brief and natural.' },
  { id: 'prompt', name: 'Prompt', about: 'Clear instructions for your AI.', prompt: 'Turn this dictated text into a clear, well-structured prompt for an AI coding assistant. Keep every requirement, file name and technical term exactly. Use short paragraphs or a numbered list of steps where it helps. Do not add requirements that were not said.' },
  { id: 'raw', name: 'Raw', about: 'Exactly what you said. No AI.' }
];

const WAKE = /^\s*(hey|ok|okay),?\s+pudding\b[,.!]?\s*/i;
const FILLER = /\b(um+|uh+|erm|uhm|you know|i mean|sort of|kind of)\b[,.]?\s*/gi;
const NEEDS_AI = /\b(actually|i mean|no wait|scratch that|rather)\b|\b(one|1|first)\b.*\b(two|2|second)\b/i;
const SHORT = 7; // a Clean dictation with fewer words than this is tidied locally, which is instant

/* ---------- text rules ---------- */
const words = s => (s.match(/\S+/g) || []).length;

// Swaps whole phrases, ignoring case. The replacement is a function so "$&" in the user's text stays literal.
const replace = (s, pairs, tail = '') => pairs.reduce((out, [from, to]) => from
  ? out.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])${tail}`, 'giu'), () => to)
  : out, s);
const spell = (s, dict) => replace(s, dict.map(d => [d.from, d.to]));
const expand = (s, snips) => replace(s, snips.map(n => [n.trigger, n.text]), '[.!]?');

function basic(s) {
  s = s.replace(FILLER, '').replace(/\s+([,.!?])/g, '$1').replace(/\s{2,}/g, ' ').trim();
  return s && s[0].toUpperCase() + s.slice(1) + (/[.!?]$/.test(s) ? '' : '.');
}

// Line breaks travel through the AI as [[NL]] and [[NP]] tokens, then become real breaks here.
const breaks = s => s.replace(/[ \t]+$/gm, '').replace(/\s*\[\[NP\]\]\s*/g, '\n\n').replace(/\s*\[\[NL\]\]\s*/g, '\n').replace(/\n[a-z]/g, m => m.toUpperCase()).trim();

/* ---------- pipeline ---------- */
// Decides what to do with a transcript: { command } or { text, enter, trail, ai }.
function plan(raw, { mode, dict, snips }) {
  if (WAKE.test(raw)) return { command: raw.replace(WAKE, '') };
  let enter = false, trail = '';
  const text = expand(spell(raw
    .replace(/[\s,.]*\b(press|hit)\s+enter\b[\s.!]*$/i, () => { enter = true; return ''; })
    .replace(/[\s,.]*\bnew\s+paragraph\b[\s,.]*/gi, ' [[NP]] ')
    .replace(/[\s,.]*\b(new|next)\s+line\b[\s,.]*/gi, ' [[NL]] ')
    .trim(), dict), snips)
    .replace(/\s*(\[\[N[PL]\]\]\s*)+$/, m => { trail = m.includes('NP') ? '\n\n' : '\n'; return ''; });
  const ai = mode !== 'raw' && (mode !== 'clean' || words(text) >= SHORT || NEEDS_AI.test(text));
  return { text, enter, trail, ai };
}

const stylePrompt = (text, mode, dict) => `${mode.prompt}
If the speaker corrects themselves ("actually", "I mean", "no wait", "scratch that"), keep only the corrected version.
If they list things with number or sequence words ("one … two …", "first … second …"), format them as a numbered list with one item per line.
Spell these terms exactly: ${dict.map(d => d.to).join(', ') || '(none)'}.
Keep URLs and the tokens [[NL]] and [[NP]] exactly as written.
Return ONLY the final text, with no preamble, quotes or explanation.
Dictated text:
"""${text}"""`;

const commandPrompt = (command, selected) => `You are a writing assistant inside a dictation app. ${selected
  ? 'Apply this spoken instruction to the selected text and return ONLY the rewritten text'
  : 'Do what this spoken instruction asks and return ONLY the text to insert at the cursor'}, with no preamble or quotes.
Instruction: ${command}${selected ? `\nSelected text:\n"""${selected}"""` : ''}`;

// Runs the plan. io = { chat(prompt, big), selection() }. Resolves to { out, enter }.
async function run(raw, settings, io) {
  const p = plan(raw, settings);
  if (p.command !== undefined) return { out: await io.chat(commandPrompt(p.command, await io.selection()), true), enter: false };
  const mode = MODES.find(m => m.id === settings.mode) || MODES[0];
  // A failed clean-up must never cost the user their words, so it falls back to the local rules.
  const polished = p.ai && await io.chat(stylePrompt(p.text, mode, settings.dict), !!mode.big).catch(() => '');
  const out = polished ? spell(polished, settings.dict) : mode.id === 'raw' ? p.text : basic(p.text);
  return { out: breaks(out) + p.trail, enter: p.enter };
}

module.exports = { MODES, words, replace, basic, plan, run };

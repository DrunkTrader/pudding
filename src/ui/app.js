const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const count = s => (s.match(/\S+/g) || []).length;

const TABS = [['dictate', 'Dictate'], ['words', 'Words'], ['settings', 'Settings']];
const TITLES = { rec: 'Listening', locked: 'Listening', busy: 'Polishing', done: 'Done', error: 'Something went wrong' };
const TIPS = [
  'Double-tap to go hands-free. Tap again to finish.',
  'Change your mind out loud: “at 2, actually 3”.',
  'Say “new line”, or finish with “press enter”.',
  'Select text and say “Hey Pudding, make this shorter”.',
  'Count things off, “one, two, three”, to get a list.'
];
const LISTS = [
  { key: 'dict', a: 'from', b: 'to', title: 'Dictionary', about: 'Names and terms, always spelled your way.', hints: ['Sounds like', 'Write it as'] },
  { key: 'snips', a: 'trigger', b: 'text', title: 'Snippets', about: 'Say a few words, paste the whole thing.', hints: ['When I say', 'Paste this'] }
];

let S; // the latest state from the app
let tip = Math.floor(Math.random() * TIPS.length);

/* ---------- segmented control: radio buttons, so the keyboard just works ---------- */
function segmented(el, options, value, pick) {
  const slide = v => el.style.setProperty('--at', options.findIndex(([id]) => id === v));
  el.style.setProperty('--of', options.length);
  el.innerHTML = options.map(([id, name]) => `<label><input type="radio" name="${el.id}" value="${id}"${id === value ? ' checked' : ''}>${name}</label>`).join('');
  el.onchange = e => { slide(e.target.value); pick(e.target.value); };
  slide(value);
}

function go(tab) {
  const swap = () => { for (const [id] of TABS) $(id).hidden = id !== tab; document.querySelector('main').scrollTop = 0; };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) swap(); else document.startViewTransition(swap);
  if (tab === 'settings') loadMics();
}

/* ---------- Dictate ---------- */
function drawStatus(phase = S.phase, note = '') {
  document.body.dataset.phase = phase;
  const keys = S.keys.map(k => `<kbd>${esc(k)}</kbd>`).join(' ');
  $('title').textContent = TITLES[phase] || (S.hasKey ? 'Hold, speak, release' : 'Welcome to Pudding');
  $('sub').innerHTML = note ? esc(note)
    : phase === 'locked' ? `Hands-free. Tap ${keys} to finish.`
    : phase === 'rec' ? 'Let go to paste.'
    : S.warning ? esc(S.warning)
    : !S.hasKey ? 'Connect Groq, which turns your voice into text.'
    : !S.ready ? 'Getting ready…'
    : `Hold ${keys} in any app.<br>${TIPS[tip]}`;
  $('ready').hidden = !S.hasKey;
  $('connect').hidden = S.hasKey;
}

const when = t => new Date(t).toLocaleString(undefined, new Date(t).toDateString() === new Date().toDateString()
  ? { hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function drawHistory() {
  const q = $('search').value.trim().toLowerCase();
  const found = S.hist.filter(h => !q || h.out.toLowerCase().includes(q)).slice(0, 50);
  $('history').hidden = !S.hist.length;
  $('entries').innerHTML = found.map(h => `<li data-t="${h.t}"><p>${esc(h.out)}</p><footer><span>${when(h.t)} · ${count(h.out)} words</span><button data-act="copy">Copy</button><button data-act="remove">Delete</button></footer></li>`).join('')
    || '<li class="none">No matches</li>';
}

$('search').oninput = drawHistory;
$('entries').onclick = e => {
  const act = e.target.dataset.act; if (!act) return;
  const t = +e.target.closest('li').dataset.t;
  if (act === 'remove') return pudding.remove(t);
  pudding.copy(S.hist.find(h => h.t === t).out);
  e.target.textContent = 'Copied';
  setTimeout(() => { e.target.textContent = 'Copy'; }, 1400);
};

const drawMissed = () => { $('missed').hidden = !S.missed; };
$('missed').querySelector('button').onclick = () => pudding.retry();

/* ---------- the Groq key, on the welcome screen and in Settings ---------- */
for (const form of [$('connect'), $('rekey')]) form.onsubmit = async e => {
  e.preventDefault();
  const input = form.elements.key, status = form.querySelector('[role=status]');
  form.inert = true; status.textContent = 'Checking…';
  const problem = await pudding.setKey(input.value);
  form.inert = false; form.classList.toggle('bad', !!problem);
  status.textContent = problem || 'Connected.';
  if (problem) input.select(); else input.value = '';
};

/* ---------- Words ---------- */
function drawWords() {
  const row = (l, x = {}) => `<li><textarea rows="1" aria-label="${l.hints[0]}" placeholder="${l.hints[0]}" maxlength="80">${esc(x[l.a] || '')}</textarea><textarea rows="1" aria-label="${l.hints[1]}" placeholder="${l.hints[1]}">${esc(x[l.b] || '')}</textarea><button aria-label="Remove">✕</button></li>`;
  $('words').innerHTML = LISTS.map(l => `<h1>${l.title}</h1><p class="sub">${l.about}</p><ul class="card pairs" id="${l.key}">${S[l.key].map(x => row(l, x)).join('')}${row(l)}</ul>`).join('');
  for (const l of LISTS) {
    const ul = $(l.key);
    const save = () => {
      const pairs = [...ul.children].map(li => { const [a, b] = li.querySelectorAll('textarea'); return { [l.a]: a.value.trim(), [l.b]: b.value.trim() }; });
      pudding.set(l.key, pairs.filter(p => p[l.a] && p[l.b]));
      const last = pairs.at(-1); // the last row is always blank, ready for the next word
      if (last[l.a] && last[l.b]) ul.insertAdjacentHTML('beforeend', row(l));
    };
    ul.onchange = save;
    ul.onclick = e => { if (e.target.tagName === 'BUTTON') { e.target.closest('li').remove(); save(); } };
    ul.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.target.blur(); ul.lastElementChild.querySelector('textarea').focus(); } };
  }
}

/* ---------- Settings ---------- */
async function loadMics() {
  const names = await pudding.mics(), gone = S.mic && !names.includes(S.mic) ? [S.mic] : [];
  $('mic').innerHTML = [['', 'System default'], ...names.map(n => [n, n]), ...gone.map(n => [n, `${n} (not connected)`])]
    .map(([v, name]) => `<option value="${esc(v)}">${esc(name)}</option>`).join('');
  $('mic').value = S.mic;
}
for (const k of ['mic', 'lang']) $(k).onchange = e => pudding.set(k, e.target.value);

// Press a key, or hold modifiers and let go. Escape cancels.
$('bind').onclick = () => {
  const b = $('bind'), held = new Set(), isModifier = c => /^(Control|Alt|Shift|Meta)/.test(c);
  const finish = async save => {
    removeEventListener('keydown', onDown, true); removeEventListener('keyup', onUp, true); removeEventListener('blur', cancel);
    b.classList.remove('waiting');
    if (save) await pudding.set('holdKeys', [...held].slice(0, 3));
    await pudding.pause(false);
    drawSettings();
  };
  const cancel = () => finish(false);
  const onDown = e => {
    e.preventDefault(); e.stopPropagation();
    if (e.repeat) return;
    if (e.code === 'Escape') return cancel();
    held.add(e.code);
    if (!isModifier(e.code)) finish(true);
  };
  const onUp = e => { e.preventDefault(); if (held.size) finish(true); };
  pudding.pause(true);
  b.textContent = 'Press a key…'; b.classList.add('waiting');
  addEventListener('keydown', onDown, true); addEventListener('keyup', onUp, true); addEventListener('blur', cancel);
};

function drawSettings() {
  if (!$('bind').classList.contains('waiting')) $('bind').textContent = S.keys.join(' + ');
  $('lang').value = S.lang;
  $('rekeyInput').placeholder = S.hasKey ? '••••••••••••' : 'gsk_…';
  $('version').textContent = S.version;
}

/* ---------- start ---------- */
const mode = id => S.modes.find(m => m.id === id);
pudding.state().then(state => {
  S = state;
  segmented($('tabs'), TABS, 'dictate', go);
  segmented($('modes'), S.modes.map(m => [m.id, m.name]), S.mode, id => { $('about').textContent = mode(id).about; pudding.set('mode', id); });
  $('about').textContent = mode(S.mode).about;
  drawStatus(); drawMissed(); drawHistory(); drawWords(); drawSettings();

  pudding.onState(next => {
    const changed = next.hist.length !== S.hist.length || next.hist[0]?.t !== S.hist[0]?.t;
    S = next;
    if (changed) drawHistory();
    if (!TITLES[S.phase]) drawStatus();
    drawMissed();
    drawSettings();
  });
  pudding.onPhase((phase, note) => { if (phase === 'done') tip = (tip + 1) % TIPS.length; drawStatus(phase, note); });
});

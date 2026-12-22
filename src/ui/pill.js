const root = document.body, note = document.getElementById('note');
pudding.onPhase((phase, text) => {
  root.dataset.phase = phase;
  if (phase !== 'idle') note.textContent = phase === 'locked' ? 'Tap to finish' : text; // keep the words while it fades out
});
pudding.onLevel(level => root.style.setProperty('--level', level));

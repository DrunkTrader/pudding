const root = document.body, note = document.getElementById('note'), retry = document.getElementById('retry');
pudding.onPhase((phase, text, canRetry) => {
  root.dataset.phase = phase;
  if (phase === 'idle') return; // keep the words while it fades out
  note.textContent = phase === 'locked' ? 'Tap to finish' : text;
  retry.hidden = !canRetry;
});
retry.onclick = () => pudding.retry();

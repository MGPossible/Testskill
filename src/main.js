import { mountApp } from './app.js';

try {
  mountApp();
} catch (err) {
  const pill = document.getElementById('statusPill');
  if (pill) {
    pill.textContent = 'FEHLER';
    pill.style.borderColor = '#f2857a';
    pill.style.color = '#f2857a';
  }
  // Fehler sichtbar machen statt eine leere Seite zu zeigen.
  const note = document.createElement('p');
  note.className = 'note';
  note.style.color = '#f2857a';
  note.textContent = `Die Simulation konnte nicht gestartet werden: ${err && err.message ? err.message : err}`;
  document.body.prepend(note);
  throw err;
}

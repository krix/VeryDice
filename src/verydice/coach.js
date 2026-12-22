// Geführte erste Runde: kleine Hinweise direkt am echten Spiel, ohne eigenen Übungsmodus.
// Welcher Hinweis erscheint, ergibt sich aus dem Spielzustand. Man kann ihn also nicht „verpassen“,
// und wer schneller ist als die Anleitung, wird nicht aufgehalten.

/** Zahl, die man behalten sollte: die häufigste, bei Gleichstand die höchste. */
export function bestKeep(values) {
  const n = {};
  for (const v of values) n[v] = (n[v] ?? 0) + 1;
  const [value, count] = Object.entries(n).map(([v, c]) => [Number(v), c]).sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
  return { value, count };
}

/**
 * @param {object} s { state, table, roundIndex, hands (gewertete Würfe), values, held, usedReroll, canReroll, combo, comboMult, score, target, handsLeft }
 * @returns {{id:string, text:string, target?:string, keep?:number, button?:string}|null}
 */
export function coachStep(s) {
  if (s.table !== 1 || s.roundIndex !== 0) return null;
  if (s.hands === 0) {
    if (s.state === 'ready') return { id: 'throw', target: '#mainBtn', text: '<b>Wirf deine Würfel.</b> Wische über den Tisch oder tippe auf „Werfen“.' };
    if (s.state !== 'settled') return null;
    if (!s.usedReroll && s.canReroll && s.comboMult < 4) {
      if (s.held === 0) {
        const k = bestKeep(s.values);
        return { id: 'hold', keep: k.value, text: k.count > 1
          ? `<b>Behalte, was zusammenpasst.</b> Tippe auf alle Würfel mit der ${k.value}.`
          : `<b>Behalte einen guten Würfel.</b> Tippe zum Beispiel auf die ${k.value}.` };
      }
      return { id: 'reroll', target: '#rerollBtn', text: '<b>Wirf den Rest noch einmal.</b> Du hast 3 Nachwürfe für die ganze Runde, teile sie dir ein.' };
    }
    return { id: 'score', target: '#mainBtn', text: `<b>${s.combo}!</b> Grundwert mal Multiplikator ergibt deine Punkte. Zufrieden? Dann tippe auf „Werten“.` };
  }
  if (s.hands === 1 && s.state === 'ready') {
    return { id: 'goal', target: '.goal', button: 'Alles klar', text: `<b>${s.score} von ${s.target} Punkten.</b> Du hast noch ${s.handsLeft} Würfe bis zum Ziel. Gleiche Zahlen und Straßen bringen am meisten. Alle Kombinationen siehst du mit einem Tipp auf die Zeile über den Würfeln.` };
  }
  return null;
}

export class Coach {
  constructor(el, { onDone }) {
    this.el = el;
    this.active = false;
    this.onDone = onDone;
    this.id = null;
  }

  start() { this.active = true; this.id = null; }

  finish() {
    if (!this.active) return;
    this.active = false;
    this.hide();
    this.onDone();
  }

  hide() {
    this.el.hidden = true;
    this.id = null;
    for (const t of document.querySelectorAll('.coach-target')) t.classList.remove('coach-target');
  }

  update(snapshot) {
    if (!this.active) return;
    if (snapshot.hands > 1 || snapshot.roundIndex > 0) { this.finish(); return; }
    const st = coachStep(snapshot);
    if (!st) { this.hide(); return; }
    for (const t of document.querySelectorAll('.coach-target')) t.classList.remove('coach-target');
    if (st.target) document.querySelector(st.target)?.classList.add('coach-target');
    if (st.keep) for (const c of document.querySelectorAll(`.die-chip[data-value="${st.keep}"]`)) c.classList.add('coach-target');
    if (this.id === st.id) return;
    this.id = st.id;
    this.el.innerHTML = `<p>${st.text}</p><button type="button">${st.button ?? 'Einführung beenden'}</button>`;
    this.el.querySelector('button').className = st.button ? 'primary' : 'skip';
    this.el.querySelector('button').addEventListener('click', () => this.finish());
    this.el.hidden = false;
    this.el.style.animation = 'none';
    void this.el.offsetWidth;
    this.el.style.animation = '';
  }
}

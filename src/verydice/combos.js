// Kombinationen erkennen und Würfe werten – reine Logik ohne Grafik (läuft auch in Node).
//
// Ein gewerteter Wurf besteht aus Würfeln { type, sides, value, cocked, zone, touching }.
// Schiefe Würfel (cocked) sind Joker: Sie nehmen den Wert an, der die beste Kombination ergibt.

/** Kombinationen, von der wertvollsten zur schwächsten. Reihenfolge = Priorität bei der Erkennung. */
export const COMBOS = [
  { id: 'five', name: 'Fünfling', base: 120, mult: 12, test: (c) => c.maxCount >= 5 },
  { id: 'four', name: 'Vierling', base: 60, mult: 7, test: (c) => c.maxCount >= 4 },
  { id: 'bigStraight', name: 'Große Straße', base: 45, mult: 5, test: (c) => c.run >= 5 },
  { id: 'parity', name: 'Gleichklang', base: 40, mult: 5, test: (c) => c.n >= 5 && c.sameParity },
  { id: 'fullHouse', name: 'Full House', base: 40, mult: 4, test: (c) => c.counts[0] >= 3 && c.counts[1] >= 2 },
  { id: 'smallStraight', name: 'Kleine Straße', base: 30, mult: 4, test: (c) => c.run >= 4 },
  { id: 'three', name: 'Drilling', base: 30, mult: 3, test: (c) => c.maxCount >= 3 },
  { id: 'twoPair', name: 'Zwei Paare', base: 20, mult: 2, test: (c) => c.counts[0] >= 2 && c.counts[1] >= 2 },
  { id: 'pair', name: 'Pasch', base: 10, mult: 2, test: (c) => c.maxCount >= 2 },
  { id: 'high', name: 'Höchster Würfel', base: 5, mult: 1, test: () => true },
];
export const COMBO_BY_ID = Object.fromEntries(COMBOS.map((c) => [c.id, c]));

/** Pro Runen-Stufe: +15 Grundwert, +1 Multiplikator. */
export const RUNE_BASE = 15;
export const RUNE_MULT = 1;

export function analyze(values) {
  const m = new Map();
  for (const v of values) m.set(v, (m.get(v) || 0) + 1);
  const counts = [...m.values()].sort((a, b) => b - a);
  counts.push(0, 0);
  const u = [...m.keys()].sort((a, b) => a - b);
  let run = u.length ? 1 : 0, best = run, runEnd = u[0], bestEnd = u[0];
  for (let i = 1; i < u.length; i++) {
    run = u[i] === u[i - 1] + 1 ? run + 1 : 1;
    if (run > best) { best = run; bestEnd = u[i]; }
    runEnd = u[i];
  }
  return {
    counts, maxCount: counts[0], run: best, runTop: bestEnd, n: values.length,
    sameParity: values.length > 0 && values.every((x) => x % 2 === values[0] % 2),
  };
}

/** Beste Kombination für feste Werte. */
export function detect(values) {
  const c = analyze(values);
  const idx = COMBOS.findIndex((k) => k.test(c));
  return { combo: COMBOS[idx], rank: idx, info: c };
}

/**
 * Setzt für Joker (schiefe Würfel) die Werte ein, die die beste Kombination ergeben.
 * Bei Gleichstand gewinnt die höhere Augensumme.
 * @returns {number[]} endgültige Werte in der Reihenfolge der Würfel
 */
export function resolveJokers(dice) {
  const fixed = dice.map((d) => (d.cocked ? null : d.value));
  const jokers = dice.map((d, i) => (d.cocked ? i : -1)).filter((i) => i >= 0);
  if (!jokers.length) return fixed;
  let best = null;
  const vals = [...fixed];
  const tryAll = (k) => {
    if (k === jokers.length) {
      const { rank } = detect(vals);
      const sum = vals.reduce((a, b) => a + b, 0);
      if (!best || rank < best.rank || (rank === best.rank && sum > best.sum)) best = { rank, sum, vals: [...vals] };
      return;
    }
    const i = jokers[k];
    for (let v = 1; v <= dice[i].sides; v++) { vals[i] = v; tryAll(k + 1); }
  };
  // mehr als 3 Joker: Suchraum begrenzen (die ersten 3 frei, Rest = Höchstwert)
  if (jokers.length > 3) {
    for (const i of jokers.slice(3)) fixed[i] = dice[i].sides;
    jokers.length = 3;
    vals.splice(0, vals.length, ...fixed);
  }
  tryAll(0);
  return best.vals;
}

/**
 * Welche Würfel bilden die Kombination? (für Glas, Gravur und Ähnliches)
 * @returns {Set<number>} Indizes in `values`
 */
export function comboIndices(values, comboId) {
  const idx = values.map((v, i) => i);
  const byValue = new Map();
  values.forEach((v, i) => { if (!byValue.has(v)) byValue.set(v, []); byValue.get(v).push(i); });
  // Gruppen gleicher Zahlen, größte zuerst, bei Gleichstand die höhere Zahl
  const groups = [...byValue.entries()].sort((a, b) => b[1].length - a[1].length || b[0] - a[0]).map((e) => e[1]);
  switch (comboId) {
    case 'five': case 'four': case 'three': case 'pair':
      return new Set(groups[0]);
    case 'twoPair': {
      const pairs = groups.filter((g) => g.length >= 2);
      return new Set([...pairs[0], ...pairs[1]]);
    }
    case 'fullHouse': {
      const three = groups.find((g) => g.length >= 3);
      const two = groups.find((g) => g !== three && g.length >= 2);
      return new Set([...three, ...two]);
    }
    case 'smallStraight': case 'bigStraight': {
      const { runTop } = analyze(values);
      const len = comboId === 'bigStraight' ? 5 : 4;
      // längste Folge, die bei runTop endet – je Zahl ein Würfel
      const out = new Set();
      for (let v = runTop; out.size < len && byValue.has(v); v--) out.add(byValue.get(v)[0]);
      return out;
    }
    case 'high': {
      let best = 0;
      values.forEach((v, i) => { if (v > values[best]) best = i; });
      return new Set([best]);
    }
    default:
      return new Set(idx); // Gleichklang: alle
  }
}

/** Beispiele für die Übersicht (· = beliebig). */
export const COMBO_EXAMPLE = {
  five: '4 4 4 4 4', four: '3 3 3 3 ·', bigStraight: '1 2 3 4 5 oder 2 3 4 5 6', parity: 'alle gerade oder alle ungerade, z. B. 1 3 3 5 1',
  fullHouse: '5 5 5 2 2', smallStraight: '2 3 4 5 ·', three: '6 6 6 · ·', twoPair: '4 4 1 1 ·', pair: '2 2 · · ·', high: 'sonst',
};

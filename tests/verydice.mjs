// Tests der Spiellogik (ohne Grafik und Physik): node tests/verydice.mjs
// Danach spielt ein einfacher Bot viele komplette Runs und zeigt, wie weit er kommt.
import assert from 'node:assert/strict';
import { detect, resolveJokers } from '../src/verydice/combos.js';
import { scoreHand } from '../src/verydice/scoring.js';
import { Run } from '../src/verydice/run.js';
import { DIE_SIDES } from '../src/verydice/content.js';

const d = (value, type = 'd6', extra = {}) => ({ type, sides: DIE_SIDES[type], value, ...extra });
const run0 = () => ({ charms: [], zones: [null, null, null], runes: {}, coins: 0, bag: [], round: { usedReroll: false } });

// ── Kombinationen ─────────────────────────────────────────────
const name = (v) => detect(v).combo.name;
assert.equal(name([3, 3, 3, 3, 3]), 'Fünfling');
assert.equal(name([3, 3, 3, 3, 5]), 'Vierling');
assert.equal(name([2, 3, 4, 5, 6]), 'Große Straße');
assert.equal(name([1, 3, 5, 5, 1]), 'Gleichklang'); // auch Zwei Paare – Gleichklang ist mehr wert
assert.equal(name([2, 2, 2, 5, 5]), 'Full House');
assert.equal(name([1, 2, 3, 4, 6]), 'Kleine Straße');
assert.equal(name([4, 4, 4, 1, 2]), 'Drilling');
assert.equal(name([4, 4, 1, 1, 2]), 'Zwei Paare');
assert.equal(name([4, 4, 1, 3, 6]), 'Pasch');
assert.equal(name([1, 2, 4, 5, 6]), 'Höchster Würfel');
assert.equal(name([9, 10, 11, 12, 13]), 'Große Straße'); // gemischte Würfel: Straßen über 6 hinaus
assert.notEqual(name([2, 4, 6, 8]), 'Gleichklang'); // Gleichklang braucht 5 Würfel
console.log('✓ Kombinationen');

// ── Joker (schiefe Würfel) ────────────────────────────────────
assert.deepEqual(resolveJokers([d(5), d(5), d(5), d(5), d(1, 'd6', { cocked: true })]), [5, 5, 5, 5, 5]);
assert.equal(detect(resolveJokers([d(2), d(3), d(4), d(5), d(1, 'd6', { cocked: true })])).combo.name, 'Große Straße');
console.log('✓ Joker');

// ── Wertung ───────────────────────────────────────────────────
{
  const r = scoreHand([d(4), d(4), d(4), d(1), d(2)], run0());
  // Drilling 30 + Augen 15 = 45, × 3
  assert.equal(r.total, 135);
  const withCup = scoreHand([d(4), d(4), d(4), d(1), d(2)], { ...run0(), charms: ['cup'] });
  assert.equal(withCup.total, 45 * 7);
  const withRune = scoreHand([d(4), d(4), d(4), d(1), d(2)], { ...run0(), runes: { three: 1 } });
  assert.equal(withRune.total, (45 + 15) * 4);
  const ember = scoreHand([d(4, 'd6', { zone: 0 }), d(4), d(4), d(1), d(2)], { ...run0(), zones: ['ember', null, null] });
  assert.equal(ember.total, 45 * 5);
  const gold = scoreHand([d(4, 'd6', { zone: 1 }), d(4, 'd6', { zone: 1 }), d(4), d(1), d(2)], { ...run0(), zones: [null, 'gold', null] });
  assert.equal(gold.coins, 2);
  const king = scoreHand([d(4), d(4), d(4, 'd8'), d(1), d(2, 'd20')], { ...run0(), charms: ['king'] });
  assert.equal(king.mult, 3 * 1.5 * 1.5);
}
console.log('✓ Wertung');

// ── Ablauf ────────────────────────────────────────────────────
{
  const run = new Run(1);
  assert.equal(run.phase, 'intro');
  run.startRound();
  assert.equal(run.round.hand.length, 5);
  assert.ok(run.useReroll());
  assert.equal(run.round.rerollsLeft, 2);
  const res = run.scoreHand(run.round.hand.map((x) => ({ ...x, value: 6 })));
  assert.equal(res.combo.name, 'Fünfling');
  assert.equal(run.phase, 'won');
  run.openShop();
  assert.equal(run.shop.offers.length, 4);
  run.nextRound();
  assert.equal(run.roundIndex, 1);
}
console.log('✓ Ablauf');

// ── Bot spielt komplette Runs ─────────────────────────────────
function botRun(seed) {
  const run = new Run(seed);
  const rnd = run.rand;
  const roll = (die) => ({ ...die, value: 1 + Math.floor(rnd() * die.sides), cocked: rnd() < 0.03, zone: rnd() < 0.25 ? Math.floor(rnd() * 3) : null });
  for (;;) {
    if (run.phase === 'intro') run.startRound();
    if (run.phase === 'play') {
      let res = run.round.hand.map(roll);
      // einfache Strategie: häufigsten Wert behalten, Rest nachwerfen (max. 1 Nachwurf pro Wurf)
      if (run.canReroll() && run.preview(res).combo.mult < 4) {
        const counts = {};
        res.forEach((x) => { counts[x.value] = (counts[x.value] || 0) + 1; });
        const keep = +Object.entries(counts).sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
        run.useReroll();
        res = res.map((x) => (x.value === keep ? x : roll(x)));
      }
      run.scoreHand(res);
      continue;
    }
    if (run.phase === 'won') {
      run.openShop();
      // kauft Glücksbringer zuerst, dann Runen für Drilling/Vierling, dann Felder
      for (const o of [...run.shop.offers].sort((a, b) => (a.kind === 'charm' ? -1 : 0) - (b.kind === 'charm' ? -1 : 0))) {
        if (o.kind === 'die' && o.id !== 'd6') continue;
        run.buy(o);
      }
      run.upgradeHand();
      run.nextRound();
      continue;
    }
    return { reached: run.table + run.roundIndex / 3, won: run.phase === 'victory' };
  }
}
const N = 2000;
const results = Array.from({ length: N }, (_, i) => botRun(1000 + i));
const byTable = Array(9).fill(0);
results.forEach((r) => byTable[Math.floor(r.reached)]++);
console.log(`\nBot (${N} Runs): erreichter Tisch`);
for (let t = 1; t <= 8; t++) console.log(`  Tisch ${t}: ${'█'.repeat(Math.round((byTable[t] / N) * 60))} ${((100 * byTable[t]) / N).toFixed(1)} %`);
console.log(`  Gewonnen: ${((100 * results.filter((r) => r.won).length) / N).toFixed(1)} %`);

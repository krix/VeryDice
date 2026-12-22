// Tests der Spiellogik (ohne Grafik und Physik): node tests/verydice.mjs
// Danach spielt ein einfacher Bot viele komplette Runs und zeigt, wie weit er kommt.
import assert from 'node:assert/strict';
import { detect, resolveJokers } from '../src/verydice/combos.js';
import { scoreHand } from '../src/verydice/scoring.js';
import { Run, dailySetup } from '../src/verydice/run.js';
import { DIE_SIDES, DIFFICULTIES, targetFor } from '../src/verydice/content.js';
import { Storage, isDifficultyUnlocked } from '../src/verydice/storage.js';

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
  const ws = scoreHand([d(4, 'd6', { modded: true }), d(4), d(4, 'd6', { modded: true }), d(1), d(2)], { ...run0(), charms: ['workshop'] });
  assert.equal(ws.mult, 3 * 1.5 * 1.5);
  const forger = scoreHand([d(4, 'd6', { loadHit: true }), d(4), d(4), d(1), d(2)], { ...run0(), charms: ['forger'] });
  assert.equal(forger.mult, 7);
  // Mods
  const x2 = scoreHand([d(4, 'd6', { sticker: 'x2' }), d(4), d(4), d(1), d(2)], run0());
  assert.equal(x2.total, 45 * 6);
  const star = scoreHand([d(4), d(4), d(4), d(4), d(1, 'd6', { sticker: 'star' })], run0());
  assert.equal(star.combo.name, 'Fünfling');
  const glass = scoreHand([d(4, 'd6', { material: 'glass' }), d(4), d(4), d(1, 'd6', { material: 'glass' }), d(2)], run0());
  assert.equal(glass.mult, 9); // nur das Glas in der Kombination zählt
  assert.deepEqual(glass.glassAtRisk, [0]);
  const eng = scoreHand([d(4, 'd6', { engraved: true }), d(4), d(4), d(1, 'd6', { engraved: true }), d(2)], run0());
  assert.equal(eng.base, 30 + 15 + 5);
  const goldSt = scoreHand([d(4, "d6", { sticker: "gold" }), d(4), d(4), d(1), d(2)], run0());
  assert.equal(goldSt.coins, 3);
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

// ── Mods im Laden ─────────────────────────────────────────────
{
  const run = new Run(2);
  run.coins = 100;
  const die = run.bag[0];
  const six = die.faces.indexOf(6);
  const buy = (id, target, value) => run.buy({ kind: 'mod', id, price: 1, value }, target);
  assert.ok(buy('number', { uid: die.uid, face: die.faces.indexOf(1) }, 6));
  assert.equal(die.faces.filter((v) => v === 6).length, 2);
  assert.ok(buy('load', { uid: die.uid, face: six }));
  assert.ok(buy('load', { uid: die.uid, face: six }));
  assert.ok(!buy('load', { uid: die.uid, face: die.faces.indexOf(2) }), 'nur eine gezinkte Seite pro Würfel');
  assert.ok(buy('load', { uid: die.uid, face: six }));
  assert.ok(!buy('load', { uid: die.uid, face: six }), 'höchstens Stufe 3');
  assert.ok(buy('lead', { uid: die.uid }));
  assert.ok(!buy('glass', { uid: die.uid }), 'nur ein Material');
  assert.ok(!buy('x2', { uid: die.uid }), 'Aufkleber braucht eine Seite');
  assert.ok(buy('x2', { uid: die.uid, face: six }));
  assert.equal(die.stickers[six], 'x2');
  assert.equal(run.coins, 94); // 6 erfolgreiche Käufe à 1
  // Zahl-Aufkleber aus dem Laden haben eine feste Zahl
  run.openShop();
  for (let i = 0; i < 30; i++) {
    for (const o of run.shop.offers) if (o.kind === 'mod' && o.id === 'number') assert.ok(o.value >= 1 && o.value <= 6 && run.describe(o).title === `Aufkleber: ${o.value}`);
    run.coins = 100; run.rerollShop();
  }
}
// Spezialaufkleber
{
  const clover = scoreHand([d(4, 'd6', { sticker: 'clover' }), d(4), d(4), d(1), d(2)], run0());
  assert.equal(clover.rerolls, 1);
  const plus = scoreHand([d(4, 'd6', { sticker: 'plus' }), d(4), d(4), d(1), d(2)], run0());
  assert.equal(plus.total, (45 + 20) * 3);
}
console.log('✓ Mods');

// ── Spielstand ────────────────────────────────────────────────
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
{
  const store = new Storage(memory());
  const run = new Run(7, 'jade', { difficulty: 'easy' });
  run.startRound();
  run.scoreHand(run.round.hand.map((x) => ({ ...x, value: 6 })));
  run.openShop(); run.coins = 50;
  run.buy(run.shop.offers[0]);
  run.nextRound(); run.startRound(); run.useReroll();
  store.saveRun(run, [{ uid: 1, held: true }]);
  const { run: back, dice } = store.loadRun();
  assert.deepEqual(back.toJSON(), run.toJSON());
  assert.equal(dice[0].held, true);
  assert.ok(back.bag.includes(back.round.hand[0]), 'Hand zeigt auf dieselben Würfel wie der Beutel');
  // nach dem Laden geht es mit genau demselben Zufall weiter
  for (const r of [run, back]) { r.scoreHand(r.round.hand.map((x) => ({ ...x, value: 1 }))); r.phase = 'won'; r.openShop(); }
  assert.deepEqual(back.toJSON(), run.toJSON());
  // Tages-Run hat einen eigenen Platz, Unlesbares wird verworfen statt abzustürzen
  assert.equal(store.loadRun(true), null);
  store.set('vd-save', '{"v":1,"run":{"style":"gibtsnicht"}}');
  const warn = console.warn; console.warn = () => {};
  assert.equal(store.loadRun(), null);
  store.set('vd-save', 'kaputt');
  assert.equal(store.loadRun(), null);
  console.warn = warn;
}
console.log('✓ Spielstand');

// ── Endlosmodus, Stufen, Tages-Run, Bestenliste ───────────────
{
  for (let t = 1; t <= 8; t++) for (let r = 0; r < 3; r++) assert.ok(targetFor(t, r) > 0);
  for (let t = 8; t < 30; t++) assert.ok(targetFor(t + 1, 0) > targetFor(t, 0) * 1.5, `Tisch ${t + 1} wird schwerer`);
  const win = (r) => { r.startRound(); r.round.score = r.target; r._win(); };
  const run = new Run(3);
  run.table = 8; run.roundIndex = 2;
  win(run);
  assert.equal(run.phase, 'victory');
  assert.ok(run.startEndless());
  run.openShop();
  assert.equal(run.upcoming.table, 9);
  run.nextRound();
  assert.equal(run.table, 9); assert.equal(run.target, targetFor(9, 0));
  win(run); assert.equal(run.phase, 'won');

  const master = new Run(3, 'ivory', { difficulty: 'master' });
  assert.equal(master.boss, null);
  for (let t = 1; t <= 12; t++) {
    master.table = t;
    master.roundIndex = 1; const big = master.bossId;
    master.roundIndex = 2; assert.ok(big && big !== master.bossId);
  }

  const a = Run.daily('2026-12-22'), b = Run.daily('2026-12-22');
  assert.equal(a.charms.length, 1);
  assert.deepEqual([a.style.id, a.charms, a.bossOrder], [b.style.id, b.charms, b.bossOrder]);
  assert.notEqual(dailySetup('2026-12-22').seed, dailySetup('2026-12-23').seed);
  // gleicher Laden, auch wenn unterschiedlich viele Würfe gebraucht wurden
  a.startRound(); b.startRound(); a.drawHand(); a.drawHand();
  for (const r of [a, b]) { r.phase = 'won'; r.openShop(); }
  assert.deepEqual(a.shop.offers, b.shop.offers);

  const store = new Storage(memory());
  const mk = (rounds, total, daily = null) => { const r = new Run(1, 'ivory', { daily }); r.stats.rounds = rounds; r.stats.total = total; return r; };
  assert.equal(store.record(mk(3, 900)).rank, 1);
  const second = mk(3, 950);
  assert.equal(store.record(second).rank, 1);
  assert.equal(store.record(mk(2, 5000)).rank, 3);
  second.stats.rounds = 1;
  assert.equal(store.record(second).rank, 3, 'derselbe Run wird aktualisiert, nicht doppelt eingetragen');
  assert.equal(store.records().runs.length, 3);
  assert.ok(store.record(mk(4, 10, '2026-12-22')).isBest);
  assert.ok(!store.record(mk(1, 10, '2026-12-22')).isBest);
  assert.equal(store.records().daily.length, 1);

  store.set('vd-progress', '{"bestTable":8,"wins":1}');
  const p = store.loadProgress();
  assert.ok(isDifficultyUnlocked('hard', p)); assert.ok(!isDifficultyUnlocked('master', p));
}
console.log('✓ Endlos, Stufen, Tages-Run, Bestenliste');

// ── Bot spielt komplette Runs ─────────────────────────────────
function botRun(seed, style = 'ivory', difficulty = 'normal', endless = false) {
  const run = new Run(seed, style, { difficulty });
  const rnd = run.rand;
  // gemessene Trefferquote der gezinkten Seite je Stufe (siehe Regelwerk)
  const LOAD_HIT = [1 / 6, 0.248, 0.333, 0.369];
  const roll = (die) => {
    let face;
    if (die.load && rnd() < LOAD_HIT[die.load.level]) face = die.load.face;
    else do { face = Math.floor(rnd() * die.sides); } while (die.load && face === die.load.face && rnd() < 0.999);
    return {
      ...die, uid: die.uid, value: die.faces[face], sticker: die.stickers[face] ?? null, index: face,
      modded: !!(die.material || die.load || die.engraved || Object.keys(die.stickers).length),
      loadHit: !!die.load && face === die.load.face,
      cocked: rnd() < 0.03, zone: rnd() < 0.25 ? Math.floor(rnd() * 3) : null,
    };
  };
  for (;;) {
    if (run.phase === 'victory' && endless) run.startEndless();
    if (run.phase === 'intro') run.startRound();
    if (run.phase === 'play') {
      let res = run.round.hand.map(roll);
      // einfache Strategie: häufigsten Wert behalten, Rest nachwerfen; Nachwürfe gleichmäßig auf die Würfe verteilen
      for (let n = 0; run.canReroll() && run.preview(res).combo.mult < 4 && (n === 0 || run.round.rerollsLeft >= run.round.handsLeft); n++) {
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
        if (o.kind === 'die') continue; // kein Verwässern des Beutels
        if (o.kind === 'mod' && (process.env.NOMODS || (process.env.MODONLY && o.id !== process.env.MODONLY))) continue;
        if (o.kind === 'mod') {
          // einfache Mod-Strategie: alles auf die 6 ausrichten
          const modCount = (d) => (d.material ? 1 : 0) + (d.load?.level ?? 0) + Object.keys(d.stickers).length + (d.engraved ? 1 : 0);
          for (const die of [...run.bag].sort((a, b) => modCount(a) - modCount(b))) {
            const six = die.faces.indexOf(6);
            const low = die.faces.findIndex((v, f) => v < 4 && !die.stickers[f]);
            const t = o.id === 'number' ? { uid: die.uid, face: low } : { uid: die.uid, face: six };
            if (o.id === 'number' && (low < 0 || o.value < 5)) continue;
            if (run.buy(o, t)) break;
          }
          continue;
        }
        run.buy(o);
      }
      run.upgradeHand();
      run.nextRound();
      continue;
    }
    return { reached: run.table + run.roundIndex / 3, won: run.won };
  }
}
const N = 2000;
const results = Array.from({ length: N }, (_, i) => botRun(1000 + i));
const byTable = Array(9).fill(0);
results.forEach((r) => byTable[Math.floor(r.reached)]++);
console.log(`\nBot (${N} Runs): erreichter Tisch`);
for (let t = 1; t <= 8; t++) console.log(`  Tisch ${t}: ${'█'.repeat(Math.round((byTable[t] / N) * 60))} ${((100 * byTable[t]) / N).toFixed(1)} %`);
console.log(`  Gewonnen: ${((100 * results.filter((r) => r.won).length) / N).toFixed(1)} %`);

// ── Würfelstile mit eigener Regel ──
{
  const ruby = new Run(1, 'ruby');
  assert.equal(ruby.handSize, 6); assert.equal(ruby.bag.length >= 6, true);
  ruby.startRound(); assert.equal(ruby.round.handsLeft, 3); assert.equal(ruby.round.hand.length, 6);
  const brass = new Run(1, 'brass'); assert.equal(brass.coins, 10);
  const obs = new Run(1, 'obsidian'); obs.startRound(); assert.equal(obs.round.rerollsLeft, 4);
  const sap = new Run(1, 'sapphire');
  assert.ok(sap.bag.some((d) => d.material === 'glass')); assert.equal(sap.zones[0], 'crystal');
  const ivory = new Run(1); assert.equal(ivory.style.id, 'ivory');
  const jade = new Run(1, 'jade'), base = new Run(1);
  for (const r of [jade, base]) { r.startRound(); r.round.score = r.target; r._win(); }
  assert.equal(jade.coins - base.coins, 1);
  console.log('✓ Stile');
}
if (!process.env.NOSTYLES) {
  console.log('\nBot je Stil (1000 Runs): gewonnen');
  for (const st of ['ivory', 'jade', 'obsidian', 'brass', 'sapphire', 'ruby']) {
    const rs = Array.from({ length: 1000 }, (_, i) => botRun(5000 + i, st));
    console.log(`  ${st.padEnd(9)} ${((100 * rs.filter((r) => r.won).length) / 1000).toFixed(1)} %  Ø Tisch ${(rs.reduce((a, r) => a + r.reached, 0) / 1000).toFixed(2)}`);
  }
}
{
  console.log('\nBot je Stufe (1000 Runs): gewonnen');
  for (const df of DIFFICULTIES) {
    const rs = Array.from({ length: 1000 }, (_, i) => botRun(9000 + i, 'ivory', df.id, true));
    const deep = rs.filter((r) => r.won).map((r) => Math.floor(r.reached)).sort((a, b) => a - b);
    console.log(`  ${df.name.padEnd(8)} ${((100 * deep.length) / 1000).toFixed(1)} %  Endlos danach: Median Tisch ${deep[deep.length >> 1] ?? '–'}, höchstens ${deep.at(-1) ?? '–'}`);
  }
}

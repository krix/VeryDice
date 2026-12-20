// Wertet einen Wurf: (Grundwert + Augensumme + Boni) × (Multiplikator + Boni).
// Liefert neben dem Ergebnis eine Schritt-für-Schritt-Liste, damit die Oberfläche
// jeden Bonus einzeln aufblitzen lassen kann.
import { RUNE_BASE, RUNE_MULT, resolveJokers, detect, comboIndices } from './combos.js';
import { CHARMS, ZONES, MODS } from './content.js';

/**
 * @param {Array<{type:string, sides:number, value:number, cocked?:boolean, zone?:number|null, touching?:boolean}>} dice
 * @param {object} run Run-Zustand (charms, zones, runes, coins, bag, round)
 * @param {{zonesOff?:boolean}} [opts]
 */
export function scoreHand(dice, run, { zonesOff = false } = {}) {
  // Stern-Aufkleber oben = Joker wie ein schiefer Würfel
  const values = resolveJokers(dice.map((d) => (d.sticker === 'star' ? { ...d, cocked: true } : d)));
  const scored = dice.map((d, i) => ({ ...d, value: values[i] }));
  const { combo } = detect(values);
  const level = run.runes?.[combo.id] ?? 0;
  const steps = [];
  const s = {
    dice: scored,
    combo,
    run,
    base: combo.base + level * RUNE_BASE,
    mult: combo.mult + level * RUNE_MULT,
    coins: 0,
    rerolls: 0,
    addBase(n, src) { this.base += n; steps.push({ src, text: `+${fmt(n)} Grundwert`, kind: 'base', base: this.base, mult: this.mult }); },
    addMult(n, src) { this.mult += n; steps.push({ src, text: `+${fmt(n)} Mult`, kind: 'mult', base: this.base, mult: this.mult }); },
    timesMult(f, src) { this.mult *= f; steps.push({ src, text: `×${fmt(f)} Mult`, kind: 'xmult', base: this.base, mult: this.mult }); },
    addCoins(n, src) { this.coins += n; steps.push({ src, text: `+${n} Münze${n > 1 ? 'n' : ''}`, kind: 'coins' }); },
  };
  steps.push({ src: combo.name + (level ? ` (Stufe ${level + 1})` : ''), text: `${s.base} × ${s.mult}`, kind: 'combo', base: s.base, mult: s.mult });

  const eyes = scored.reduce((a, d) => a + d.value, 0);
  s.addBase(eyes, 'Augen');

  // Würfel-Mods: Gravur und Glas zählen nur, wenn der Würfel Teil der Kombination ist
  const inCombo = comboIndices(values, combo.id);
  const broken = [];
  scored.forEach((d, i) => {
    if (d.engraved && inCombo.has(i)) s.addBase(5, MODS.engrave.name);
    if (d.material === 'glass' && inCombo.has(i)) { s.timesMult(3, MODS.glass.name); broken.push(i); }
    if (d.sticker === 'x2') s.timesMult(2, MODS.x2.name);
    if (d.sticker === 'gold') s.addCoins(3, MODS.gold.name);
    if (d.sticker === 'plus') s.addBase(20, MODS.plus.name);
    if (d.sticker === 'clover') { s.rerolls++; steps.push({ src: MODS.clover.name, text: '+1 Nachwurf', kind: 'coins' }); }
  });

  if (!zonesOff) {
    run.zones.forEach((z, slot) => {
      if (!z) return;
      const onIt = scored.filter((d) => d.zone === slot);
      ZONES[z].apply.call(ZONES[z], s, onIt);
    });
  }
  for (const id of run.charms) CHARMS[id].onScore?.call(CHARMS[id], s);

  const total = Math.round(s.base * s.mult);
  return { total, base: s.base, mult: s.mult, coins: s.coins, rerolls: s.rerolls, combo, level, values, steps, inCombo, glassAtRisk: broken };
}

const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '').replace('.', ','));

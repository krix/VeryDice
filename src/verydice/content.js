// Spielinhalte: Glücksbringer, Felder, Bosse, Würfel im Laden, Punkteschwellen.
// Alle Effekte arbeiten auf einem Wertungs-Kontext `s` (siehe scoring.js):
//   s.base, s.mult, s.dice (gewertete Würfel), s.combo, s.run (Run-Zustand), s.log(text)

export const DIE_SIDES = { d4: 4, d6: 6, d8: 8, d10: 10, d12: 12, d20: 20 };
export const DIE_LABEL = { d4: 'D4', d6: 'D6', d8: 'D8', d10: 'D10', d12: 'D12', d20: 'D20' };
export const DIE_PRICE = { d4: 4, d6: 4, d8: 2, d10: 3, d12: 3, d20: 4 };
/** Würfeltypen, die der Laden anbietet. */
export const SHOP_DICE = ['d6']; // Entscheidung 19.12.: nur D6, Tiefe kommt über Mods

/** Punkteschwellen je Tisch: [klein, groß, Boss] – Faktor 1,6 pro Tisch. */
export const TARGETS = [
  [250, 375, 500], [400, 600, 800], [640, 960, 1280], [1000, 1500, 2000],
  [1600, 2400, 3200], [2600, 3900, 5200], [4200, 6300, 8400], [6700, 10000, 13400],
];
/** Endlosmodus: Ab Tisch 9 wächst die Schwelle immer schneller (erst ×1,65, dann je Tisch 6 % mehr). */
export const ENDLESS_GROWTH = 1.65;
export const ENDLESS_ACCEL = 1.06;

/** Schwierigkeitsstufen. `unlock`: Stufe, auf der man dafür einen Run gewonnen haben muss. */
export const DIFFICULTIES = [
  { id: 'easy', name: 'Leicht', rule: 'Ziele 20 % niedriger', target: 0.8 },
  { id: 'normal', name: 'Normal', rule: 'So ist das Spiel gedacht', target: 1 },
  { id: 'hard', name: 'Schwer', rule: 'Ziele 25 % höher', target: 1.25, unlock: 'normal' },
  { id: 'master', name: 'Meister', rule: 'Ziele 25 % höher, und auch in jeder großen Runde wartet ein Boss', target: 1.25, bigBoss: true, unlock: 'hard' },
];
export const DIFFICULTY_BY_ID = Object.fromEntries(DIFFICULTIES.map((d) => [d.id, d]));

/** Schwelle für einen beliebigen Tisch, auch jenseits von Tisch 8. */
export function targetFor(table, roundIndex, difficulty = DIFFICULTY_BY_ID.normal) {
  const over = table - TARGETS.length;
  let t = TARGETS[Math.min(table, TARGETS.length) - 1][roundIndex] * difficulty.target;
  if (over > 0) t *= ENDLESS_GROWTH ** over * ENDLESS_ACCEL ** ((over * (over - 1)) / 2);
  // große Zahlen auf drei Stellen runden, kleine auf Zehner
  const step = over > 0 ? 10 ** Math.max(1, Math.floor(Math.log10(t)) - 2) : difficulty.target === 1 ? 1 : 10;
  return Math.round(t / step) * step;
}

export const ROUND_NAMES = ['Kleine Runde', 'Große Runde', 'Boss-Runde'];
export const ROUND_REWARD = [3, 4, 5];

const isStraight = (id) => id === 'smallStraight' || id === 'bigStraight';

/**
 * Glücksbringer. `onScore` wirkt in der Reihenfolge, in der der Spieler sie trägt.
 * rarity: 1 gewöhnlich, 2 ungewöhnlich, 3 selten, 4 legendär
 */
export const CHARMS = {
  cup: {
    name: 'Würfelbecher', text: '+4 Multiplikator', price: 4, rarity: 1,
    onScore(s) { s.addMult(4, this.name); },
  },
  slope: {
    name: 'Schiefe Bahn', text: 'Jeder schiefe Würfel +3 Multiplikator', price: 5, rarity: 1,
    onScore(s) { const n = s.dice.filter((d) => d.cocked).length; if (n) s.addMult(3 * n, this.name); },
  },
  piggy: {
    name: 'Sparschwein', text: '+1 Multiplikator je 3 Münzen, die du besitzt', price: 5, rarity: 1,
    onScore(s) { const n = Math.floor(s.run.coins / 3); if (n) s.addMult(n, this.name); },
  },
  twins: {
    name: 'Zwillinge', text: 'Pasch und Zwei Paare: Multiplikator ×2', price: 5, rarity: 2,
    onScore(s) { if (s.combo.id === 'pair' || s.combo.id === 'twoPair') s.timesMult(2, this.name); },
  },
  stairs: {
    name: 'Treppe', text: 'Straßen: +1 Multiplikator je Würfel in der Straße', price: 6, rarity: 2,
    onScore(s) { if (isStraight(s.combo.id)) s.addMult(s.combo.id === 'bigStraight' ? 5 : 4, this.name); },
  },
  magnet: {
    name: 'Magnet', text: 'Würfel, die sich beim Liegenbleiben berühren: je +15 Grundwert', price: 6, rarity: 2,
    onScore(s) { const n = s.dice.filter((d) => d.touching).length; if (n) s.addBase(15 * n, this.name); },
  },
  forger: {
    name: 'Fälscher', text: 'Zeigt ein gezinkter Würfel seine gezinkte Zahl: je +4 Multiplikator', price: 5, rarity: 2,
    onScore(s) { const n = s.dice.filter((d) => d.loadHit).length; if (n) s.addMult(4 * n, this.name); },
  },
  miser: {
    name: 'Geizhals', text: 'Multiplikator ×2, wenn du in dieser Runde nicht nachgeworfen hast', price: 7, rarity: 3,
    onScore(s) { if (!s.run.round.usedReroll) s.timesMult(2, this.name); },
  },
  echo: {
    name: 'Echo', text: 'Der letzte Wurf jeder Runde wird zweimal gewertet', price: 8, rarity: 3,
    // Wirkung steckt in run.js (scoreHand)
  },
  workshop: {
    name: 'Werkstatt', text: 'Multiplikator ×1,5 für jeden veränderten Würfel in der Hand', price: 10, rarity: 4,
    onScore(s) {
      const n = s.dice.filter((d) => d.modded).length;
      if (n) s.timesMult(1.5 ** n, this.name);
    },
  },
  thin: {
    name: 'Feinschliff', text: 'Gleichklang: +6 Multiplikator', price: 5, rarity: 1,
    onScore(s) { if (s.combo.id === 'parity') s.addMult(6, this.name); },
  },
  collector: {
    name: 'Sammler', text: '+2 Grundwert für jeden Würfel im Beutel', price: 4, rarity: 1,
    onScore(s) { s.addBase(2 * s.run.bag.length, this.name); },
  },
};

/** Felder auf dem Filz. `onDie` wirkt pro Würfel, der darauf liegt. */
export const ZONES = {
  ember: {
    name: 'Glutring', text: '+2 Multiplikator je Würfel darauf', price: 5, color: '#ff7a3d',
    apply(s, dice) { if (dice.length) s.addMult(2 * dice.length, this.name); },
  },
  gold: {
    name: 'Goldfeld', text: '+1 Münze je Würfel darauf', price: 4, color: '#f2c94c',
    apply(s, dice) { if (dice.length) s.addCoins(dice.length, this.name); },
  },
  mirror: {
    name: 'Spiegel', text: 'Augenzahl zählt doppelt zum Grundwert', price: 5, color: '#9fd8ff',
    apply(s, dice) { const sum = dice.reduce((a, d) => a + d.value, 0); if (sum) s.addBase(sum, this.name); },
  },
  anchor: {
    name: 'Ankerfeld', text: '+10 Grundwert, Würfel bleibt beim Nachwerfen automatisch liegen', price: 4, color: '#7be0a8',
    apply(s, dice) { if (dice.length) s.addBase(10 * dice.length, this.name); },
  },
  crystal: {
    name: 'Kristallfeld', text: 'Multiplikator ×1,5, wenn genau ein Würfel darauf liegt', price: 7, color: '#d59bff',
    apply(s, dice) { if (dice.length === 1) s.timesMult(1.5, this.name); },
  },
};

/** Feste Plätze für Felder (relativ zur Tischgröße, -0.5 … 0.5). Höchstens 3 Felder. */
export const ZONE_SLOTS = [
  { u: -0.24, v: -0.2 },
  { u: 0.24, v: -0.2 },
  { u: 0, v: 0.18 },
];
/** Feldradius als Anteil an der kürzeren Tischseite (≈ 1/6 der Fläche bei 3 Feldern zusammen ½). */
export const ZONE_RADIUS = 0.2;

/**
 * Bosse: verändern die Regeln einer Boss-Runde.
 * mood: Filzfarbe, Haupt- und Streiflicht, Hintergrund und Akzentfarbe der Oberfläche.
 */
export const BOSSES = {
  toll: { name: 'Der Zoll', text: 'Jeder Nachwurf kostet 1 Münze.',
    mood: { felt: '#4d4218', key: '#ffd58a', keyI: 2.5, rim: '#ffb14a', rimI: 1.0, bg: '#120d05', accent: '#ffc65c' } },
  loner: { name: 'Der Einzelgänger', text: 'Nur 2 Würfe, dafür 6 Nachwürfe.', hands: 2, rerolls: 6,
    mood: { felt: '#1c3048', key: '#bcd6ff', keyI: 2.3, rim: '#5f9dff', rimI: 1.6, bg: '#070b14', accent: '#8fbcff' } },
  void: { name: 'Die Leere', text: 'Deine Felder sind ausgeschaltet.',
    mood: { felt: '#2b1f3f', key: '#d9c2ff', keyI: 1.9, rim: '#a45cff', rimI: 2.2, bg: '#0a0612', accent: '#c79bff' } },
  slope: { name: 'Die Schräge', text: 'Der Tisch ist gekippt, Würfel rutschen zur Seite.', tilt: true,
    mood: { felt: '#0f4a50', key: '#c9fff4', keyI: 2.4, rim: '#3fe0cf', rimI: 1.5, bg: '#041011', accent: '#6fe6d8' } },
  stingy: { name: 'Der Knauser', text: 'Nur 3 Würfe in dieser Runde.', hands: 3,
    mood: { felt: '#4f1c22', key: '#ffc9b0', keyI: 2.3, rim: '#ff5a4a', rimI: 1.7, bg: '#130607', accent: '#ff8f7a' } },
};

export const MAX_CHARMS = 5;
export const MAX_ZONES = ZONE_SLOTS.length;
export const MAX_HAND = 7;
export const HAND_UPGRADE_PRICE = 10;
export const REMOVE_DIE_PRICE = 3;
export const RUNE_PRICE = 3;

/**
 * Würfel-Mods: verändern einen einzelnen Würfel im Beutel dauerhaft.
 * target: 'die' (nur Würfel wählen) oder 'face' (Würfel + Seite). Zahl-Aufkleber bringen ihre Zahl aus dem Laden mit.
 */
export const MODS = {
  number: { name: 'Aufkleber: Zahl', text: 'Überklebt eine Seite mit dieser Zahl', price: 2, target: 'face', sticker: true },
  x2: { name: 'Aufkleber: ×2', text: 'Liegt diese Seite oben: Multiplikator ×2', price: 5, target: 'face', sticker: true },
  gold: { name: 'Aufkleber: Gold', text: 'Liegt diese Seite oben: +3 Münzen', price: 3, target: 'face', sticker: true },
  star: { name: 'Aufkleber: Stern', text: 'Liegt diese Seite oben: Joker wie ein schiefer Würfel', price: 5, target: 'face', sticker: true },
  clover: { name: 'Aufkleber: Kleeblatt', text: 'Liegt diese Seite oben: +1 Nachwurf in dieser Runde', price: 4, target: 'face', sticker: true },
  spring: { name: 'Aufkleber: Feder', text: 'Liegt diese Seite oben, hüpft der Würfel noch einmal von selbst', price: 3, target: 'face', sticker: true },
  plus: { name: 'Aufkleber: Plus', text: 'Liegt diese Seite oben: +20 Grundwert', price: 3, target: 'face', sticker: true },
  load: { name: 'Zinken', text: 'Gewicht im Würfel: die gewählte Zahl kommt öfter oben (bis Stufe 3)', price: 3, target: 'face' },
  lead: { name: 'Blei', text: 'Schwer, rollt kaum weiter und bleibt nah am Wurfpunkt', price: 3, target: 'die', material: true },
  rubber: { name: 'Gummi', text: 'Springt wild – gut für Felder und den Magneten', price: 3, target: 'die', material: true },
  glass: { name: 'Glas', text: 'Teil der Kombination: Multiplikator ×3, zerbricht aber mit 1 zu 4 und wird wieder ein einfacher D6', price: 5, target: 'die', material: true },
  engrave: { name: 'Gravur', text: 'Teil der Kombination: +5 Grundwert', price: 2, target: 'die' },
};

/** Zinken: Zusatzgewicht als Anteil der Würfelmasse je Stufe (gemessen: 24,8 / 33,3 / 36,9 % statt 16,7 %). */
export const LOAD_MASS = [0, 0.3, 0.6, 1.0];
export const MAX_LOAD = 3;
export const GLASS_BREAK = 0.25;

/** Physik der Materialien (Faktoren auf Dichte, Werte für Reibung und Sprungkraft). */
export const MATERIAL_PHYSICS = {
  lead: { densityFactor: 3, restitution: 0.18, friction: 0.6 },
  rubber: { densityFactor: 0.9, restitution: 0.82, friction: 0.9 },
  glass: { densityFactor: 2.1, restitution: 0.5, friction: 0.3 },
};

/** Aussehen der Materialien (Themes für die Engine). */
export const MATERIAL_THEMES = {
  lead: { id: 'vd-lead', name: 'Blei', body: '#6b7079', ink: '#f2f2f2', kind: 'metal', rough: 0.5 },
  rubber: { id: 'vd-rubber', name: 'Gummi', body: '#c7372f', ink: '#fff4e8', kind: 'resin', rough: 0.85 },
  glass: { id: 'vd-glass', name: 'Glas', body: '#7fd3ff', ink: '#ffffff', kind: 'glass' },
};

export const STICKER_STYLE = {
  number: { bg: '#fff6dc', fg: '#2a2116' },
  x2: { bg: '#ff8a5c', fg: '#2a1206', label: '×2' },
  gold: { bg: '#f2c94c', fg: '#3a2a05', label: '●' },
  star: { bg: '#d59bff', fg: '#2a0f3a', label: '★' },
  clover: { bg: '#7be0a8', fg: '#0d3320', label: '♣' },
  spring: { bg: '#9fd8ff', fg: '#0c2a3d', label: '↑' },
  plus: { bg: '#8fb7ff', fg: '#0c1c3d', label: '+20' },
};

/** Preis eines Zahl-Aufklebers je nach Zahl (eine 6 ist begehrter als eine 1). */
export const NUMBER_STICKER_PRICE = [0, 1, 1, 2, 2, 3, 4];

/**
 * Würfelstile = Startdecks: jeder Stil hat eine eigene Regel für den ganzen Run.
 * unlock: null = von Anfang an offen, sonst durch Fortschritt über alle Runs.
 */
export const STYLES = [
  { id: 'ivory', name: 'Elfenbein', rule: 'Ausgewogen, keine Besonderheit', unlock: null },
  { id: 'jade', name: 'Jade', rule: '+1 Münze nach jeder gewonnenen Runde, Zinsen höchstens 2', unlock: null, bonusCoins: 1, interestCap: 2 },
  { id: 'obsidian', name: 'Obsidian', rule: '+1 Nachwurf in jeder Runde', unlock: { table: 2, text: 'Erreiche Tisch 2' }, rerolls: 1 },
  { id: 'brass', name: 'Messing', rule: 'Start mit 10 Münzen, Zinsen höchstens 3', unlock: { table: 4, text: 'Erreiche Tisch 4' }, coins: 10, interestCap: 3 },
  { id: 'sapphire', name: 'Saphirglas', rule: 'Start mit einem Glaswürfel und einem Kristallfeld', unlock: { table: 6, text: 'Erreiche Tisch 6' }, glassDie: true, zone: 'crystal' },
  { id: 'ruby', name: 'Rubinkristall', rule: '6 Würfel pro Hand und +2 Nachwürfe, aber nur 3 Würfe pro Runde', unlock: { wins: 1, text: 'Gewinne einen Run' }, handSize: 6, hands: 3, rerolls: 2 },
];
export const STYLE_BY_ID = Object.fromEntries(STYLES.map((s) => [s.id, s]));

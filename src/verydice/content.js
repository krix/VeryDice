// Spielinhalte: Glücksbringer, Felder, Bosse, Würfel im Laden, Punkteschwellen.
// Alle Effekte arbeiten auf einem Wertungs-Kontext `s` (siehe scoring.js):
//   s.base, s.mult, s.dice (gewertete Würfel), s.combo, s.run (Run-Zustand), s.log(text)

export const DIE_SIDES = { d4: 4, d6: 6, d8: 8, d10: 10, d12: 12, d20: 20 };
export const DIE_LABEL = { d4: 'D4', d6: 'D6', d8: 'D8', d10: 'D10', d12: 'D12', d20: 'D20' };
export const DIE_PRICE = { d4: 4, d6: 4, d8: 2, d10: 3, d12: 3, d20: 4 };

/** Punkteschwellen je Tisch: [klein, groß, Boss] – Faktor 1,6 pro Tisch. */
export const TARGETS = [
  [250, 375, 500], [400, 600, 800], [640, 960, 1280], [1000, 1500, 2000],
  [1600, 2400, 3200], [2600, 3900, 5200], [4200, 6300, 8400], [6700, 10000, 13400],
];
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
    name: 'Zwillinge', text: 'Pasch und Zwei Paare: Multiplikator ×2', price: 6, rarity: 2,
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
  giant: {
    name: 'Riese', text: 'D20 zählen ihre Augen doppelt', price: 5, rarity: 2,
    onScore(s) { const sum = s.dice.filter((d) => d.type === 'd20').reduce((a, d) => a + d.value, 0); if (sum) s.addBase(sum, this.name); },
  },
  miser: {
    name: 'Geizhals', text: 'Multiplikator ×2, wenn du in dieser Runde nicht nachgeworfen hast', price: 7, rarity: 3,
    onScore(s) { if (!s.run.round.usedReroll) s.timesMult(2, this.name); },
  },
  echo: {
    name: 'Echo', text: 'Der letzte Wurf jeder Runde wird zweimal gewertet', price: 8, rarity: 3,
    // Wirkung steckt in run.js (scoreHand)
  },
  king: {
    name: 'Würfelkönig', text: 'Multiplikator ×1,5 für jeden Würfeltyp in der Hand ab dem zweiten', price: 10, rarity: 4,
    onScore(s) {
      const types = new Set(s.dice.map((d) => d.type)).size;
      if (types > 1) s.timesMult(1.5 ** (types - 1), this.name);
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

/** Bosse: verändern die Regeln einer Boss-Runde. */
export const BOSSES = {
  toll: { name: 'Der Zoll', text: 'Jeder Nachwurf kostet 1 Münze.' },
  loner: { name: 'Der Einzelgänger', text: 'Nur 2 Würfe, dafür 6 Nachwürfe.', hands: 2, rerolls: 6 },
  void: { name: 'Die Leere', text: 'Deine Felder sind ausgeschaltet.' },
  slope: { name: 'Die Schräge', text: 'Der Tisch ist gekippt, Würfel rutschen zur Seite.', tilt: true },
  stingy: { name: 'Der Knauser', text: 'Nur 3 Würfe in dieser Runde.', hands: 3 },
};

export const MAX_CHARMS = 5;
export const MAX_ZONES = ZONE_SLOTS.length;
export const MAX_HAND = 7;
export const HAND_UPGRADE_PRICE = 10;
export const REMOVE_DIE_PRICE = 3;
export const RUNE_PRICE = 3;

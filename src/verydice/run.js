// Ablauf eines Runs: Tische, Runden, Würfe, Nachwürfe, Münzen und Laden.
// Reine Logik ohne Grafik – die Oberfläche liest den Zustand und ruft die Aktionen auf.
import { createRng } from '../core/rng.js';
import { COMBOS } from './combos.js';
import { scoreHand } from './scoring.js';
import { DIE_TYPES } from '../core/dice-types.js';
import {
  MODS, MAX_LOAD, GLASS_BREAK, SHOP_DICE, NUMBER_STICKER_PRICE, STYLE_BY_ID,
  CHARMS, ZONES, BOSSES, TARGETS, ROUND_NAMES, ROUND_REWARD, DIE_SIDES, DIE_LABEL, DIE_PRICE,
  MAX_CHARMS, MAX_ZONES, MAX_HAND, HAND_UPGRADE_PRICE, REMOVE_DIE_PRICE, RUNE_PRICE,
} from './content.js';

export const START = { coins: 4, hands: 4, rerolls: 3, handSize: 5, bag: ['d6', 'd6', 'd6', 'd6', 'd6'] };

export class Run {
  /** @param {string} [styleId] Würfelstil = Startdeck mit eigener Regel (siehe STYLES) */
  constructor(seed, styleId = 'ivory') {
    this.rand = createRng(seed);
    this.style = STYLE_BY_ID[styleId] ?? STYLE_BY_ID.ivory;
    const st = this.style;
    this.uid = 1;
    this.handSize = st.handSize ?? START.handSize;
    this.bag = START.bag.map((type) => this._die(type));
    while (this.bag.length < this.handSize) this.bag.push(this._die('d6'));
    if (st.glassDie) this.bag[0].material = 'glass';
    this.charms = [];
    this.zones = Array(MAX_ZONES).fill(null);
    if (st.zone) this.zones[0] = st.zone;
    this.runes = {};
    this.coins = st.coins ?? START.coins;
    this.table = 1;          // 1 … 8
    this.roundIndex = 0;     // 0 klein, 1 groß, 2 Boss
    this.handUpgradeTable = 0;
    this.bossOrder = shuffle(Object.keys(BOSSES), this.rand);
    this.phase = 'intro';    // intro → play → won → shop → intro … | lost | victory
    this.round = null;
    this.shop = null;
    this.stats = { hands: 0, best: 0 };
  }

  _die(type) {
    return {
      uid: this.uid++, type, sides: DIE_SIDES[type],
      faces: [...DIE_TYPES[type].faceValue], // Zahl je Seite (Index wie in der Engine)
      stickers: {},                          // Seite → 'number' | 'x2' | 'gold' | 'star'
      load: null,                            // { face, level } – gezinkte Seite kommt öfter oben
      material: null,                        // 'lead' | 'rubber' | 'glass'
      engraved: false,
    };
  }

  get boss() { return this.roundIndex === 2 ? BOSSES[this.bossOrder[(this.table - 1) % this.bossOrder.length]] : null; }
  get target() { return TARGETS[this.table - 1][this.roundIndex]; }
  get roundName() { return ROUND_NAMES[this.roundIndex]; }

  /** Würfe der kommenden Runde (Boss und Stil berücksichtigt). */
  get roundHands() { return Math.min(this.boss?.hands ?? 99, this.style.hands ?? START.hands); }
  /** Nachwürfe der kommenden Runde. */
  get roundRerolls() { return (this.boss?.rerolls ?? START.rerolls) + (this.style.rerolls ?? 0); }

  /** Startet die aktuelle Runde. */
  startRound() {
    this.round = {
      score: 0,
      handsLeft: this.roundHands,
      rerollsLeft: this.roundRerolls,
      usedReroll: false,
      hand: null,
      history: [],
    };
    this.phase = 'play';
    this.drawHand();
  }

  /** Zieht zufällig `handSize` Würfel aus dem Beutel. */
  drawHand() {
    this.round.hand = shuffle([...this.bag], this.rand).slice(0, this.handSize);
    return this.round.hand;
  }

  /** Darf nachgeworfen werden? (Zoll-Boss: kostet 1 Münze) */
  canReroll() {
    if (this.phase !== 'play' || this.round.rerollsLeft <= 0) return false;
    if (this.boss === BOSSES.toll && this.coins < 1) return false;
    return true;
  }

  useReroll() {
    if (!this.canReroll()) return false;
    this.round.rerollsLeft--;
    this.round.usedReroll = true;
    if (this.boss === BOSSES.toll) this.coins--;
    return true;
  }

  /** Vorschau ohne Zustandsänderung. */
  preview(results) {
    return scoreHand(results, this, { zonesOff: this.boss === BOSSES.void });
  }

  /**
   * Wertet den liegenden Wurf.
   * @param {Array} results Würfel mit value, cocked, zone, touching
   */
  scoreHand(results) {
    const r = this.round;
    let res = this.preview(results);
    const last = r.handsLeft === 1;
    let total = res.total;
    if (last && this.charms.includes('echo')) {
      total *= 2;
      res = { ...res, steps: [...res.steps, { src: CHARMS.echo.name, text: 'zählt doppelt', kind: 'xmult' }] };
    }
    // Glas kann zerbrechen
    const broken = [];
    for (const i of res.glassAtRisk ?? []) {
      if (this.rand() < GLASS_BREAK) {
        const uid = results[i].uid;
        const k = this.bag.findIndex((d) => d.uid === uid);
        // zerbrochenes Glas: übrig bleibt ein einfacher Würfel ohne Mods
        if (k >= 0) { broken.push(this.bag[k]); this.bag[k] = { ...this._die(this.bag[k].type), uid }; this.uid--; }
      }
    }
    res = { ...res, broken };
    r.score += total;
    r.handsLeft--;
    r.rerollsLeft += res.rerolls ?? 0;
    this.coins += res.coins;
    r.history.push({ combo: res.combo.name, total });
    this.stats.hands++;
    this.stats.best = Math.max(this.stats.best, total);

    if (r.score >= this.target) this._win();
    else if (r.handsLeft <= 0) this.phase = 'lost';
    else this.drawHand();
    return { ...res, total };
  }

  _win() {
    const r = this.round;
    const reward = ROUND_REWARD[this.roundIndex] + (this.style.bonusCoins ?? 0);
    const unused = r.handsLeft;
    const interest = Math.min(this.style.interestCap ?? 5, Math.floor(this.coins / 5));
    this.lastReward = { reward, unused, interest, total: reward + unused + interest };
    this.coins += this.lastReward.total;
    const finalRound = this.table === TARGETS.length && this.roundIndex === 2;
    this.phase = finalRound ? 'victory' : 'won';
  }

  /** Nach einer gewonnenen Runde: Laden öffnen. */
  openShop() {
    this.phase = 'shop';
    this.shop = { rerollCost: 2, offers: [] };
    this._fillShop();
  }

  _fillShop() {
    const owned = new Set(this.charms);
    const charmPool = Object.keys(CHARMS).filter((id) => !owned.has(id));
    const offers = [];
    for (let i = 0; i < 2 && charmPool.length; i++) {
      const id = pickWeighted(charmPool, (c) => [0, 6, 3, 1.5, 0.5][CHARMS[c].rarity], this.rand);
      charmPool.splice(charmPool.indexOf(id), 1);
      offers.push({ kind: 'charm', id, price: CHARMS[id].price });
    }
    for (let i = 0; i < 2; i++) {
      const roll = this.rand();
      if (roll < 0.25) {
        const type = pick(SHOP_DICE, this.rand);
        offers.push({ kind: 'die', id: type, price: DIE_PRICE[type] });
      } else if (roll < 0.62) {
        const id = pick(Object.keys(MODS), this.rand);
        if (id === 'number') {
          const value = 1 + Math.floor(this.rand() * 6);
          offers.push({ kind: 'mod', id, value, price: NUMBER_STICKER_PRICE[value] });
        } else offers.push({ kind: 'mod', id, price: MODS[id].price });
      } else if (roll < 0.85) {
        const combo = pick(COMBOS.filter((c) => c.id !== 'high'), this.rand);
        offers.push({ kind: 'rune', id: combo.id, price: RUNE_PRICE });
      } else {
        const z = pick(Object.keys(ZONES), this.rand);
        offers.push({ kind: 'zone', id: z, price: ZONES[z].price });
      }
    }
    this.shop.offers = offers;
  }

  describe(offer) {
    switch (offer.kind) {
      case 'charm': return { title: CHARMS[offer.id].name, text: CHARMS[offer.id].text, tag: 'Glücksbringer' };
      case 'die': return { title: DIE_LABEL[offer.id], text: `Neuer ${DIE_LABEL[offer.id]} für deinen Beutel`, tag: 'Würfel' };
      case 'rune': {
        const c = COMBOS.find((k) => k.id === offer.id);
        return { title: `Rune: ${c.name}`, text: `${c.name} +1 Stufe (+15 Grundwert, +1 Mult)`, tag: 'Rune' };
      }
      case 'zone': return { title: ZONES[offer.id].name, text: ZONES[offer.id].text, tag: 'Feld' };
      case 'mod':
        if (offer.id === 'number') return { title: `Aufkleber: ${offer.value}`, text: `Überklebt eine Seite deiner Wahl mit einer ${offer.value}`, tag: 'Aufkleber' };
        return { title: MODS[offer.id].name, text: MODS[offer.id].text, tag: MODS[offer.id].sticker ? 'Aufkleber' : 'Würfel-Mod' };
    }
  }

  canBuy(offer) {
    if (offer.sold || this.coins < offer.price) return false;
    if (offer.kind === 'charm' && this.charms.length >= MAX_CHARMS) return false;
    if (offer.kind === 'zone' && !this.zones.includes(null)) return false;
    return true;
  }

  /** Darf dieser Mod auf diesen Würfel (und diese Seite)? */
  canMod(modId, die, face) {
    const m = MODS[modId];
    if (!die) return false;
    if (m.material && die.material) return false;
    if (modId === 'engrave' && die.engraved) return false;
    if (modId === 'load' && die.load && (die.load.face !== face || die.load.level >= MAX_LOAD)) return false;
    if (m.target !== 'die' && (face == null || face < 0 || face >= die.faces.length)) return false;
    return true;
  }

  buy(offer, target) {
    if (!this.canBuy(offer)) return false;
    if (offer.kind === 'mod') {
      const die = this.bag.find((d) => d.uid === target?.uid);
      if (!this.canMod(offer.id, die, target?.face)) return false;
      const m = MODS[offer.id];
      if (offer.id === 'number') {
        const v = offer.value;
        if (!(v >= 1 && v <= die.sides)) return false;
        die.faces[target.face] = v;
        die.stickers[target.face] = 'number';
      } else if (m.sticker) die.stickers[target.face] = offer.id;
      else if (offer.id === 'load') die.load = { face: target.face, level: (die.load?.level ?? 0) + 1 };
      else if (m.material) die.material = offer.id;
      else if (offer.id === 'engrave') die.engraved = true;
    }
    this.coins -= offer.price;
    offer.sold = true;
    if (offer.kind === 'charm') this.charms.push(offer.id);
    if (offer.kind === 'die') this.bag.push(this._die(offer.id));
    if (offer.kind === 'rune') this.runes[offer.id] = (this.runes[offer.id] ?? 0) + 1;
    if (offer.kind === 'zone') this.zones[this.zones.indexOf(null)] = offer.id;
    return true;
  }

  rerollShop() {
    if (this.coins < this.shop.rerollCost) return false;
    this.coins -= this.shop.rerollCost;
    this.shop.rerollCost++;
    this._fillShop();
    return true;
  }

  sellCharm(id) {
    const i = this.charms.indexOf(id);
    if (i < 0) return false;
    this.charms.splice(i, 1);
    this.coins += Math.floor(CHARMS[id].price / 2);
    return true;
  }

  sellZone(slot) {
    const z = this.zones[slot];
    if (!z) return false;
    this.zones[slot] = null;
    this.coins += Math.floor(ZONES[z].price / 2);
    return true;
  }

  canRemoveDie() { return this.coins >= REMOVE_DIE_PRICE && this.bag.length > this.handSize; }
  removeDie(uid) {
    if (!this.canRemoveDie()) return false;
    const i = this.bag.findIndex((d) => d.uid === uid);
    if (i < 0) return false;
    this.bag.splice(i, 1);
    this.coins -= REMOVE_DIE_PRICE;
    return true;
  }

  canUpgradeHand() {
    return this.handSize < MAX_HAND && this.coins >= HAND_UPGRADE_PRICE && this.handUpgradeTable !== this.table
      && this.bag.length > this.handSize;
  }
  upgradeHand() {
    if (!this.canUpgradeHand()) return false;
    this.coins -= HAND_UPGRADE_PRICE;
    this.handSize++;
    this.handUpgradeTable = this.table;
    return true;
  }

  /** Laden verlassen, nächste Runde vorbereiten. */
  nextRound() {
    this.roundIndex++;
    if (this.roundIndex > 2) { this.roundIndex = 0; this.table++; }
    this.shop = null;
    this.phase = 'intro';
  }
}

export function shuffle(a, rand) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const pick = (a, rand) => a[Math.floor(rand() * a.length)];
function pickWeighted(a, w, rand) {
  const total = a.reduce((s, x) => s + w(x), 0);
  let r = rand() * total;
  for (const x of a) { r -= w(x); if (r <= 0) return x; }
  return a[a.length - 1];
}

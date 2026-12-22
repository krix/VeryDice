// Die Wertung als kleiner Auftritt: Würfel für Würfel leuchtet auf, Grundwert und Multiplikator
// zählen hoch, dann knallen beide zusammen und die Punkte fliegen in den Punktestand.
// Tippen beschleunigt, noch einmal tippen überspringt.
import * as THREE from 'three';
import { ZONES } from './content.js';

const COLOR = { base: '#6fc0ff', mult: '#ff8a5c', xmult: '#ff5d5d', coins: '#ffd34d', combo: '#ffe2a0' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class ScoreShow {
  /**
   * @param {object} deps
   * @param {HTMLElement} deps.board Tafel mit Grundwert × Mult
   * @param {HTMLElement} deps.layer Ebene für schwebende Zahlen
   * @param {(n:number)=>string} deps.num Punkte formatieren
   * @param {(n:number)=>string} deps.fmt Multiplikator formatieren
   */
  constructor({ board, layer, scene, stage, fx, sounds, num, fmt, calm }) {
    Object.assign(this, { board, layer, scene, stage, fx, sounds, num, fmt, calm });
    this.pace = 1;       // Grundtempo aus den Einstellungen (größer = schneller)
    this.boost = 1;      // durch Antippen
    this.waiting = null;
    this.running = false;
  }

  /** Antippen während der Wertung: erst viermal so schnell, dann sofort zum Ergebnis. */
  hurry() {
    if (!this.running) return;
    this.boost = this.boost === 1 ? 4 : Infinity;
    if (this.boost === Infinity) this._wake();
  }

  _wake() { const w = this.waiting; this.waiting = null; w?.(); }

  _wait(ms) {
    if (this.boost === Infinity) return Promise.resolve();
    return new Promise((resolve) => {
      const t = setTimeout(() => { this.waiting = null; resolve(); }, ms / (this.pace * this.boost));
      this.waiting = () => { clearTimeout(t); resolve(); };
    });
  }

  /** Zählt in `ms` von a nach b. */
  async _count(a, b, ms, show) {
    const steps = Math.max(1, Math.round(ms / 32));
    for (let i = 1; i <= steps && this.boost !== Infinity; i++) {
      const k = 1 - (1 - i / steps) ** 3;
      show(a + (b - a) * k);
      await this._wait(32);
    }
    show(b);
  }

  /**
   * @param {object} res Ergebnis von Run.scoreHand()
   * @param {object} ctx { dice: Würfel der Engine, zones, before, target, charmEl(id), setScore(n) }
   */
  async play(res, ctx) {
    this.running = true;
    this.boost = 1;
    const { board } = this;
    board.innerHTML = `<div class="sb-src"></div><div class="sb-boxes"><b class="sb-base">0</b><i>×</i><b class="sb-mult">0</b></div>`;
    board.className = 'score-board';
    board.hidden = false;
    const src = board.querySelector('.sb-src'), baseEl = board.querySelector('.sb-base'), multEl = board.querySelector('.sb-mult');
    let base = 0, mult = 0, n = 0;
    const show = () => { baseEl.textContent = this.num(Math.round(base)); multEl.textContent = this.fmt(mult); };
    const label = (kind, a, b = '') => { src.innerHTML = `<span class="${kind}">${esc(a)}${b ? ` <b>${esc(b)}</b>` : ''}</span>`; };

    for (const [i, st] of res.steps.entries()) {
      const silent = this.boost === Infinity;
      if (st.kind === 'combo') {
        base = st.base; mult = st.mult; show();
        label('combo', st.src);
        if (!silent) { this._light(ctx, st.dice, COLOR.combo, 0.6); this.sounds.step('base', 0); pop(baseEl); pop(multEl); }
        await this._wait(520);
        continue;
      }
      if (st.eyes) {
        label('base', 'Augen');
        for (const d of st.dice) {
          base += res.values[d];
          show();
          if (this.boost !== Infinity) {
            this._light(ctx, [d], COLOR.base);
            this._float(ctx, d, `+${res.values[d]}`, 'base');
            this.sounds.step('base', n);
            pop(baseEl);
          }
          n++;
          await this._wait(135);
        }
        base = st.base; show();
        await this._wait(160);
        continue;
      }
      if (st.base != null) base = st.base;
      if (st.mult != null) mult = st.mult;
      show();
      label(st.kind, st.src, st.text);
      if (!silent) {
        const color = st.zone != null ? ZONES[ctx.zones[st.zone]]?.color ?? COLOR[st.kind] : COLOR[st.kind];
        this._light(ctx, st.dice, color, st.kind === 'xmult' ? 1.5 : 1);
        if (st.kind === 'xmult') for (const d of st.dice ?? []) this._sparks(ctx, d, color, 14);
        if (st.charm) flash(ctx.charmEl(st.charm));
        pop(st.kind === 'base' ? baseEl : multEl);
        if (st.kind === 'xmult') shake(board);
        this.sounds.step(st.kind, n);
      }
      n++;
      // je länger die Kette, desto schneller wird sie
      await this._wait(Math.max(170, 400 - i * 22) + (st.kind === 'xmult' ? 90 : 0));
    }

    // ── Zusammenprall ──
    await this._wait(120);
    const share = res.total / ctx.target;
    const tier = share >= 1 ? 3 : share >= 0.5 ? 2 : share >= 0.2 ? 1 : 0;
    board.classList.add('clash');
    await this._wait(170);
    board.innerHTML = `<div class="sb-total tier${tier}">0</div>`;
    board.classList.remove('clash');
    const totalEl = board.firstElementChild;
    this.sounds.total(tier);
    const color = ['#ffe2a0', '#ffd27a', '#ffb347', '#ff8a3d'][tier];
    this.fx.flash(color, 0.35 + tier * 0.35);
    ctx.dice.forEach((die, d) => { this.fx.pulse(die, color, { power: 0.6 + tier * 0.35, duration: 0.5 }); if (tier) this._sparks(ctx, d, color, tier * 12); });
    if (tier >= 2 && !this.calm) shake(this.scene, tier === 3 ? 'quake' : 'shake');
    await this._count(0, res.total, 260 + tier * 130, (v) => { totalEl.textContent = this.num(Math.round(v)); });
    if (res.broken?.length) {
      totalEl.insertAdjacentHTML('afterend', `<div class="sb-src"><span class="xmult">Glas zerbrochen${res.broken.length > 1 ? ` <b>×${res.broken.length}</b>` : ''}</span></div>`);
      this.sounds.shatter();
      ctx.dice.forEach((die, d) => { if (res.broken.some((b) => b.uid === ctx.uids[d])) this._sparks(ctx, d, '#bfe9ff', 30); });
      await this._wait(350);
    }
    await this._wait(480 + tier * 120);

    // ── Punkte wandern in den Stand ──
    board.classList.add('fly');
    await this._wait(230);
    await this._count(ctx.before, ctx.before + res.total, 380, (v) => ctx.setScore(Math.round(v)));
    const reached = ctx.before < ctx.target && ctx.before + res.total >= ctx.target;
    if (reached) this.sounds.win();
    await this._wait(reached ? 650 : 120);
    board.hidden = true;
    board.innerHTML = '';
    this.layer.innerHTML = '';
    this.running = false;
  }

  _light(ctx, dice, color, power = 1) {
    for (const d of dice ?? []) if (ctx.dice[d]) this.fx.pulse(ctx.dice[d], color, { power });
  }

  _sparks(ctx, d, color, count) { if (ctx.dice[d]) this.fx.burst(ctx.dice[d].curP, color, count); }

  _float(ctx, d, text, kind) {
    const die = ctx.dice[d];
    if (!die) return;
    const p = this.stage.toScreen(new THREE.Vector3(die.curP.x, die.curP.y + 2.2, die.curP.z));
    const el = document.createElement('span');
    el.className = `float ${kind}`;
    el.textContent = text;
    el.style.left = `${p.x}px`;
    el.style.top = `${p.y}px`;
    el.addEventListener('animationend', () => el.remove());
    this.layer.appendChild(el);
  }
}

function restart(el, cls) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth; // Animation neu starten
  el.classList.add(cls);
  el.addEventListener('animationend', () => el.classList.remove(cls), { once: true });
}
const pop = (el) => restart(el, 'pop');
const flash = (el) => restart(el, 'flash');
const shake = (el, cls = 'shake') => restart(el, cls);

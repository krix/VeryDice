// Startbildschirm, Auswahl für einen neuen Run und Bestenliste. Zeichnet nur in das Panel
// und meldet Entscheidungen über `actions`; der Spielablauf selbst steckt in main.js.
import { THEMES } from '../render/themes.js';
import { STYLES, STYLE_BY_ID, DIFFICULTIES, DIFFICULTY_BY_ID, ROUND_NAMES, CHARMS } from './content.js';
import { dailySetup } from './run.js';
import { isStyleUnlocked, isDifficultyUnlocked, today } from './storage.js';
import { charmArt } from './art.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const themeOf = (id) => THEMES.find((t) => t.id === id);
export const swatch = (id) => `<span class="swatch" style="background:${themeOf(id).body};color:${themeOf(id).ink}">6</span>`;
const dayName = (iso, opts = { day: 'numeric', month: 'long' }) => new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE', opts);
export const placeOf = (r) => `Tisch ${r.table} · ${ROUND_NAMES[r.roundIndex]}`;

export class Menu {
  /**
   * @param {HTMLElement} panel
   * @param {object} deps { storage, progress, num, actions: { resume(daily), newRun(style, difficulty), daily(), tutorial(), setFast(on), isFast() } }
   */
  constructor(panel, deps) {
    this.panel = panel;
    Object.assign(this, deps);
    this.armed = false;
  }

  _button(cls, html, fn, parent = this.panel) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.innerHTML = html;
    b.addEventListener('click', fn);
    parent.appendChild(b);
    return b;
  }

  home() {
    const { storage, actions, panel } = this;
    this.armed = false;
    panel.innerHTML = `<div class="logo"><span class="logo-die a">${pips(5)}</span><h1>Very<em>Dice</em></h1><span class="logo-die b">${pips(3)}</span></div>`;
    const saved = storage.loadRun(false)?.run;
    if (saved) {
      const inside = `${placeOf(saved)} · ${esc(saved.style.name)}${saved.difficulty.id === 'normal' ? '' : ` · ${saved.difficulty.name}`}`;
      this._button('primary menu-main', `Fortsetzen<small>${inside}</small>`, () => actions.resume(false));
    }
    this._button(saved ? 'menu-item' : 'primary menu-main', saved ? '<b>Neuer Run</b>' : 'Neuer Run', () => this.setup(!!saved));

    const day = today();
    const d = dailySetup(day);
    let daily = storage.loadRun(true)?.run;
    if (daily && daily.daily !== day) { storage.record(daily); storage.clearRun(true); daily = null; } // von gestern: abschließen
    const bestToday = storage.records().daily.find((e) => e.day === day);
    this._button('menu-item daily', `<span class="mini">${charmArt(d.charm)}</span><span><b>Tages-Run</b><small>${dayName(day)}: Stil ${esc(STYLE_BY_ID[d.styleId].name)}, geschenkt: ${esc(CHARMS[d.charm].name)}</small>
      ${daily ? `<small class="hi">Läuft: ${placeOf(daily)}</small>` : bestToday ? `<small class="hi">Dein Bestwert heute: Tisch ${bestToday.table}, ${this.num(bestToday.total)} Punkte</small>` : ''}</span>`,
    () => (daily ? actions.resume(true) : actions.daily()));

    const row = document.createElement('div');
    row.className = 'menu-row';
    panel.appendChild(row);
    this._button('menu-item', '<b>Bestenliste</b>', () => this.records('runs'), row);
    this._button('menu-item', '<b>Einführung</b>', () => {
      if (saved && !this.armed) { this.armed = true; row.lastChild.innerHTML = '<b>Laufenden Run ersetzen?</b>'; row.lastChild.classList.add('armed'); return; }
      actions.tutorial();
    }, row);
    const speed = this._button('menu-item toggle', '', () => { actions.setFast(!actions.isFast()); label(); });
    const label = () => { speed.innerHTML = `<b>Tempo der Wertung</b><span>${actions.isFast() ? 'Schnell' : 'Normal'}</span>`; };
    label();
  }

  /** Stil und Schwierigkeit wählen. */
  setup(replaces) {
    const { storage, progress, panel, actions } = this;
    let style = storage.get('vd-style');
    if (!isStyleUnlocked(style, progress)) style = 'ivory';
    let diff = storage.get('vd-difficulty');
    if (!isDifficultyUnlocked(diff, progress)) diff = 'normal';
    const draw = () => {
      const top = panel.scrollTop;
      const df = DIFFICULTY_BY_ID[diff];
      panel.innerHTML = `<div class="shop-head"><h2>Neuer Run</h2></div><h3>Schwierigkeit</h3><div class="segments"></div><p class="note seg-note">${esc(df.rule)}</p><h3>Würfelstil</h3><div class="style-list"></div>`;
      for (const x of DIFFICULTIES) {
        const open = isDifficultyUnlocked(x.id, progress);
        const b = this._button(x.id === diff ? 'sel' : '', `${open ? '' : '🔒 '}${x.name}`, () => {
          if (open) { diff = x.id; draw(); } else panel.querySelector('.seg-note').textContent = `${x.name}: Gewinne zuerst einen Run auf „${DIFFICULTY_BY_ID[x.unlock].name}“.`;
        }, panel.querySelector('.segments'));
        b.classList.toggle('locked', !open);
      }
      for (const st of STYLES) {
        const open = isStyleUnlocked(st.id, progress);
        this._button(st.id === style ? 'sel' : '', `${swatch(st.id)}<span><b>${esc(st.name)}</b><small>${open ? esc(st.rule) : `🔒 ${esc(st.unlock.text)}`}</small></span>`,
          () => { style = st.id; draw(); }, panel.querySelector('.style-list')).disabled = !open;
      }
      if (replaces) panel.insertAdjacentHTML('beforeend', '<p class="note warn">Dein laufender Run wird dadurch ersetzt.</p>');
      this._button('primary', 'Run starten', () => {
        storage.set('vd-style', style);
        storage.set('vd-difficulty', diff);
        actions.newRun(style, diff);
      });
      this._button('ghost wide', 'Zurück', () => this.home());
      panel.scrollTop = top;
    };
    panel.scrollTop = 0;
    draw();
  }

  records(tab, highlight = null) {
    const { storage, panel } = this;
    const all = storage.records();
    panel.innerHTML = '<h2>Bestenliste</h2><div class="segments two"></div>';
    const seg = panel.querySelector('.segments');
    this._button(tab === 'runs' ? 'sel' : '', 'Runs', () => this.records('runs', highlight), seg);
    this._button(tab === 'daily' ? 'sel' : '', 'Tages-Runs', () => this.records('daily', highlight), seg);
    const list = all[tab].slice(0, tab === 'runs' ? 10 : 14);
    if (!list.length) panel.insertAdjacentHTML('beforeend', `<p class="empty">${tab === 'runs' ? 'Noch kein Run beendet. Dein erster landet automatisch hier.' : 'Noch kein Tages-Run beendet. Jeden Tag gibt es neue Startbedingungen, dein bester Versuch zählt.'}</p>`);
    const ol = document.createElement('ol');
    ol.className = 'records';
    ol.innerHTML = list.map((e, i) => `<li class="${e.id === highlight ? 'cur' : ''}"><span class="rank">${tab === 'runs' ? i + 1 : dayName(e.day, { day: 'numeric', month: 'numeric' })}</span>${swatch(e.style)}
      <span class="what"><b>${e.won ? '★ ' : ''}Tisch ${e.table}</b><small>${tab === 'runs' ? `${DIFFICULTY_BY_ID[e.diff]?.name ?? ''} · ${new Date(e.at).toLocaleDateString('de-DE')}` : ROUND_NAMES[e.roundIndex]}</small></span>
      <span class="pts"><b>${this.num(e.total)}</b><small>bester Wurf ${this.num(e.best)}</small></span></li>`).join('');
    panel.appendChild(ol);
    this._button('ghost wide', 'Zurück', () => this.home());
  }
}

/** Würfelseite aus Punkten für das Logo. */
function pips(n) {
  const at = { 3: [[1, 1], [2, 2], [3, 3]], 5: [[1, 1], [3, 1], [2, 2], [1, 3], [3, 3]] }[n];
  return at.map(([x, y]) => `<i style="grid-area:${y}/${x}"></i>`).join('');
}

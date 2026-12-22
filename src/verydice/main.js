// VeryDice – Spielsteuerung: verbindet Run-Logik, Würfel-Engine und Oberfläche.
import { initPhysics, PhysicsWorld } from '../physics/PhysicsWorld.js';
import { Stage } from '../render/Stage.js';
import { THEMES, labelTexture } from '../render/themes.js';
import { loadFonts } from '../render/fonts.js';
import { DiceRoller } from '../game/DiceRoller.js';
import { DiceAudio } from '../audio/DiceAudio.js';
import { DIE_TYPES, numericValue } from '../core/dice-types.js';
import { Run } from './run.js';
import { COMBOS, COMBO_EXAMPLE, RUNE_BASE, RUNE_MULT } from './combos.js';
import { TableView } from './tableView.js';
import { spawnItem, dieSummary } from './dieLook.js';
import { BagPreview } from './bagPreview.js';
import { Effects } from './effects.js';
import { GameSounds } from './sounds.js';
import { ScoreShow } from './scoreShow.js';
import { Coach } from './coach.js';
import { Menu } from './menu.js';
import { Storage, isStyleUnlocked, today } from './storage.js';
import { charmArt, cloverIcon, bossArt, offerArt, zoneArt, RARITY } from './art.js';
import { CHARMS, ZONES, MODS, STICKER_STYLE, DIE_LABEL, MAX_CHARMS, HAND_UPGRADE_PRICE, REMOVE_DIE_PRICE, STYLES, DIFFICULTIES } from './content.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TILT = 150; // cm/s² seitliche Schwerkraft beim Boss „Die Schräge“

async function start() {
  const params = new URLSearchParams(location.search);
  const testMode = params.has('test');
  const seed = params.has('seed') ? Number(params.get('seed')) : undefined;

  await initPhysics();
  const stage = new Stage($('scene'));
  const physics = new PhysicsWorld();
  const audio = new DiceAudio();
  const sounds = new GameSounds(audio);
  const storage = new Storage();
  const progress = storage.loadProgress();
  const themeFor = (styleId) => THEMES.find((t) => t.id === styleId) ?? THEMES[0];
  let theme = THEMES[0];
  const roller = new DiceRoller({ physics, stage, audio, theme, seed });
  const preview = new BagPreview();
  const table = new TableView(stage);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fx = new Effects(stage, { calm });
  const show = new ScoreShow({ board: $('scoreBoard'), layer: $('floats'), scene: $('scene'), stage, fx, sounds, num, fmt, calm });
  const setFast = (on) => { storage.set('vd-fast', on ? '1' : '0'); show.pace = on ? 2.2 : 1; };
  setFast(storage.get('vd-fast') === '1');
  const coach = new Coach($('coach'), { onDone: () => storage.set('vd-tutorial', '1') });

  let run = new Run(seed, theme.id); // Platzhalter hinter dem Startbildschirm
  let atHome = true;
  let quietUntil = 0;   // kurze Tipp-Sperre nach der Wertung
  let runOver = false;  // eingetragen und gelöscht, nicht noch einmal speichern
  let lastRank = null;
  let state = 'ready';     // ready | rolling | settled | scoring | menu
  let onTable = [];        // { die, hd, held, result }

  // ── Tisch an den Bildschirm anpassen ────────────────────────────
  const layout = () => {
    const top = $('top').getBoundingClientRect().bottom - 10;
    const bottom = window.innerHeight - $('dock').getBoundingClientRect().top - 10;
    $('app').style.setProperty('--dock-h', `${Math.round(bottom)}px`);
    stage.hud = { top: Math.max(0, top), bottom: Math.max(0, bottom) };
    stage.resize();
    const t = stage.suggestTray();
    if (!physics.tray || Math.abs(t.width - physics.tray.width) > 1.5 || Math.abs(t.depth - physics.tray.depth) > 1.5) {
      physics.setTray(t.width, t.depth);
      stage.setTray(t.width, t.depth);
      drawZones();
    }
    requestRender();
  };
  let resizeTimer;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(layout, 120); });
  const drawZones = () => physics.tray && table.setZones(run.zones, physics.tray, { dimmed: run.boss?.name === 'Die Leere' && run.phase === 'play' });

  // ── Statusanzeige ───────────────────────────────────────────────
  const setScore = (n) => {
    $('score').textContent = num(n);
    $('progress').style.width = `${Math.min(100, (n / run.target) * 100)}%`;
    $('progress').classList.toggle('full', n >= run.target);
  };
  function refreshHud() {
    const r = run.round;
    $('roundLabel').textContent = `Tisch ${run.table} · ${run.roundName}`;
    $('roundLabel').classList.toggle('boss', !!run.boss);
    $('target').textContent = num(run.target);
    setScore(run.phase === 'intro' ? 0 : r?.score ?? 0);
    $('hands').textContent = r?.handsLeft ?? '–';
    $('rerolls').textContent = r?.rerollsLeft ?? '–';
    $('coins').textContent = run.coins;
    const boss = run.boss;
    $('bossBanner').hidden = !boss || run.phase !== 'play';
    applyMood();
    if (boss) $('bossBanner').innerHTML = `${bossArt(run.bossId)}<span><b>${esc(boss.name)}:</b> ${esc(boss.text)}</span>`;
    $('charms').innerHTML = '';
    for (const id of run.charms) {
      const b = document.createElement('button');
      b.className = 'charm';
      b.dataset.id = id;
      b.dataset.rarity = CHARMS[id].rarity;
      b.setAttribute('aria-label', CHARMS[id].name);
      b.innerHTML = charmArt(id);
      b.addEventListener('click', () => info(CHARMS[id].name, CHARMS[id].text));
      $('charms').appendChild(b);
    }
    refreshControls();
    // Kopfzeile kann ihre Höhe ändern (Boss-Hinweis, Glücksbringer) → Tisch neu einpassen
    requestAnimationFrame(layout);
  }

  /** Filz, Licht und Akzentfarbe des Bosses, solange seine Runde ansteht oder läuft. */
  function applyMood() {
    const mood = run.boss && !atHome && (run.phase === 'intro' || run.phase === 'play') ? run.boss.mood : null;
    stage.setMood(mood);
    $('app').classList.toggle('boss-mood', !!mood);
    if (mood) $('app').style.setProperty('--mood', mood.accent);
    requestRender();
  }

  function refreshControls() {
    const main = $('mainBtn'), rr = $('rerollBtn');
    const canRe = state === 'settled' && run.canReroll() && onTable.some((e) => !e.held);
    rr.disabled = !canRe;
    rr.textContent = run.boss?.name === 'Der Zoll' ? 'Nachwerfen · 1 Münze' : 'Nachwerfen';
    main.disabled = state === 'rolling' || state === 'scoring' || state === 'menu';
    main.textContent = state === 'ready' ? 'Werfen' : state === 'rolling' ? 'Rollt …' : 'Werten';
    $('hint').textContent = state === 'ready' ? 'Wische über den Tisch oder tippe auf „Werfen“'
      : state === 'settled' ? 'Tippe Würfel zum Behalten · Wische zum Nachwerfen'
        : state === 'scoring' ? 'Tippen beschleunigt die Wertung' : '\u00a0';
    $('menuBtn').disabled = state === 'rolling' || state === 'scoring';
    renderHand();
    updateCoach();
  }

  function renderHand() {
    const el = $('hand');
    el.innerHTML = '';
    const entries = onTable.length ? onTable : (run.round?.hand ?? []).map((hd) => ({ hd }));
    entries.forEach((e) => {
      const b = document.createElement('button');
      b.className = 'die-chip';
      const res = e.result;
      if (res) b.dataset.value = res.value;
      if (!res) b.classList.add('empty');
      if (e.held) b.classList.add('held');
      if (res?.cocked) b.classList.add('cocked');
      if (res && res.zone != null && run.zones[res.zone]) { b.classList.add('zone'); b.style.setProperty('--zone', ZONES[run.zones[res.zone]].color); }
      const mark = res?.sticker === 'clover' ? cloverIcon() : res?.sticker && res.sticker !== 'number' ? `<i class="stk" style="background:${STICKER_STYLE[res.sticker].bg}">${STICKER_STYLE[res.sticker].label}</i>` : '';
      if (e.hd.material) b.dataset.material = e.hd.material;
      b.innerHTML = `<b>${res ? res.value : '?'}${mark}</b><small>${DIE_LABEL[e.hd.type]}${e.hd.load ? ' ⚖' : ''}</small>`;
      b.addEventListener('click', () => toggleHold(e));
      el.appendChild(b);
    });
    updatePreview();
  }

  function updatePreview() {
    if (state === 'scoring') { $('comboCalc').textContent = ''; return; } // das Ergebnis nicht vorwegnehmen
    if (state !== 'settled' || !onTable.length) {
      $('comboName').textContent = state === 'rolling' ? 'Die Würfel rollen …' : 'Wirf deine Würfel';
      $('comboCalc').textContent = '';
      return;
    }
    const p = run.preview(results());
    $('comboName').textContent = p.combo.name + (p.level ? ` ${p.level + 1}` : '');
    $('comboCalc').innerHTML = `${Math.round(p.base)} × ${fmt(p.mult)} = <b>${num(p.total)}</b>`;
  }

  function updateCoach() {
    if (!coach.active) return;
    if (!$('overlay').hidden || !run.round) { coach.hide(); return; }
    const settled = state === 'settled' && onTable.length;
    const p = settled ? run.preview(results()) : null;
    coach.update({
      state, table: run.table, roundIndex: run.roundIndex, hands: run.stats.hands, handsLeft: run.round.handsLeft,
      values: settled ? onTable.map((e) => e.result.value) : [], held: onTable.filter((e) => e.held).length,
      usedReroll: run.round.usedReroll, canReroll: run.canReroll(), combo: p?.combo.name, comboMult: p?.combo.mult ?? 0,
      score: num(run.round.score), target: num(run.target),
    });
  }

  // ── Speichern: nach jeder Entscheidung, damit ein geschlossener Browser nichts kostet ──
  // Während die Würfel rollen, gilt der Stand davor.
  function save() {
    if (atHome || runOver) return;
    const dice = state === 'settled' ? onTable.map((e) => ({
      uid: e.hd.uid, held: e.held, hopped: !!e.hopped, result: e.result,
      position: { x: e.die.curP.x, y: e.die.curP.y, z: e.die.curP.z },
      rotation: { x: e.die.curQ.x, y: e.die.curQ.y, z: e.die.curQ.z, w: e.die.curQ.w }, reading: e.die.result,
    })) : null;
    storage.saveRun(run, dice, physics.tray && { width: physics.tray.width, depth: physics.tray.depth });
  }

  // ── Wertung im Detail (Tipp auf die Kombinationszeile) ─────────────
  let lastScore = null; // zuletzt gewerteter Wurf, falls gerade nichts auf dem Tisch liegt
  function openScoreSheet() {
    if (state === 'scoring') return;
    const p = state === 'settled' && onTable.length ? run.preview(results()) : lastScore;
    let html = '';
    if (p) {
      html += `<h3>${state === 'settled' ? 'Dieser Wurf' : 'Letzter Wurf'}</h3>
        <p class="formula">Punkte = (Grundwert + Augen + Boni) × (Mult + Boni). Die Reihenfolge zählt: Ein ×-Bonus vervielfacht den Mult, der bis dahin erreicht ist.</p>
        <table><tr><th>Quelle</th><th>Wirkung</th><th>Grundwert</th><th>Mult</th></tr>`;
      for (const st of p.steps) {
        const val = st.kind === 'combo' ? 'Start' : esc(st.text);
        const keepB = st.base ?? '', keepM = st.mult ?? '';
        html += `<tr><td>${esc(st.src)}</td><td class="k-${st.kind}">${val}</td><td>${keepB === '' ? '' : Math.round(keepB)}</td><td>${keepM === '' ? '' : fmt(keepM)}</td></tr>`;
      }
      html += `<tr class="sum-row"><td>Ergebnis</td><td colspan="2">${Math.round(p.base)} × ${fmt(p.mult)}</td><td>${num(p.total)}</td></tr></table>`;
    }
    const cur = p?.combo?.id;
    html += `<h3>Kombinationen</h3>
      <p class="formula">Es zählt immer die beste Kombination. Schiefe Würfel und Stern-Aufkleber sind Joker. Jede Rune hebt eine Kombination um +${RUNE_BASE} Grundwert und +${RUNE_MULT} Mult.</p>
      <table><tr><th>Kombination</th><th>Grundwert</th><th>Mult</th></tr>`;
    for (const c of COMBOS) {
      const lv = run.runes?.[c.id] ?? 0;
      html += `<tr class="${c.id === cur ? 'cur' : ''}"><td>${esc(c.name)}${lv ? ` <b class="k-mult">Stufe ${lv + 1}</b>` : ''}<small>${esc(COMBO_EXAMPLE[c.id])}</small></td><td>${c.base + lv * RUNE_BASE}</td><td>${c.mult + lv * RUNE_MULT}</td></tr>`;
    }
    html += '</table>';
    $('scoreBody').innerHTML = html;
    $('scoreSheet').hidden = false;
  }
  $('combo').addEventListener('click', openScoreSheet);
  $('scoreClose').addEventListener('click', () => { $('scoreSheet').hidden = true; });
  $('scoreSheet').addEventListener('click', (e) => { if (e.target === $('scoreSheet')) $('scoreSheet').hidden = true; });

  const results = () => onTable.map((e) => ({
    uid: e.hd.uid, type: e.hd.type, sides: e.hd.sides, material: e.hd.material, engraved: e.hd.engraved,
    modded: !!(e.hd.material || e.hd.load || e.hd.engraved || Object.keys(e.hd.stickers).length),
    loadHit: !!e.hd.load && e.result?.index === e.hd.load.face,
    ...e.result,
  }));

  // ── Würfeln ─────────────────────────────────────────────────────
  function newHand() {
    roller.clear();
    onTable = [];
    table.setHeld([]);
    state = 'ready';
    refreshHud();
    save();
    requestRender();
  }

  function throwHand(gesture) {
    if (state !== 'ready') return;
    audio.unlock();
    const dice = roller.throwList(run.round.hand.map(spawnItem), { gesture });
    onTable = dice.map((die, i) => ({ die, hd: run.round.hand[i], held: false, result: null }));
    state = 'rolling';
    stage.showOverview(0.35);
    stage.setHiRes(false);
    refreshControls();
    requestRender();
  }

  function reroll(gesture) {
    if (state !== 'settled') return;
    const loose = onTable.filter((e) => !e.held);
    if (!loose.length || !run.canReroll()) { shake($('rerollBtn')); return; }
    audio.unlock();
    run.useReroll();
    const fresh = roller.rethrow(loose.map((e) => e.die), { gesture });
    loose.forEach((e, i) => { e.die = fresh[i]; e.result = null; e.hopped = false; });
    state = 'rolling';
    stage.setHiRes(false);
    refreshHud();
    requestRender();
  }

  function toggleHold(e) {
    if (state !== 'settled' || !e.die) return;
    e.held = !e.held;
    navigator.vibrate?.(8);
    table.setHeld(onTable.filter((x) => x.held).map((x) => x.die));
    refreshControls();
    save();
    requestRender();
  }

  roller.addEventListener('result', () => {
    if (state !== 'rolling') return;
    // Feder-Aufkleber oben: der Würfel hüpft einmal von selbst
    let hopped = false;
    for (const e of onTable) {
      if (e.held || e.hopped || !e.die.result) continue;
      if (e.hd.stickers[e.die.result.index] === 'spring') { e.hopped = true; roller.hop(e.die); hopped = true; }
    }
    if (hopped) { requestRender(); return; }
    const tray = physics.tray;
    for (const e of onTable) {
      const r = e.die.result;
      const zone = table.zoneAt(e.die.curP.x, e.die.curP.z, run.zones, tray);
      const value = numericValue(e.die.type, e.hd.faces[r.index]);
      e.result = { value, index: r.index, sticker: e.hd.stickers[r.index] ?? null, cocked: r.cocked, zone, touching: false };
    }
    // berühren sich zwei Würfel? (für den Glücksbringer „Magnet“)
    for (let i = 0; i < onTable.length; i++) {
      for (let j = i + 1; j < onTable.length; j++) {
        const a = onTable[i].die, b = onTable[j].die;
        if (a.curP.distanceTo(b.curP) < (a.type.size + b.type.size) * 0.82) onTable[i].result.touching = onTable[j].result.touching = true;
      }
    }
    // Ankerfeld: Würfel darauf bleiben automatisch liegen
    if (run.boss?.name !== 'Die Leere') {
      for (const e of onTable) if (e.result.zone != null && run.zones[e.result.zone] === 'anchor') e.held = true;
    }
    table.setHeld(onTable.filter((x) => x.held).map((x) => x.die));
    state = 'settled';
    refreshControls();
    save();
    requestRender();
  });

  async function scoreNow() {
    if (state !== 'settled') return;
    state = 'scoring';
    stage.setHiRes(false);
    refreshControls();
    const before = run.round.score, target = run.target, zones = [...run.zones];
    const res = run.scoreHand(results());
    lastScore = res;
    if (run.phase === 'lost') finishRun();
    else save(); // die Punkte sind sicher, auch wenn die App während der Wertung zugeht
    await show.play(res, {
      dice: onTable.map((e) => e.die), uids: onTable.map((e) => e.hd.uid), zones, before, target, setScore,
      charmEl: (id) => $('charms').querySelector(`[data-id="${id}"]`),
    });
    if (res.broken?.length) res.steps.push({ src: 'Glas', text: `${res.broken.length} Würfel zerbrochen`, kind: 'xmult' });
    refreshHud();
    bump($('score'));
    quietUntil = performance.now() + 400;
    if (run.phase === 'play') newHand();
    else { if (run.phase === 'lost') sounds.lose(); showOverlay(); }
  }

  /** Run zu Ende: in die Bestenliste, Spielstand löschen. */
  function finishRun() {
    runOver = true;
    lastRank = storage.record(run);
    storage.clearRun(!!run.daily);
  }

  // ── Overlays: Rundenstart, Sieg, Laden, Ende ─────────────────────
  function showOverlay() {
    preview.clear();
    state = 'menu';
    atHome = false;
    const p = $('panel');
    $('overlay').hidden = false;
    $('overlay').classList.remove('home');
    p.scrollTop = 0;
    refreshControls();
    applyMood();
    save();
    const btn = (label, fn) => { const b = document.createElement('button'); b.className = 'primary'; b.textContent = label; b.addEventListener('click', fn); return b; };

    if (run.phase === 'intro') {
      const boss = run.boss;
      if (boss) sounds.boss();
      p.innerHTML = `<h2>Tisch ${run.table} · ${esc(run.roundName)}</h2>
        ${runTags()}
        ${boss ? `<div class="boss-box">${bossArt(run.bossId)}<span><b>${esc(boss.name)}</b>${esc(boss.text)}</span></div>` : ''}
        <p>Erreiche mit ${run.roundHands} Würfen mindestens</p>
        <div class="big">${num(run.target)}</div>
        <p>Punkte. Du hast ${run.roundRerolls} Nachwürfe für die ganze Runde.</p>
        ${run.style.id !== 'ivory' ? `<div class="style-box"><b>Stil: ${esc(run.style.name)}</b>${esc(run.style.rule)}</div>` : ''}
        <h3>Dein Beutel</h3><div class="bag-tiles" id="introBag"></div>`;
      preview.show(p.querySelector('#introBag'), run.bag.map((d) => ({ die: d, caption: modCaption(d) })), theme);
      p.appendChild(btn('Los geht’s', () => {
        $('overlay').hidden = true;
        run.startRound();
        recordProgress({ bestTable: run.table });
        physics.setTilt(run.boss?.tilt ? TILT : 0, 0);
        drawZones();
        newHand();
      }));
    } else if (run.phase === 'won') {
      const w = run.lastReward;
      p.innerHTML = `<h2>Geschafft!</h2><p>${num(run.round.score)} von ${num(run.target)} Punkten.</p>
        <div class="lines">
          <span>${esc(run.roundName)}</span><span>+${w.reward}</span>
          <span>Übrige Würfe</span><span>+${w.unused}</span>
          <span>Zinsen (1 je 5 Münzen)</span><span>+${w.interest}</span>
          <span class="sum">Münzen gesamt</span><span class="sum">${run.coins}</span>
        </div>`;
      p.appendChild(btn('Zum Laden', () => { shopTip = coach.active; coach.finish(); run.openShop(); showOverlay(); }));
    } else if (run.phase === 'shop') {
      renderShop(p, btn);
    } else if (run.phase === 'lost' || run.phase === 'victory') {
      const won = run.phase === 'victory';
      if (won && !run.counted) {
        run.counted = true;
        lastRank = storage.record(run);
        recordProgress({ win: true });
        save(); // sonst zählt der Sieg nach einem Neustart noch einmal
      }
      const where = `Tisch ${run.table}, ${esc(run.roundName)} (${num(run.round.score)} von ${num(run.target)})`;
      const rank = !lastRank ? '' : run.daily ? (lastRank.isBest ? 'Dein bester Versuch heute!' : 'Heute warst du schon einmal besser.')
        : lastRank.isBest ? 'Neuer Rekord, Platz 1 deiner Bestenliste!' : lastRank.rank ? `Platz ${lastRank.rank} deiner Bestenliste` : '';
      p.innerHTML = `<h2>${won ? 'Gewonnen!' : run.endless ? 'Endstation' : 'Der Run ist vorbei'}</h2>
        ${runTags()}
        <p>${won ? 'Du hast alle 8 Tische bezwungen. Im Endlosmodus wird es ab Tisch 9 immer schwerer.' : `Erreicht: ${where}.`}</p>
        ${rank ? `<p class="rank-note">${rank}</p>` : ''}
        <div class="lines"><span>Punkte gesamt</span><span>${num(run.stats.total)}</span><span>Bester Wurf</span><span>${num(run.stats.best)}</span><span>Geschaffte Runden</span><span>${run.stats.rounds}</span><span>Würfe gesamt</span><span>${run.stats.hands}</span></div>`;
      if (won) {
        for (let i = 0; i < 5; i++) fx.burst({ x: (Math.random() - 0.5) * 12, y: 1, z: (Math.random() - 0.5) * 12 }, ['#ffd27a', '#ff8a5c', '#9fd8ff'][i % 3], 40, 40);
        p.appendChild(btn('Endlos weiterspielen', () => { run.startEndless(); showOverlay(); }));
      } else p.appendChild(btn('Neuer Run', () => { goHome(); menu.setup(false); }));
      const back = btn('Zum Startbildschirm', () => { if (won) { finishRun(); } goHome(); });
      back.className = 'ghost wide';
      p.appendChild(back);
    }
  }

  /** Kleine Marken: Tages-Run, Stufe, Endlos. */
  function runTags() {
    const tags = [run.daily && 'Tages-Run', run.difficulty.id !== 'normal' && run.difficulty.name, run.endless && 'Endlos'].filter(Boolean);
    return tags.length ? `<p class="tags">${tags.map((t) => `<span>${t}</span>`).join('')}</p>` : '';
  }

  let shopTip = false; // Erklärung im ersten Laden der Einführung
  let armed = null; // Verkaufen/Entfernen braucht zwei Tipps
  function renderShop(p, btn) {
    preview.clear();
    save();
    const next = run.upcoming;
    p.innerHTML = `<div class="shop-head"><h2>Laden</h2><span class="coins">${run.coins} Münzen</span></div>
      <p class="note">Als Nächstes: Tisch ${next.table} · ${next.roundName}, Ziel ${num(next.target)}</p>
      ${shopTip ? '<div class="style-box"><b>Dein erster Laden</b>Glücksbringer wirken bei jedem Wurf und sind der beste Anfang. Mods verändern einzelne Würfel, Runen stärken eine Kombination, Felder liegen auf dem Tisch. Übrige Münzen bringen Zinsen: 1 je 5 Münzen.</div>' : ''}
      <div class="offers" id="offers"></div>
      <div class="shop-actions">
        <button class="ghost" id="shopReroll">Neu mischen · ${run.shop.rerollCost}</button>
        <button class="ghost" id="handUp">Handgröße ${run.handSize}→${run.handSize + 1} · ${HAND_UPGRADE_PRICE}</button>
      </div>
      <h3>Glücksbringer (${run.charms.length}/${MAX_CHARMS}) · zweimal tippen zum Verkaufen</h3><div class="owned" id="ownedCharms"></div>
      <h3>Felder · zweimal tippen zum Verkaufen</h3><div class="owned" id="ownedZones"></div>
      <h3>Beutel (${run.bag.length}) · zweimal tippen zum Entfernen, ${REMOVE_DIE_PRICE} Münzen</h3><div class="owned" id="ownedBag"></div>`;
    const offers = p.querySelector('#offers');
    for (const o of run.shop.offers) {
      const d = run.describe(o);
      const b = document.createElement('button');
      b.className = 'offer' + (o.sold ? ' sold' : '');
      b.dataset.kind = o.kind;
      b.disabled = !run.canBuy(o);
      const rarity = o.kind === 'charm' ? CHARMS[o.id].rarity : 0;
      if (rarity) b.dataset.rarity = rarity;
      b.innerHTML = `<span class="offer-top">${offerArt(o)}<span class="tag">${esc(d.tag)}${rarity ? `<em>${RARITY[rarity]}</em>` : ''}</span></span><span class="title">${esc(d.title)}</span><span class="text">${esc(d.text)}</span><span class="price">${o.sold ? 'gekauft' : o.price + ' Münzen'}</span>`;
      b.addEventListener('click', () => {
        if (o.kind === 'mod') { renderModPicker(p, btn, o, {}); return; }
        if (run.buy(o)) { sounds.coin(); drawZones(); refreshHud(); renderShop(p, btn); }
      });
      offers.appendChild(b);
    }
    const sr = p.querySelector('#shopReroll');
    sr.disabled = run.coins < run.shop.rerollCost;
    sr.addEventListener('click', () => { if (run.rerollShop()) { refreshHud(); renderShop(p, btn); } });
    const hu = p.querySelector('#handUp');
    hu.disabled = !run.canUpgradeHand();
    if (run.handSize >= 7) hu.textContent = 'Handgröße maximal';
    hu.addEventListener('click', () => { if (run.upgradeHand()) { refreshHud(); renderShop(p, btn); } });

    const owned = (el, items) => {
      if (!items.length) { el.innerHTML = '<p class="note">–</p>'; return; }
      for (const it of items) {
        const b = document.createElement('button');
        b.innerHTML = `${it.art}${esc(it.label)}<small>${esc(it.hint)}</small>`;
        if (armed === it.key) b.classList.add('armed');
        b.disabled = it.disabled;
        b.addEventListener('click', () => {
          if (armed !== it.key) { armed = it.key; info(it.label, it.info); renderShop(p, btn); return; }
          armed = null;
          it.act();
          drawZones(); refreshHud(); renderShop(p, btn);
        });
        el.appendChild(b);
      }
    };
    owned(p.querySelector('#ownedCharms'), run.charms.map((id) => ({
      key: 'c' + id, art: charmArt(id), label: CHARMS[id].name, hint: `+${Math.floor(CHARMS[id].price / 2)}`, info: CHARMS[id].text + ' · Nochmal tippen zum Verkaufen.', act: () => run.sellCharm(id),
    })));
    owned(p.querySelector('#ownedZones'), run.zones.map((z, slot) => z && ({
      key: 'z' + slot, art: zoneArt(z), label: ZONES[z].name, hint: `+${Math.floor(ZONES[z].price / 2)}`, info: ZONES[z].text + ' · Nochmal tippen zum Verkaufen.', act: () => run.sellZone(slot),
    })).filter(Boolean));
    const bagEl = p.querySelector('#ownedBag');
    bagEl.className = 'bag-tiles';
    preview.show(bagEl, run.bag.map((d) => ({
      die: d, caption: modCaption(d), armed: armed === 'b' + d.uid,
      onClick: () => {
        if (!run.canRemoveDie()) { info(dieSummary(d, DIE_LABEL[d.type]), run.bag.length <= run.handSize ? 'Der Beutel braucht mindestens so viele Würfel, wie du in der Hand hast.' : 'Entfernen kostet 3 Münzen.'); return; }
        if (armed !== 'b' + d.uid) { armed = 'b' + d.uid; info(dieSummary(d, DIE_LABEL[d.type]), 'Nochmal tippen, um den Würfel für 3 Münzen aus dem Beutel zu entfernen.'); renderShop(p, btn); return; }
        armed = null; run.removeDie(d.uid); refreshHud(); renderShop(p, btn);
      },
    })), theme);
    p.appendChild(btn('Weiter', () => { armed = null; shopTip = false; run.nextRound(); refreshHud(); showOverlay(); }));
  }

  /** Mod kaufen: Würfel wählen, dann Seite, dann (bei Zahl-Aufklebern) die neue Zahl. */
  function renderModPicker(p, btn, offer, pickState) {
    preview.clear();
    const m = MODS[offer.id];
    const die = run.bag.find((d) => d.uid === pickState.uid);
    const back = () => renderShop(p, btn);
    const finish = (target) => { if (run.buy(offer, target)) { sounds.coin(); refreshHud(); } renderShop(p, btn); };
    const choices = document.createElement('div');
    choices.className = 'owned picker';
    let title, hint, tiles = null;
    if (!die) {
      title = 'Welcher Würfel?';
      hint = offer.id === 'number' ? `Überklebt eine Seite mit einer ${offer.value}` : m.text;
      choices.className = 'bag-tiles';
      tiles = run.bag.map((d) => {
        const ok = m.target === 'die' ? run.canMod(offer.id, d) : d.faces.some((_, f) => run.canMod(offer.id, d, f));
        return { die: d, caption: modCaption(d), disabled: !ok, onClick: () => (m.target === 'die' ? finish({ uid: d.uid }) : renderModPicker(p, btn, offer, { uid: d.uid })) };
      });
    } else {
      tiles = [{ die, big: true }];
      title = offer.id === 'load' ? 'Welche Zahl soll öfter oben liegen?' : offer.id === 'number' ? `Welche Seite wird zur ${offer.value}?` : 'Auf welche Seite?';
      hint = dieSummary(die, DIE_LABEL[die.type]);
      die.faces.map((v, f) => ({ v, f })).sort((a, b) => a.v - b.v).forEach(({ v, f }) => {
        const st = die.stickers[f];
        const label = `${numericValue(DIE_TYPES[die.type], v)}${st && st !== 'number' ? ' ' + STICKER_STYLE[st].label : ''}${die.load?.face === f ? ' ⚖' : ''}`;
        addChoice(choices, label, !run.canMod(offer.id, die, f), () => finish({ uid: die.uid, face: f }));
      });
    }
    const name = offer.id === 'number' ? `Aufkleber: ${offer.value}` : m.name;
    p.innerHTML = `<div class="shop-head"><h2>${esc(name)}</h2><span class="coins">${offer.price} Münzen</span></div><h3>${esc(title)}</h3><p class="note">${esc(hint)}</p>`;
    if (die) {
      const big = document.createElement('div');
      big.className = 'bag-tiles center';
      p.appendChild(big);
      preview.show(big, tiles, theme);
      p.appendChild(choices);
    } else {
      p.appendChild(choices);
      preview.show(choices, tiles, theme);
    }
    const cancel = document.createElement('button');
    cancel.className = 'ghost wide';
    cancel.textContent = 'Abbrechen';
    cancel.addEventListener('click', back);
    p.appendChild(cancel);
  }
  function addChoice(el, label, disabled, fn) {
    const b = document.createElement('button');
    b.textContent = label;
    b.disabled = disabled;
    b.addEventListener('click', fn);
    el.appendChild(b);
  }

  // Fortschritt merken und neu freigeschaltete Stile und Stufen melden
  function recordProgress({ bestTable, win }) {
    const open = () => STYLES.filter((st) => isStyleUnlocked(st.id, progress)).map((st) => st.id);
    const before = open();
    if (bestTable) progress.bestTable = Math.max(progress.bestTable, bestTable);
    if (win) {
      progress.wins++;
      const level = DIFFICULTIES.findIndex((d) => d.id === run.difficulty.id);
      const harder = level > progress.winLevel && DIFFICULTIES.find((d) => d.unlock === run.difficulty.id);
      progress.winLevel = Math.max(progress.winLevel, level);
      if (harder) info('Neue Schwierigkeitsstufe!', `${harder.name}: ${harder.rule}.`);
    }
    storage.saveProgress(progress);
    const fresh = STYLES.find((st) => !before.includes(st.id) && isStyleUnlocked(st.id, progress));
    if (fresh) info('Neuer Würfelstil!', `${fresh.name} ist freigeschaltet: ${fresh.rule}. Du kannst ihn beim nächsten neuen Run wählen.`);
  }

  // ── Runs starten und fortsetzen ─────────────────────────────────
  const menu = new Menu($('panel'), {
    storage, progress, num,
    actions: {
      resume: resumeRun,
      newRun: (style, difficulty) => beginRun(new Run(seed, style, { difficulty })),
      daily: () => beginRun(Run.daily(today())),
      tutorial: () => { beginRun(new Run(seed, 'ivory')); coach.start(); },
      setFast, isFast: () => show.pace > 1,
    },
  });

  function goHome() {
    save();
    preview.clear();
    coach.hide();
    state = 'menu';
    atHome = true;
    armed = null;
    $('overlay').hidden = false;
    $('overlay').classList.add('home');
    $('panel').scrollTop = 0;
    refreshControls();
    applyMood();
    menu.home();
  }

  /** Gemeinsamer Anfang für neue und geladene Runs: Aussehen und Tisch passend machen. */
  function useRun(next) {
    run = next;
    atHome = false;
    runOver = false;
    lastScore = null; lastRank = null; armed = null; shopTip = false;
    coach.active = false;
    theme = themeFor(run.style.id);
    roller.setTheme(theme);
    fx.clear();
    roller.clear(); onTable = []; table.setHeld([]);
    physics.setTilt(run.phase === 'play' && run.boss?.tilt ? TILT : 0, 0);
    drawZones();
  }

  function beginRun(next) {
    audio.unlock();
    // Ein ersetzter Run zählt trotzdem für die Bestenliste
    const old = storage.loadRun(!!next.daily)?.run;
    if (old?.stats.rounds) storage.record(old);
    const firstEver = !storage.get('vd-tutorial') && progress.bestTable === 1 && progress.wins === 0 && !next.daily;
    useRun(next);
    if (firstEver) coach.start();
    refreshHud();
    showOverlay();
  }

  function resumeRun(daily) {
    audio.unlock();
    const saved = storage.loadRun(daily);
    if (!saved) { menu.home(); return; }
    useRun(saved.run);
    if (run.table === 1 && run.roundIndex === 0 && !run.daily && !storage.get('vd-tutorial') && progress.wins === 0) coach.start();
    if (run.phase !== 'play') { refreshHud(); showOverlay(); return; }
    $('overlay').hidden = true;
    if (!saved.dice) { newHand(); return; }
    // Würfel genau so hinlegen, wie sie lagen (bei anderer Tischgröße anteilig verschoben)
    const kx = physics.tray.width / (saved.tray?.width ?? physics.tray.width), kz = physics.tray.depth / (saved.tray?.depth ?? physics.tray.depth);
    const entries = saved.dice.map((d) => ({ ...d, hd: run.bag.find((b) => b.uid === d.uid) })).filter((d) => d.hd);
    const dice = roller.restore(entries.map((d) => ({
      ...spawnItem(d.hd), rotation: d.rotation, result: d.reading, position: { x: d.position.x * kx, y: d.position.y, z: d.position.z * kz },
    })));
    onTable = entries.map((d, i) => ({ die: dice[i], hd: d.hd, held: d.held, hopped: d.hopped, result: d.result }));
    table.setHeld(onTable.filter((e) => e.held).map((e) => e.die));
    state = 'settled';
    refreshHud();
    requestRender();
  }

  $('menuBtn').addEventListener('click', () => { if (!atHome) goHome(); });

  let infoTimer;
  function info(title, text) {
    const el = $('infoPop');
    el.innerHTML = `<b>${esc(title)}</b>${esc(text)}`;
    el.hidden = false;
    clearTimeout(infoTimer);
    infoTimer = setTimeout(() => { el.hidden = true; }, 2600);
  }

  // ── Eingabe ─────────────────────────────────────────────────────
  $('mainBtn').addEventListener('click', () => (state === 'ready' ? throwHand() : scoreNow()));
  $('rerollBtn').addEventListener('click', () => reroll());

  document.addEventListener('pointerdown', () => { if (state === 'scoring') show.hurry(); });

  const canvas = stage.renderer.domElement;
  let samples = [];
  // Wer die Wertung wegtippt, tippt leicht einmal zu viel: Das darf nicht gleich den nächsten Wurf auslösen.
  canvas.addEventListener('pointerdown', (e) => {
    audio.unlock();
    if (state === 'scoring' || performance.now() < quietUntil) return;
    canvas.setPointerCapture(e.pointerId);
    samples = [{ t: performance.now(), x: e.clientX, y: e.clientY }];
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!samples.length) return;
    samples.push({ t: performance.now(), x: e.clientX, y: e.clientY });
    if (samples.length > 30) samples.shift();
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!samples.length) return;
    const now = performance.now();
    samples.push({ t: now, x: e.clientX, y: e.clientY });
    const first = samples[0], last = samples[samples.length - 1];
    if (Math.hypot(last.x - first.x, last.y - first.y) < 20) {
      samples = [];
      if (state === 'ready') { throwHand(); return; }
      const die = roller.pick(e.clientX, e.clientY);
      const entry = die && onTable.find((x) => x.die === die);
      if (entry) toggleHold(entry);
      return;
    }
    const recent = samples.filter((s) => now - s.t < 100);
    const a = recent.length > 1 ? recent[0] : samples[Math.max(0, samples.length - 2)];
    const pa = stage.pick(a.x, a.y), pb = stage.pick(last.x, last.y);
    samples = [];
    let gesture;
    if (pa && pb) {
      const dt = Math.max(0.016, (last.t - a.t) / 1000);
      let vx = ((pb.x - pa.x) / dt) * 1.2, vz = ((pb.z - pa.z) / dt) * 1.2;
      const speed = Math.hypot(vx, vz);
      const clamped = Math.min(320, Math.max(70, speed));
      if (speed < 1) { vx = 0; vz = -clamped; } else { vx *= clamped / speed; vz *= clamped / speed; }
      gesture = { origin: { x: pb.x, z: pb.z }, velocity: { x: vx, z: vz } };
    }
    if (state === 'ready') throwHand(gesture);
    else if (state === 'settled') reroll(gesture);
  });
  canvas.addEventListener('pointercancel', () => { samples = []; });

  audio.enabled = storage.get('vd-sound') !== '0';
  $('soundBtn').classList.toggle('muted', !audio.enabled);
  $('soundBtn').addEventListener('click', () => {
    audio.unlock();
    audio.enabled = !audio.enabled;
    storage.set('vd-sound', audio.enabled ? '1' : '0');
    $('soundBtn').classList.toggle('muted', !audio.enabled);
  });

  // ── Hauptschleife (rendert nur, wenn sich etwas bewegt) ─────────
  let lastT = performance.now();
  let renderRequested = true;
  function requestRender() { renderRequested = true; }
  function frame(now) {
    const dt = (now - lastT) / 1000;
    lastT = now;
    roller.update(dt);
    table.update();
    const effects = fx.active;
    fx.update(Math.min(dt, 0.05));
    const cameraMoving = stage.update(dt);
    if (!roller.active && !cameraMoving && !effects && state !== 'scoring' && !stage.hiRes) { stage.setHiRes(true); renderRequested = true; }
    if (roller.active || cameraMoving || effects || renderRequested) { stage.render(); renderRequested = false; }
    if (!testMode) requestAnimationFrame(frame);
  }

  refreshHud();
  layout();
  const loadingText = $('loading').querySelector('p');
  await loadFonts();
  for (const id of ['d4', 'd6', 'd8', 'd10', 'd12', 'd20']) {
    loadingText.textContent = `Graviere Würfel … ${DIE_TYPES[id].label}`;
    await new Promise((r) => setTimeout(r, 0));
    labelTexture(DIE_TYPES[id], theme.font);
  }
  $('loading').classList.add('hide');
  goHome();

  window.verydice = { showOverlay, fx, beginRun, Run, save, get run() { return run; }, roller, physics, stage, get state() { return state; }, get onTable() { return onTable; } };
  if (testMode) {
    window.__advance = (seconds, fps = 60) => {
      for (let i = 0; i < Math.round(seconds * fps); i++) { roller.update(1 / fps); table.update(); fx.update(1 / fps); stage.update(1 / fps); }
      stage.render();
    };
    stage.render();
  } else {
    requestAnimationFrame(frame);
  }
}

/** Kurztext unter einer Würfel-Kachel: nur die Mods. */
function modCaption(d) {
  const s = dieSummary(d, '').replace(/^ · /, '');
  return s || 'unverändert';
}

function bump(el) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); setTimeout(() => el.classList.remove('bump'), 300); }
function shake(el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }
const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '').replace('.', ','));
/** Punkte kurz und lesbar: ab zehn Millionen abgekürzt (Endlosmodus). */
const num = (n) => (n >= 1e15 ? n.toExponential(2).replace('.', ',').replace('e+', ' e')
  : n >= 1e7 ? new Intl.NumberFormat('de-DE', { notation: 'compact', maximumSignificantDigits: 4 }).format(n) : Math.round(n).toLocaleString('de-DE'));

// Service Worker für Offline-Betrieb und Installation als App (nur über https oder localhost).
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service Worker:', e)));
}

start().catch((err) => {
  console.error(err);
  document.getElementById('loading').innerHTML = `<p>Start fehlgeschlagen: ${esc(err.message)}</p>`;
});

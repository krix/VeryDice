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
import { CHARMS, ZONES, MODS, STICKER_STYLE, DIE_LABEL, MAX_CHARMS, HAND_UPGRADE_PRICE, REMOVE_DIE_PRICE, TARGETS, ROUND_NAMES, STYLES, STYLE_BY_ID } from './content.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TILT = 150; // cm/s² seitliche Schwerkraft beim Boss „Die Schräge“

async function start() {
  const params = new URLSearchParams(location.search);
  const testMode = params.has('test');
  const seed = params.has('seed') ? Number(params.get('seed')) : undefined;

  await initPhysics();
  const stage = new Stage($('scene'));
  const physics = new PhysicsWorld();
  const audio = new DiceAudio();
  const progress = loadProgress();
  const chosenTheme = () => THEMES.find((t) => t.id === localStorageGet('vd-style') && isUnlocked(t.id, progress)) ?? THEMES[0];
  let theme = chosenTheme();
  const roller = new DiceRoller({ physics, stage, audio, theme, seed });
  const preview = new BagPreview();
  const table = new TableView(stage);

  let run = new Run(seed, theme.id);
  let state = 'ready';     // ready | rolling | settled | scoring | menu
  let onTable = [];        // { die, hd, held, result }

  // ── Tisch an den Bildschirm anpassen ────────────────────────────
  const layout = () => {
    const top = $('top').getBoundingClientRect().bottom - 10;
    const bottom = window.innerHeight - $('dock').getBoundingClientRect().top - 10;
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
  function refreshHud() {
    const r = run.round;
    $('roundLabel').textContent = `Tisch ${run.table} · ${run.roundName}`;
    $('roundLabel').classList.toggle('boss', !!run.boss);
    $('target').textContent = run.target.toLocaleString('de-DE');
    $('score').textContent = (r?.score ?? 0).toLocaleString('de-DE');
    $('hands').textContent = r?.handsLeft ?? '–';
    $('rerolls').textContent = r?.rerollsLeft ?? '–';
    $('coins').textContent = run.coins;
    $('progress').style.width = `${Math.min(100, ((r?.score ?? 0) / run.target) * 100)}%`;
    const boss = run.boss;
    $('bossBanner').hidden = !boss || run.phase !== 'play';
    if (boss) $('bossBanner').innerHTML = `<b>${esc(boss.name)}:</b> ${esc(boss.text)}`;
    $('charms').innerHTML = '';
    for (const id of run.charms) {
      const b = document.createElement('button');
      b.className = 'charm';
      b.dataset.id = id;
      b.textContent = CHARMS[id].name;
      b.addEventListener('click', () => info(CHARMS[id].name, CHARMS[id].text));
      $('charms').appendChild(b);
    }
    refreshControls();
    // Kopfzeile kann ihre Höhe ändern (Boss-Hinweis, Glücksbringer) → Tisch neu einpassen
    requestAnimationFrame(layout);
  }

  function refreshControls() {
    const main = $('mainBtn'), rr = $('rerollBtn');
    const canRe = state === 'settled' && run.canReroll() && onTable.some((e) => !e.held);
    rr.disabled = !canRe;
    rr.textContent = run.boss?.name === 'Der Zoll' ? 'Nachwerfen · 1 Münze' : 'Nachwerfen';
    main.disabled = state === 'rolling' || state === 'scoring' || state === 'menu';
    main.textContent = state === 'ready' ? 'Werfen' : state === 'rolling' ? 'Rollt …' : 'Werten';
    $('hint').textContent = state === 'ready' ? 'Wische über den Tisch oder tippe auf „Werfen“'
      : state === 'settled' ? 'Tippe Würfel zum Behalten · Wische zum Nachwerfen' : '\u00a0';
    renderHand();
  }

  function renderHand() {
    const el = $('hand');
    el.innerHTML = '';
    const entries = onTable.length ? onTable : (run.round?.hand ?? []).map((hd) => ({ hd }));
    entries.forEach((e) => {
      const b = document.createElement('button');
      b.className = 'die-chip';
      const res = e.result;
      if (!res) b.classList.add('empty');
      if (e.held) b.classList.add('held');
      if (res?.cocked) b.classList.add('cocked');
      if (res && res.zone != null && run.zones[res.zone]) { b.classList.add('zone'); b.style.setProperty('--zone', ZONES[run.zones[res.zone]].color); }
      const mark = res?.sticker && res.sticker !== 'number' ? `<i class="stk" style="background:${STICKER_STYLE[res.sticker].bg}">${STICKER_STYLE[res.sticker].label}</i>` : '';
      if (e.hd.material) b.dataset.material = e.hd.material;
      b.innerHTML = `<b>${res ? res.value : '?'}${mark}</b><small>${DIE_LABEL[e.hd.type]}${e.hd.load ? ' ⚖' : ''}</small>`;
      b.addEventListener('click', () => toggleHold(e));
      el.appendChild(b);
    });
    updatePreview();
  }

  function updatePreview() {
    if (state === 'scoring') return;
    if (state !== 'settled' || !onTable.length) {
      $('comboName').textContent = state === 'rolling' ? 'Die Würfel rollen …' : 'Wirf deine Würfel';
      $('comboCalc').textContent = '';
      return;
    }
    const p = run.preview(results());
    $('comboName').textContent = p.combo.name + (p.level ? ` ${p.level + 1}` : '');
    $('comboCalc').innerHTML = `${Math.round(p.base)} × ${fmt(p.mult)} = <b>${p.total.toLocaleString('de-DE')}</b>`;
  }

  // ── Wertung im Detail (Tipp auf die Kombinationszeile) ─────────────
  let lastScore = null; // zuletzt gewerteter Wurf, falls gerade nichts auf dem Tisch liegt
  function openScoreSheet() {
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
      html += `<tr class="sum-row"><td>Ergebnis</td><td colspan="2">${Math.round(p.base)} × ${fmt(p.mult)}</td><td>${p.total.toLocaleString('de-DE')}</td></tr></table>`;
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
    requestRender();
  });

  async function scoreNow() {
    if (state !== 'settled') return;
    state = 'scoring';
    refreshControls();
    const res = run.scoreHand(results());
    lastScore = res;
    if (res.broken?.length) res.steps.push({ src: 'Glas', text: `${res.broken.length} Würfel zerbrochen`, kind: 'xmult' });
    await showSteps(res);
    refreshHud();
    bump($('score'));
    await sleep(500);
    if (run.phase === 'won' || run.phase === 'victory' || run.phase === 'lost') showOverlay();
    else newHand();
  }

  async function showSteps(res) {
    const pop = $('popup');
    pop.className = 'popup';
    pop.innerHTML = '';
    for (const s of res.steps) {
      const el = document.createElement('div');
      el.className = `step ${s.kind}`;
      el.innerHTML = s.kind === 'combo' ? `${esc(s.src)} <small>${esc(s.text)}</small>` : `<small>${esc(s.src)}</small>${esc(s.text)}`;
      pop.appendChild(el);
      const charm = [...$('charms').children].find((c) => CHARMS[c.dataset.id]?.name === s.src);
      if (charm) { charm.classList.remove('flash'); void charm.offsetWidth; charm.classList.add('flash'); }
      await sleep(s.kind === 'combo' ? 380 : 240);
    }
    const t = document.createElement('div');
    t.className = 'total';
    t.textContent = res.total.toLocaleString('de-DE');
    pop.appendChild(t);
    await sleep(1000);
    pop.classList.add('out');
    await sleep(350);
    pop.innerHTML = '';
  }

  // ── Overlays: Rundenstart, Sieg, Laden, Ende ─────────────────────
  function showOverlay() {
    preview.clear();
    state = 'menu';
    refreshControls();
    const p = $('panel');
    $('overlay').hidden = false;
    const btn = (label, fn) => { const b = document.createElement('button'); b.className = 'primary'; b.textContent = label; b.addEventListener('click', fn); return b; };

    if (run.phase === 'intro') {
      const boss = run.boss;
      p.innerHTML = `<h2>Tisch ${run.table} · ${esc(run.roundName)}</h2>
        <p>Erreiche mit ${run.roundHands} Würfen mindestens</p>
        <div class="big">${run.target.toLocaleString('de-DE')}</div>
        <p>Punkte. Du hast ${run.roundRerolls} Nachwürfe für die ganze Runde.</p>
        ${run.style.id !== 'ivory' ? `<div class="style-box"><b>Stil: ${esc(run.style.name)}</b>${esc(run.style.rule)}</div>` : ''}
        ${boss ? `<div class="boss-box"><b>Boss: ${esc(boss.name)}</b>${esc(boss.text)}</div>` : ''}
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
      p.innerHTML = `<h2>Geschafft!</h2><p>${run.round.score.toLocaleString('de-DE')} von ${run.target.toLocaleString('de-DE')} Punkten.</p>
        <div class="lines">
          <span>${esc(run.roundName)}</span><span>+${w.reward}</span>
          <span>Übrige Würfe</span><span>+${w.unused}</span>
          <span>Zinsen (1 je 5 Münzen)</span><span>+${w.interest}</span>
          <span class="sum">Münzen gesamt</span><span class="sum">${run.coins}</span>
        </div>`;
      p.appendChild(btn('Zum Laden', () => { run.openShop(); showOverlay(); }));
    } else if (run.phase === 'shop') {
      renderShop(p, btn);
    } else if (run.phase === 'lost' || run.phase === 'victory') {
      const won = run.phase === 'victory';
      if (won && !run.counted) { run.counted = true; recordProgress({ win: true }); }
      p.innerHTML = `<h2>${won ? 'Gewonnen!' : 'Der Run ist vorbei'}</h2>
        <p>${won ? 'Du hast alle 8 Tische bezwungen.' : `Erreicht: Tisch ${run.table}, ${esc(run.roundName)} (${run.round.score.toLocaleString('de-DE')} von ${run.target.toLocaleString('de-DE')}).`}</p>
        <div class="lines"><span>Bester Wurf</span><span>${run.stats.best.toLocaleString('de-DE')}</span><span>Würfe gesamt</span><span>${run.stats.hands}</span></div>`;
      p.appendChild(btn('Neuer Run', () => newRun(undefined)));
    }
  }

  let armed = null; // Verkaufen/Entfernen braucht zwei Tipps
  function renderShop(p, btn) {
    preview.clear();
    const nextTable = run.roundIndex === 2 ? run.table + 1 : run.table;
    const nextRound = ROUND_NAMES[(run.roundIndex + 1) % 3];
    p.innerHTML = `<div class="shop-head"><h2>Laden</h2><span class="coins">${run.coins} Münzen</span></div>
      <p class="note">Als Nächstes: Tisch ${nextTable} · ${nextRound}, Ziel ${TARGETS[nextTable - 1][(run.roundIndex + 1) % 3].toLocaleString('de-DE')}</p>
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
      b.innerHTML = `<span class="tag">${esc(d.tag)}</span><span class="title">${esc(d.title)}</span><span class="text">${esc(d.text)}</span><span class="price">${o.sold ? 'gekauft' : o.price + ' Münzen'}</span>`;
      b.addEventListener('click', () => {
        if (o.kind === 'mod') { renderModPicker(p, btn, o, {}); return; }
        if (run.buy(o)) { drawZones(); refreshHud(); renderShop(p, btn); }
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
        b.innerHTML = `${esc(it.label)}<small>${esc(it.hint)}</small>`;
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
      key: 'c' + id, label: CHARMS[id].name, hint: `+${Math.floor(CHARMS[id].price / 2)}`, info: CHARMS[id].text + ' · Nochmal tippen zum Verkaufen.', act: () => run.sellCharm(id),
    })));
    owned(p.querySelector('#ownedZones'), run.zones.map((z, slot) => z && ({
      key: 'z' + slot, label: ZONES[z].name, hint: `+${Math.floor(ZONES[z].price / 2)}`, info: ZONES[z].text + ' · Nochmal tippen zum Verkaufen.', act: () => run.sellZone(slot),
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
    p.appendChild(btn('Weiter', () => { armed = null; run.nextRound(); refreshHud(); showOverlay(); }));
  }

  /** Mod kaufen: Würfel wählen, dann Seite, dann (bei Zahl-Aufklebern) die neue Zahl. */
  function renderModPicker(p, btn, offer, pickState) {
    preview.clear();
    const m = MODS[offer.id];
    const die = run.bag.find((d) => d.uid === pickState.uid);
    const back = () => renderShop(p, btn);
    const finish = (target) => { if (run.buy(offer, target)) { refreshHud(); } renderShop(p, btn); };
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

  // Fortschritt merken und neu freigeschaltete Stile melden
  function recordProgress({ bestTable, win }) {
    const before = STYLES.filter((st) => isUnlocked(st.id, progress)).map((st) => st.id);
    if (bestTable) progress.bestTable = Math.max(progress.bestTable, bestTable);
    if (win) progress.wins++;
    saveProgress(progress);
    const fresh = STYLES.filter((st) => isUnlocked(st.id, progress) && !before.includes(st.id));
    if (fresh.length) info('Neuer Würfelstil!', `${fresh[0].name} ist freigeschaltet: ${fresh[0].rule}. Tippe oben auf die Palette.`);
    renderStyles();
  }

  // Stilauswahl (Palette oben rechts)
  // Ein Run gilt als „frisch“, solange am ersten Tisch noch nichts passiert ist: dann wechselt der Stil sofort.
  const freshRun = () => run.table === 1 && run.roundIndex === 0 && run.phase === 'intro' && run.stats.hands === 0;
  // Neuer Run im gewählten Stil (falls freigeschaltet)
  function newRun(runSeed = seed) {
    theme = chosenTheme();
    roller.setTheme(theme);
    run = new Run(runSeed, theme.id);
    physics.setTilt(0, 0);
    roller.clear(); onTable = []; table.setHeld([]);
    drawZones(); refreshHud(); showOverlay(); renderStyles();
    requestRender();
  }

  function renderStyles() {
    const pop = $('styles');
    pop.innerHTML = `<h4>Würfelstil</h4><p class="hint">${freshRun() ? 'Jeder Stil bringt eine eigene Regel mit.' : 'Ein Wechsel gilt ab dem nächsten Run.'}</p>`;
    for (const st of STYLES) {
      const t = THEMES.find((x) => x.id === st.id);
      const open = isUnlocked(st.id, progress);
      const b = document.createElement('button');
      b.disabled = !open;
      if (st.id === (localStorageGet('vd-style') ?? run.style.id)) b.classList.add('sel');
      if (st.id === run.style.id) b.classList.add('active');
      b.innerHTML = `<span class="swatch" style="background:${t.body};color:${t.ink}">6</span><span>${esc(st.name)}<small>${open ? esc(st.rule) : `🔒 ${esc(st.unlock.text)}`}</small></span>`;
      b.addEventListener('click', () => {
        localStorageSet('vd-style', t.id);
        pop.hidden = true;
        // Aussehen und Regel gehören zusammen: mitten im Run bleibt beides bis zum nächsten Run.
        if (freshRun() && st.id !== run.style.id) {
          newRun();
        } else if (st.id !== run.style.id) {
          info(`${st.name} gewählt`, 'Aussehen und Regel gelten ab dem nächsten Run.');
        }
        renderStyles();
      });
      pop.appendChild(b);
    }
  }
  renderStyles();
  $('styleBtn').addEventListener('click', (e) => { e.stopPropagation(); $('styles').hidden = !$('styles').hidden; });
  document.addEventListener('click', (e) => { if (!$('styles').contains(e.target)) $('styles').hidden = true; });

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

  const canvas = stage.renderer.domElement;
  let samples = [];
  canvas.addEventListener('pointerdown', (e) => {
    audio.unlock();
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

  audio.enabled = localStorageGet('vd-sound') !== '0';
  $('soundBtn').classList.toggle('muted', !audio.enabled);
  $('soundBtn').addEventListener('click', () => {
    audio.unlock();
    audio.enabled = !audio.enabled;
    localStorageSet('vd-sound', audio.enabled ? '1' : '0');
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
    const cameraMoving = stage.update(dt);
    if (!roller.active && !cameraMoving && !stage.hiRes) { stage.setHiRes(true); renderRequested = true; }
    if (roller.active || cameraMoving || renderRequested) { stage.render(); renderRequested = false; }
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
  showOverlay();

  window.verydice = { showOverlay, get run() { return run; }, roller, physics, stage, get state() { return state; }, get onTable() { return onTable; } };
  if (testMode) {
    window.__advance = (seconds, fps = 60) => {
      for (let i = 0; i < Math.round(seconds * fps); i++) { roller.update(1 / fps); table.update(); stage.update(1 / fps); }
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

// ── Würfelstile und Freischalten ──────────────────────────────────
// Fortschritt über alle Runs: bester erreichter Tisch und gewonnene Runs.
function loadProgress() {
  try { return { bestTable: 1, wins: 0, ...JSON.parse(localStorage.getItem('vd-progress') || '{}') }; } catch { return { bestTable: 1, wins: 0 }; }
}
function saveProgress(p) { localStorageSet('vd-progress', JSON.stringify(p)); }
function isUnlocked(id, p) {
  const st = STYLE_BY_ID[id];
  if (!st) return false;
  const u = st.unlock;
  return !u || (u.table && p.bestTable >= u.table) || (u.wins && p.wins >= u.wins);
}

function bump(el) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); setTimeout(() => el.classList.remove('bump'), 300); }
function shake(el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }
const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '').replace('.', ','));
function localStorageGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function localStorageSet(k, v) { try { localStorage.setItem(k, String(v)); } catch { /* ignore */ } }

// Service Worker für Offline-Betrieb und Installation als App (nur über https oder localhost).
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service Worker:', e)));
}

start().catch((err) => {
  console.error(err);
  document.getElementById('loading').innerHTML = `<p>Start fehlgeschlagen: ${esc(err.message)}</p>`;
});

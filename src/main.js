// Entry point: wires up scene, physics, sound and user interface.
import { initPhysics, PhysicsWorld } from './physics/PhysicsWorld.js';
import { Stage } from './render/Stage.js';
import { THEMES, labelTexture } from './render/themes.js';
import { loadFonts } from './render/fonts.js';
import { DiceRoller } from './game/DiceRoller.js';
import { DiceAudio } from './audio/DiceAudio.js';
import { DIE_TYPES, DIE_ORDER } from './core/dice-types.js';
import { formatNotation, parseNotation } from './core/notation.js';

const $ = (id) => document.getElementById(id);
const MAX_DICE = 14;

const ICONS = {
  d4: '<path d="M12 3 21 19.5H3Z"/><path d="M12 3v16.5M3 19.5l9-5 9 5" opacity=".45"/>',
  d6: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1" fill="currentColor"/><circle cx="15" cy="15" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  d8: '<path d="M12 2.5 21 12l-9 9.5L3 12Z"/><path d="M3 12h18M12 2.5 8 12l4 9.5 4-9.5Z" opacity=".45"/>',
  d10: '<path d="M12 2.5 21.5 10 12 21.5 2.5 10Z"/><path d="M12 2.5 8 12.5l4 9 4-9Z M2.5 10 8 12.5h8l5.5-2.5" opacity=".45"/>',
  d100: '<path d="M12 2.5 21.5 10 12 21.5 2.5 10Z"/><path d="M9 9.5h.01M15 15h.01M15.5 8.5 8.5 16" stroke-width="2"/>',
  d12: '<path d="M12 2.5 21 9l-3.4 10.5H6.4L3 9Z"/><path d="M12 6.5 16.3 9.6l-1.6 5H9.3l-1.6-5Z" opacity=".45"/>',
  d20: '<path d="M12 2 20.7 7v10L12 22l-8.7-5V7Z"/><path d="M12 6.5 17 15H7Z M12 2v4.5M3.3 7 7 15m13.7-8L17 15M7 15l-3.7 2M17 15l3.7 2M7 15l5 7 5-7" opacity=".45"/>',
};

async function start() {
  const params = new URLSearchParams(location.search);
  const testMode = params.has('test');

  await initPhysics();
  const stage = new Stage($('scene'));
  const physics = new PhysicsWorld();
  const audio = new DiceAudio();
  const themeIndex = Number(localStorageGet('dw-theme') ?? 0) || 0;
  let theme = THEMES[Math.min(themeIndex, THEMES.length - 1)];
  const roller = new DiceRoller({ physics, stage, audio, theme, seed: params.has('seed') ? Number(params.get('seed')) : undefined });

  // ── Fit the tray to the screen ──────────────────────────────────
  const layout = () => {
    const top = $('top').getBoundingClientRect().bottom - 18;
    const bottom = window.innerHeight - $('dock').getBoundingClientRect().top - 18;
    document.documentElement.style.setProperty('--dock-h', `${$('dock').getBoundingClientRect().height - 14}px`);
    stage.hud = { top: Math.max(0, top), bottom: Math.max(0, bottom) };
    stage.resize();
    const t = stage.suggestTray();
    if (!physics.tray || Math.abs(t.width - physics.tray.width) > 1.5 || Math.abs(t.depth - physics.tray.depth) > 1.5) {
      physics.setTray(t.width, t.depth);
      stage.setTray(t.width, t.depth);
      keepDiceInside();
    }
    requestRender();
  };
  const keepDiceInside = () => {
    const { width: W, depth: D } = physics.tray;
    for (const d of roller.dice) {
      const { p, q } = physics.getTransform(d.id);
      const x = Math.max(-W / 2 + 1.5, Math.min(W / 2 - 1.5, p.x));
      const z = Math.max(-D / 2 + 1.5, Math.min(D / 2 - 1.5, p.z));
      if (x !== p.x || z !== p.z) physics.setState(d.id, { position: { x, y: p.y + 1, z }, rotation: q });
    }
  };
  let resizeTimer;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(layout, 120); });

  // ── Dice on the table ───────────────────────────────────────────
  // The selection always matches the dice currently lying on the table:
  // button = add a die, "−" or tapping a die = take it away.
  const selection = Object.fromEntries(DIE_ORDER.map((id) => [id, 0]));
  Object.assign(selection, { d4: 1, d6: 1, d8: 1, d10: 1, d12: 1, d20: 1 });
  const buttons = {};
  for (const id of DIE_ORDER) {
    const slot = document.createElement('div');
    slot.className = 'die-slot';
    const label = DIE_TYPES[id].label;
    slot.innerHTML = `<button class="die-btn" aria-label="Add ${label}"><svg viewBox="0 0 24 24">${ICONS[id]}</svg><span>${label}</span><i class="badge"></i></button>`
      + `<button class="die-minus" aria-label="Remove ${label}"><svg viewBox="0 0 24 24"><path d="M6 12h12"/></svg></button>`;
    const b = slot.querySelector('.die-btn');
    let holdTimer = null, held = false;
    b.addEventListener('pointerdown', () => {
      held = false;
      holdTimer = setTimeout(() => { held = true; removeOne(id); navigator.vibrate?.(10); }, 450);
    });
    const cancel = () => clearTimeout(holdTimer);
    b.addEventListener('pointerup', cancel);
    b.addEventListener('pointerleave', cancel);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    b.addEventListener('click', () => { if (!held) addDie(id); });
    slot.querySelector('.die-minus').addEventListener('click', () => removeOne(id));
    $('picker').appendChild(slot);
    buttons[id] = slot;
  }
  const total = () => Object.values(selection).reduce((a, b) => a + b, 0);

  function addDie(id) {
    audio.unlock();
    if (total() >= MAX_DICE) { shake($('notation')); return; }
    selection[id]++;
    refreshSelection();
    roller.place(id);
    stage.showOverview();
    stage.setHiRes(false);
    requestRender();
  }
  function removeOne(id) {
    if (!selection[id]) return;
    const die = [...roller.dice].reverse().find((d) => d.type.id === id);
    if (die) takeAway(die);
    else { selection[id]--; refreshSelection(); }
  }
  function takeAway(die) {
    selection[die.type.id] = Math.max(0, selection[die.type.id] - 1);
    refreshSelection();
    const at = roller.remove(die);
    showUndo(at);
    requestRender();
  }
  function refreshSelection() {
    for (const id of DIE_ORDER) {
      buttons[id].classList.toggle('active', selection[id] > 0);
      buttons[id].querySelector('.badge').textContent = selection[id];
    }
    $('notation').textContent = formatNotation(selection) || 'No dice';
  }
  refreshSelection();

  // undo after removing a die
  let undoState = null, undoTimer = null;
  function showUndo(at) {
    if (!at) return;
    undoState = at;
    $('toastText').textContent = `${DIE_TYPES[at.type].label} removed`;
    $('toast').hidden = false;
    $('toast').classList.remove('show'); void $('toast').offsetWidth; $('toast').classList.add('show');
    clearTimeout(undoTimer);
    undoTimer = setTimeout(hideUndo, 4000);
  }
  function hideUndo() { $('toast').classList.remove('show'); undoTimer = setTimeout(() => { $('toast').hidden = true; }, 250); undoState = null; }
  $('undoBtn').addEventListener('click', () => {
    if (!undoState || total() >= MAX_DICE) return;
    selection[undoState.type]++;
    refreshSelection();
    roller.place(undoState.type, undoState);
    clearTimeout(undoTimer);
    hideUndo();
    requestRender();
  });

  // ── Rolling ─────────────────────────────────────────────────────
  function doRoll(gesture) {
    audio.unlock();
    if (!total()) { shake($('notation')); return; }
    $('result').classList.remove('done');
    $('result').classList.add('rolling');
    $('caption').textContent = 'Rolling …';
    $('chips').innerHTML = '';
    stage.showOverview(0.35);
    stage.setHiRes(false);
    roller.roll({ ...selection }, { gesture });
    requestRender();
  }
  $('rollBtn').addEventListener('click', () => doRoll());
  $('clearBtn').addEventListener('click', () => {
    for (const id of DIE_ORDER) selection[id] = 0;
    refreshSelection();
    roller.clear();
    hideUndo();
    stage.showOverview();
    showResult(null);
    requestRender();
  });

  roller.addEventListener('result', (e) => {
    showResult(e.detail);
    if (e.detail?.thrown && autoZoom) focusDice();
    requestRender();
  });
  const focusDice = () => stage.focusOn(roller.dice.map((d) => ({ x: d.mesh.position.x, z: d.mesh.position.z, r: d.type.size })));
  function showResult(res) {
    const el = $('result');
    el.classList.remove('rolling');
    $('chips').innerHTML = '';
    if (!res) { el.classList.remove('done'); $('total').textContent = '–'; $('caption').textContent = 'Ready'; return; }
    $('total').textContent = res.total;
    $('caption').textContent = (res.groups.length > 1 ? 'Total' : res.groups[0].label) + (res.cocked ? ` · ${res.cocked} cocked` : '');
    // restart the pop animation once
    el.classList.remove('done'); void el.offsetWidth; el.classList.add('done');
    el.classList.toggle('quiet', !res.thrown); // no pop animation after adding/removing
    res.groups.forEach((g, i) => {
      const c = document.createElement('span');
      c.className = 'chip';
      if (g.type === 'd20' && g.value === 20) c.classList.add('crit');
      if (g.type === 'd20' && g.value === 1) c.classList.add('fumble');
      if (g.cocked) { c.classList.add('cocked'); c.title = 'Cocked – top face counted'; }
      c.style.animationDelay = `${i * 40}ms`;
      c.innerHTML = `<small>${g.label}</small><b>${g.value}</b>${g.detail ? `<small>(${g.detail})</small>` : ''}`;
      $('chips').appendChild(c);
    });
  }

  // ── Swipe to throw ──────────────────────────────────────────────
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
    const dist = Math.hypot(last.x - first.x, last.y - first.y);
    if (dist < 20) {
      samples = [];
      const die = roller.pick(e.clientX, e.clientY);
      if (die) takeAway(die); // tap a die = take it away
      else doRoll();          // tap a free spot = throw
      return;
    }
    // velocity from the last ~100 ms of the movement
    const recent = samples.filter((s) => now - s.t < 100);
    const a = recent.length > 1 ? recent[0] : samples[Math.max(0, samples.length - 2)];
    const pa = stage.pick(a.x, a.y), pb = stage.pick(last.x, last.y);
    samples = [];
    if (!pa || !pb) { doRoll(); return; }
    const dt = Math.max(0.016, (last.t - a.t) / 1000);
    let vx = ((pb.x - pa.x) / dt) * 1.2, vz = ((pb.z - pa.z) / dt) * 1.2;
    const speed = Math.hypot(vx, vz);
    const clamped = Math.min(320, Math.max(70, speed));
    if (speed < 1) { vx = 0; vz = -clamped; } else { vx *= clamped / speed; vz *= clamped / speed; }
    doRoll({ origin: { x: pb.x, z: pb.z }, velocity: { x: vx, z: vz } });
  });
  canvas.addEventListener('pointercancel', () => { samples = []; });

  // ── Themes & sound ──────────────────────────────────────────────
  const pop = $('themes');
  THEMES.forEach((t, i) => {
    const b = document.createElement('button');
    const sw = t.perType ? `conic-gradient(${Object.values(t.perType).join(',')})` : t.body;
    b.innerHTML = `<span class="swatch" style="background:${sw};color:${t.ink}">7</span>${t.name}`;
    b.addEventListener('click', () => {
      theme = t;
      roller.setTheme(t);
      localStorageSet('dw-theme', i);
      [...pop.children].forEach((c) => c.classList.toggle('sel', c === b));
      pop.hidden = true;
      requestRender();
    });
    if (t === theme) b.classList.add('sel');
    pop.appendChild(b);
  });
  $('themeBtn').addEventListener('click', (e) => { e.stopPropagation(); pop.hidden = !pop.hidden; });
  document.addEventListener('click', (e) => { if (!pop.contains(e.target)) pop.hidden = true; });
  let autoZoom = localStorageGet('dw-zoom') !== '0';
  $('zoomBtn').classList.toggle('off', !autoZoom);
  $('zoomBtn').addEventListener('click', () => {
    autoZoom = !autoZoom;
    localStorageSet('dw-zoom', autoZoom ? '1' : '0');
    $('zoomBtn').classList.toggle('off', !autoZoom);
    if (!autoZoom) stage.showOverview();
    else if (roller.lastResult && !roller.rolling) focusDice();
  });
  audio.enabled = localStorageGet('dw-sound') !== '0';
  $('soundBtn').classList.toggle('muted', !audio.enabled);
  $('soundBtn').addEventListener('click', () => {
    audio.unlock();
    audio.enabled = !audio.enabled;
    localStorageSet('dw-sound', audio.enabled ? '1' : '0');
    $('soundBtn').classList.toggle('muted', !audio.enabled);
  });

  // ── Main loop (renders only while something is moving) ─────────
  let last = performance.now();
  let renderRequested = true;
  function requestRender() { renderRequested = true; }
  function frame(now) {
    const dt = (now - last) / 1000;
    last = now;
    roller.update(dt);
    const cameraMoving = stage.update(dt);
    if (!roller.active && !cameraMoving && !stage.hiRes) { stage.setHiRes(true); renderRequested = true; }
    if (roller.active || cameraMoving || renderRequested) { stage.render(); renderRequested = false; }
    if (!testMode) requestAnimationFrame(frame);
  }

  layout();
  // create the labels of all die types up front so the first throw doesn't stutter
  const loadingText = $('loading').querySelector('p');
  await loadFonts();
  for (const id of DIE_ORDER) {
    loadingText.textContent = `Engraving dice … ${DIE_TYPES[id].label}`;
    await new Promise((r) => setTimeout(r, 0));
    labelTexture(DIE_TYPES[id], theme.font);
  }
  $('loading').classList.add('hide');

  // interface for your own experiments in the browser console or for a game
  window.dicework = { roller, physics, stage, parseNotation, roll: (n) => roller.roll(parseNotation(n).dice, { modifier: parseNotation(n).modifier }) };

  if (testMode) {
    // test mode: the clock is advanced from outside, no real-time loop
    window.__advance = (seconds, fps = 60) => {
      for (let i = 0; i < Math.round(seconds * fps); i++) { roller.update(1 / fps); stage.update(1 / fps); }
      stage.render();
    };
    window.__roll = () => doRoll();
    window.__layout = layout;
    stage.render();
  } else {
    requestAnimationFrame(frame);
    setTimeout(() => doRoll(), 350);
  }
}

function shake(el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }
function localStorageGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function localStorageSet(k, v) { try { localStorage.setItem(k, String(v)); } catch { /* ignore */ } }

start().catch((err) => {
  console.error(err);
  document.getElementById('loading').innerHTML = `<p>Failed to start: ${err.message}</p>`;
});

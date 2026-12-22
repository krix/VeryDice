// Illustrationen als SVG: Glücksbringer, Bosse und Symbole für alles andere im Laden.
// Alles ist auf 64 × 64 gezeichnet und wird nur über CSS skaliert.
import { cloverSvg } from './clover.js';
import { CHARMS, BOSSES, ZONES, STICKER_STYLE, MATERIAL_THEMES } from './content.js';

const INK = '#23160e';
const line = (w = 2.2) => `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;

/** Zwei Augen; dx/dy verschieben den Blick, lid zeichnet ein Lid (0 … 1). */
function eyes(x1, x2, y, r = 4, { dx = 0, dy = 0.4, lid = 0, skin = '#000' } = {}) {
  return [x1, x2].map((x) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" ${line(1.4)}/>
    <circle cx="${x + dx * r * 0.45}" cy="${y + dy * r * 0.45}" r="${r * 0.5}" fill="${INK}"/>
    <circle cx="${x + dx * r * 0.45 - r * 0.16}" cy="${y + dy * r * 0.45 - r * 0.2}" r="${r * 0.17}" fill="#fff"/>
    ${lid ? `<path d="M${x - r} ${y}A${r} ${r} 0 0 1 ${x + r} ${y}Z" fill="${skin}" ${line(1.4)}/>` : ''}`).join('');
}
const smile = (x, y, w = 8, h = 4) => `<path d="M${x - w / 2} ${y}q${w / 2} ${h * 1.6} ${w} 0" fill="none" ${line(2)}/>`;
const grin = (x, y, w = 10, h = 7) => `<path d="M${x - w / 2} ${y}h${w}q-1 ${h}-${w / 2} ${h}t-${w / 2}-${h}Z" fill="#7a1f1f" ${line(1.8)}/><path d="M${x - w / 2 + 1.6} ${y + 1}h${w - 3.2}v1.6h-${w - 3.2}Z" fill="#fff"/>`;
const pip = (x, y, r = 2, c = INK) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const spark = (x, y, r, c = '#fff6c9') => `<path d="M${x} ${y - r}q${r * 0.18} ${r * 0.82} ${r} ${r}q-${r * 0.82} ${r * 0.18}-${r} ${r}q-${r * 0.18}-${r * 0.82}-${r}-${r}q${r * 0.82}-${r * 0.18} ${r}-${r}Z" fill="${c}"/>`;
const shadow = (w = 19, y = 56) => `<ellipse cx="32" cy="${y}" rx="${w}" ry="3.4" fill="#000" opacity=".28"/>`;

/** Bild je Glücksbringer: [Hintergrund innen, außen, Zeichnung] */
const CHARM_ART = {
  cup: ['#c98a4b', '#5a2f16', `${shadow()}
    <g transform="rotate(12 41 14)"><rect x="35" y="7" width="13" height="13" rx="3" fill="#fff6e4" ${line()}/>${pip(39, 11, 1.4)}${pip(44, 16, 1.4)}</g>
    <g transform="rotate(-16 24 14)"><rect x="17" y="6" width="13" height="13" rx="3" fill="#ffe0a3" ${line()}/>${pip(23.5, 12.5, 1.7)}</g>
    <path d="M14 20h36l-4.5 34q-.4 2.5-3 2.500H21.500q-2.6 0-3-2.500Z" fill="#8f3f24" ${line()}/>
    <path d="M12.5 17.500h39v6.500h-39Z" fill="#c9683a" ${line()}/><path d="M18.2 49h27.6" stroke="#e8a25f" stroke-width="2" stroke-dasharray="3 2.4"/>
    ${eyes(26, 38, 33, 4.6)}${grin(32, 40)}`],
  slope: ['#7fb7d9', '#264a66', `<path d="M6 55 58 55 58 28Z" fill="#d8a05c" ${line()}/><path d="M14 53.5 56 53.5 56 32Z" fill="#b97c3c"/>
    <path d="M8 26l9-4M5 34l10-4M14 17l8-4" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".8"/>
    <g transform="rotate(-27 33 28)"><rect x="21" y="15" width="25" height="25" rx="5.5" fill="#fff6e4" ${line()}/>${eyes(28.5, 38.5, 25, 4.4, { dx: 0.9, dy: 0.6 })}<ellipse cx="33.5" cy="34" rx="3" ry="3.4" fill="#7a1f1f" ${line(1.6)}/></g>`],
  piggy: ['#ffd3a8', '#8a3f55', `${shadow(20)}
    <circle cx="33" cy="9" r="6" fill="#f2c94c" ${line()}/><path d="M33 6v6" ${line(1.8)}/>
    <path d="M18 47v8h7v-6M40 49v6h7v-9" fill="#e98aa3" ${line()}/>
    <ellipse cx="33" cy="36" rx="22" ry="16.5" fill="#ff9fb8" ${line()}/><path d="M27 19.800h12" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>
    <path d="M15 24l-3-9 11 4.500Z" fill="#ff9fb8" ${line()}/><path d="M55 33q6-2 4-7" fill="none" ${line()}/>
    ${eyes(20, 33, 31, 4)}<ellipse cx="25" cy="41" rx="6.5" ry="4.8" fill="#ffc4d3" ${line(1.8)}/>${pip(22.8, 41, 1.3)}${pip(27.2, 41, 1.3)}`],
  twins: ['#b7e08b', '#2c5a35', `${shadow(24)}
    <g transform="rotate(-7 20 36)"><rect x="6" y="22" width="26" height="30" rx="6" fill="#ff8f6b" ${line()}/>${eyes(14, 24, 33, 4.2, { dx: 0.7 })}${smile(19, 41)}</g>
    <g transform="rotate(7 44 36)"><rect x="32" y="22" width="26" height="30" rx="6" fill="#6bb8ff" ${line()}/>${eyes(40, 50, 33, 4.2, { dx: -0.7 })}${smile(45, 41)}</g>
    <path d="M32 18c-4-7-12-2-7 3l7 6 7-6c5-5-3-10-7-3Z" fill="#ff5d6e" ${line()}/>`],
  stairs: ['#f6c177', '#7a4420', `<path d="M6 56V46h13V36h13V26h13V16h13v40Z" fill="#e9dcc7" ${line()}/>
    <path d="M6 46h13M19 36h13M32 26h13M45 16h13" stroke="#c0392b" stroke-width="4"/>
    <path d="M6 46h13V36h13V26h13V16h13" fill="none" ${line()}/>${eyes(37, 49, 38, 4.4, { dx: -0.4, dy: -0.8 })}${grin(43, 45, 11, 7)}
    <path d="M9 30 25 13M25 13l-8 1M25 13l-1 8" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`],
  magnet: ['#8fd3ff', '#1f3d73', `${shadow(16, 58)}
    <path d="M10 10h13v22a9 9 0 0 0 18 0V10h13v22a22 22 0 0 1-44 0Z" fill="#e5443c" ${line()}/>
    <path d="M10 10h13v9H10ZM41 10h13v9H41Z" fill="#eef1f5" ${line()}/>${eyes(24, 40, 41, 4.4, { dy: -0.8 })}${smile(32, 47.5, 9, 3)}
    <path d="M33 3l-5 8h7l-4 8" fill="none" stroke="#ffe066" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`],
  forger: ['#c6b3e6', '#38264f', `${shadow()}
    <rect x="14" y="22" width="36" height="33" rx="7" fill="#fff0d2" ${line()}/>
    <path d="M10 23h44l-4-4.500H14Z" fill="#2f3640" ${line()}/><path d="M18 18.5 20.5 6q11.5-3.5 23 0L46 18.500Z" fill="#3d4654" ${line()}/><path d="M18.5 16h27" stroke="#d4483b" stroke-width="4"/>
    <path d="M14 29h36v9.500q-9 4-18-1.5-9 5.5-18 1.500Z" fill="#23262e"/>${eyes(24, 40, 33.5, 3.8, { dx: 0.9, dy: 0 })}
    <path d="M32 44c-4-4-11-1-14 3 5 2 11 2 14-1 3 3 9 3 14 1-3-4-10-7-14-3Z" fill="#5b3018" ${line(1.6)}/>`],
  miser: ['#a9d6a0', '#1f4530', `${shadow()}
    <ellipse cx="32" cy="39" rx="18" ry="17" fill="#f1c9a0" ${line()}/>
    <path d="M14 27h36" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><path d="M20 26V7h24v19Z" fill="#2c3b33" ${line()}/><path d="M20 21h24" stroke="#f2c94c" stroke-width="4"/>
    ${eyes(25, 40, 36, 4.2, { dx: -0.7, lid: 1, skin: '#e0b088' })}<circle cx="40" cy="36" r="6.4" fill="none" stroke="#f2c94c" stroke-width="2.4"/><path d="M46 38q3 6 0 12" fill="none" stroke="#f2c94c" stroke-width="1.6"/>
    <path d="M31 38q-5 6 1 6" fill="none" ${line(2)}/><path d="M26 50.500q6-3 11 0" fill="none" ${line(2)}/>`],
  echo: ['#9fe3df', '#1b4a5a', `<path d="M8 20q-6 12 0 24M56 20q6 12 0 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity=".55"/>
    <path d="M13 23q-4 9 0 18M51 23q4 9 0 18" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity=".9"/>
    <path d="M17 55V27a15 15 0 0 1 30 0v28l-5-4-5 4-5-4-5 4-5-4Z" fill="#f4fbff" ${line()}/>${eyes(26, 38, 27, 4.2)}
    <ellipse cx="32" cy="39" rx="5" ry="6.5" fill="#2b5563" ${line(1.8)}/>`],
  workshop: ['#ffb27a', '#5c2436', `${shadow()}
    <g transform="rotate(42 32 32)"><rect x="29" y="8" width="6" height="50" rx="3" fill="#b9773c" ${line()}/><rect x="20" y="3" width="24" height="12" rx="3" fill="#8b95a3" ${line()}/></g>
    <g transform="rotate(-42 32 32)"><path d="M29 58V19a9 9 0 0 1-3-15v8h12V4a9 9 0 0 1-3 15v39a3 3 0 0 1-6 0Z" fill="#c3ccd8" ${line()}/></g>
    <path d="M32 19l3.5 3.6 5-.7 1 4.9 4.5 2.2-2.2 4.6 2.2 4.6-4.5 2.2-1 4.9-5-.7L32 48.200l-3.5-3.6-5 .7-1-4.9-4.5-2.2 2.2-4.6-2.2-4.6 4.5-2.2 1-4.9 5 .7Z" fill="#f2c94c" ${line()}/>
    ${eyes(27, 37, 31.5, 3.9)}${grin(32, 37.5, 9, 6)}`],
  thin: ['#d5c4ff', '#33306b', `${shadow(13)}
    <path d="M15 12h34l9 13-26 30L6 25Z" fill="#7fe0ff" ${line()}/><path d="M15 12 22 25 32 12 42 25 49 12Z" fill="#c9f4ff"/><path d="M6 25h52M22 25l10 30 10-30M15 12l7 13 10-13 10 13 7-13" fill="none" stroke="#2c7fa3" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M15 12h34l9 13-26 30L6 25Z" fill="none" ${line()}/>${eyes(26, 38, 29, 4.2, { dy: 0 })}${smile(32, 37, 8, 3)}${spark(52, 9, 7)}${spark(9, 42, 5)}`],
  collector: ['#e8c98f', '#4a3416', `${shadow(21, 57)}
    <g transform="rotate(-14 23 15)"><rect x="17" y="8" width="13" height="13" rx="3" fill="#ff8f6b" ${line()}/>${pip(23.5, 14.5, 1.8)}</g><g transform="rotate(12 40 14)"><rect x="33" y="6" width="14" height="14" rx="3" fill="#fff6e4" ${line()}/>${pip(37, 10, 1.4)}${pip(43, 16, 1.4)}</g>
    <path d="M19 23q13 5 26 0 12 13 9 25-1.5 8-10 8H20q-8.5 0-10-8-3-12 9-25Z" fill="#a9713a" ${line()}/><path d="M17 23.500q15 6 30 0" fill="none" stroke="#f2c94c" stroke-width="3.6" stroke-linecap="round"/>
    ${eyes(25, 39, 37, 4.8, { dy: -0.7 })}${grin(32, 44.5, 13, 8)}`],
};

const BOSS_ART = {
  toll: `<path d="M12 60q0-17 20-17t20 17Z" fill="#7b4b16" ${line()}/><rect x="18" y="20" width="28" height="27" rx="9" fill="#e9b98a" ${line()}/>
    <path d="M13 22q19-7 38 0l-3-9q-16-6-32 0Z" fill="#3c2a10" ${line()}/><circle cx="32" cy="14" r="4" fill="#f2c94c" ${line(1.6)}/>
    ${eyes(25.5, 38.5, 29, 4, { lid: 1, skin: '#c98f5e' })}<path d="M22 38q10-6 20 0-3 5-10 2-7 3-10-2Z" fill="#5b3018" ${line(1.6)}/>
    <g transform="rotate(-8 32 54)"><rect x="2" y="50" width="60" height="8" rx="2" fill="#fff" ${line()}/><path d="M9 50h8l-5 8H4ZM25 50h8l-5 8h-8ZM41 50h8l-5 8h-8ZM55 50h7v3l-4 5h-7Z" fill="#d4483b"/></g>`,
  loner: `<path d="M8 61Q9 8 32 4q23 4 24 57Z" fill="#24406e" ${line()}/><path d="M17 40Q17 15 32 14q15 1 15 26-6 10-15 10T17 40Z" fill="#0a1222" ${line()}/>
    <circle cx="32" cy="30" r="8" fill="#ffe9a8" ${line(1.8)}/><ellipse cx="32" cy="30.5" rx="2.4" ry="5.6" fill="${INK}"/><path d="M23 26q9-7 18 0" fill="none" stroke="#0a1222" stroke-width="4"/>
    <path d="M26 43q6-3 12 0" fill="none" stroke="#8fbcff" stroke-width="2" stroke-linecap="round"/><path d="M32 50v11" ${line(1.8)}/>`,
  void: `<circle cx="32" cy="32" r="28" fill="none" stroke="#a45cff" stroke-width="2" stroke-dasharray="26 12" opacity=".7"/><circle cx="32" cy="32" r="23" fill="none" stroke="#d6a8ff" stroke-width="3" stroke-dasharray="40 9" stroke-linecap="round"/>
    <circle cx="32" cy="32" r="18" fill="#08030f" stroke="#6b2fb3" stroke-width="2.5"/>
    <path d="M20 26l9 4.5-8 2ZM44 26l-9 4.5 8 2Z" fill="#e8c9ff"/><path d="M23 39l3 3 3-3 3 3 3-3 3 3 3-3" fill="none" stroke="#e8c9ff" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${spark(9, 12, 5, '#e8c9ff')}${spark(56, 50, 4, '#e8c9ff')}`,
  slope: `<g transform="rotate(-15 32 36)"><path d="M12 38v20M52 38v20" stroke="#5b3a1e" stroke-width="7" stroke-linecap="round"/><rect x="4" y="16" width="56" height="28" rx="6" fill="#8a5a2e" ${line()}/><rect x="9" y="20" width="46" height="20" rx="3" fill="#1f8a83" ${line(1.6)}/>
    ${eyes(22, 42, 27, 5, { dx: 0.7, dy: 0.7 })}<path d="M24 36q8-5 16 0" fill="none" ${line(2.2)}/><path d="M15 19.500l11 3M49 19.500l-11 3" ${line(3)}/></g>
    <g transform="rotate(-38 10 50)"><rect x="4" y="46" width="9" height="9" rx="2" fill="#fff6e4" ${line(1.6)}/>${pip(8.5, 50.5, 1.3)}</g>`,
  stingy: `<path d="M20 20q12 5 24 0 16 14 13 29-2 11-13 11H20Q9 60 7 49 4 34 20 20Z" fill="#a8323a" ${line()}/><path d="M22 19 17 6q7 4 10 1 5-4 10 0 4 3 10-1l-5 13Z" fill="#c9464c" ${line()}/><path d="M20 20.500q12 5 24 0" stroke="#f2c94c" stroke-width="4" stroke-linecap="round" fill="none"/>
    ${eyes(24, 40, 35, 4.8, { dy: 0.2 })}<path d="M16 28l12 4M48 28l-12 4" ${line(3)}/><path d="M20 48h24" ${line(2.2)}/><path d="M23 45v6M28 45v6M33 45v6M38 45v6M42 45v6" ${line(1.8)}/>`,
};

const svg = (inner, cls = '') => `<svg class="art ${cls}" viewBox="0 0 64 64" aria-hidden="true">${inner}</svg>`;
// Jede Zeichnung braucht eine eigene Verlaufs-ID: Verweist sie auf eine versteckte Kopie, bleibt die Fläche leer.
let uid = 0;
const backdrop = (a, b) => { const id = `vd-art-${uid++}`; return `<defs><radialGradient id="${id}" cx="50%" cy="38%" r="75%"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient></defs><rect width="64" height="64" fill="url(#${id})"/>`; };

export function charmArt(id) {
  const [a, b, art] = CHARM_ART[id];
  return svg(backdrop(a, b) + art);
}

export function bossArt(id) {
  const m = BOSSES[id].mood;
  return svg(backdrop(m.felt, m.bg) + BOSS_ART[id]);
}

function dieArt(fill, label, ink = INK, extra = '') {
  const size = String(label).length > 1 ? 17 : 26;
  return `${shadow(18, 55)}<rect x="13" y="12" width="38" height="38" rx="9" fill="${fill}" ${line()}/><path d="M18 17h28" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".45"/>${extra}<text x="32" y="${32 + size * 0.36}" text-anchor="middle" font-family="Georgia, serif" font-weight="700" font-size="${size}" fill="${ink}">${label}</text>`;
}

/** Symbol für ein Ladenangebot (Glücksbringer, Feld, Rune, Würfel, Mod). */
export function offerArt(o) {
  if (o.kind === 'charm') return charmArt(o.id);
  if (o.kind === 'zone') return zoneArt(o.id);
  if (o.kind === 'die') return svg(backdrop('#5a5f6b', '#22242b') + dieArt('#fff6e4', '+1'));
  if (o.kind === 'rune') {
    return svg(`${backdrop('#8b62b8', '#24123a')}${shadow(17, 57)}<path d="M20 55 12 38 17 16 33 7l15 9 5 22-9 17Z" fill="#6f6a80" ${line()}/><path d="M20 53 14.5 38 19 18 33 10Z" fill="#8f8aa3" opacity=".6"/>
      <path d="M32 18v28M32 25l9-6M32 34l9-6M24 46h16" fill="none" stroke="#f0d3ff" stroke-width="3.4" stroke-linecap="round"/>${spark(51, 12, 5, '#f0d3ff')}`);
  }
  if (o.id === 'clover') return svg(`${backdrop('#6b5a4c', '#2a211b')}<g transform="translate(32 32) scale(.86)">${cloverSvg({ outline: 2.6 })}</g>`);
  const st = STICKER_STYLE[o.id];
  if (st) return svg(backdrop('#6b5a4c', '#2a211b') + dieArt(st.bg, o.id === 'number' ? o.value : st.label, st.fg));
  const mat = MATERIAL_THEMES[o.id];
  if (mat) return svg(backdrop('#5c6470', '#20242b') + dieArt(mat.body, '6', mat.ink));
  if (o.id === 'load') {
    return svg(`${backdrop('#7c6a52', '#2b2118')}${dieArt('#fff6e4', '')}<path d="M25 33h14l4 12H21Z" fill="#59606c" ${line()}/><path d="M28 33a4 4 0 1 1 8 0" fill="none" ${line(2.6)}/><path d="M32 26V17M28 21l4-4 4 4" fill="none" stroke="#d4483b" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  return svg(backdrop('#7d6330', '#2b210e') + dieArt('#fff6e4', '6', '#a8741c', '<rect x="17" y="16" width="30" height="30" rx="5" fill="none" stroke="#d39a2d" stroke-width="2.6"/>'));
}

export function zoneArt(id) {
  const c = ZONES[id].color;
  return svg(`<rect width="64" height="64" fill="#1c4636"/><circle cx="32" cy="32" r="25" fill="${c}" opacity=".28"/><circle cx="32" cy="32" r="25" fill="none" stroke="${c}" stroke-width="3.5"/><circle cx="32" cy="32" r="19" fill="none" stroke="${c}" stroke-width="2" stroke-dasharray="5 4"/><g transform="rotate(14 32 32)"><rect x="23" y="23" width="18" height="18" rx="4" fill="#fff6e4" ${line()}/>${pip(28, 28, 1.7)}${pip(32, 32, 1.7)}${pip(36, 36, 1.7)}</g>`);
}

/** Kleines Kleeblatt für die Würfelleiste. */
export const cloverIcon = () => `<svg class="stk-clover" viewBox="-33 -33 66 66" aria-label="Kleeblatt">${cloverSvg()}</svg>`;

export const RARITY = ['', 'gewöhnlich', 'ungewöhnlich', 'selten', 'legendär'];
export const rarityOf = (id) => CHARMS[id].rarity;

// Dice notation as known from role-playing games: "2d6+3", "1d20", "d%", "3D8-1".
// Returns an object that can be passed straight to DiceRoller.roll(). (German "W" works too.)

const ALIASES = { '%': 'd100', '100': 'd100' };

/**
 * @param {string} text e.g. "2d6 + d20 - 1"
 * @returns {{ dice: Record<string, number>, modifier: number }}
 */
export function parseNotation(text) {
  const dice = {};
  let modifier = 0;
  const cleaned = text.replace(/\s+/g, '').toLowerCase();
  if (!cleaned) return { dice, modifier };
  const re = /([+-])?(?:(\d*)[wd](\d+|%)|(\d+))/gy;
  let m;
  let consumed = 0;
  while ((m = re.exec(cleaned))) {
    consumed = re.lastIndex;
    const sign = m[1] === '-' ? -1 : 1;
    if (m[4] !== undefined) { modifier += sign * Number(m[4]); continue; }
    const count = m[2] ? Number(m[2]) : 1;
    const sides = m[3];
    const id = ALIASES[sides] ?? `d${sides}`;
    if (!['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'].includes(id)) {
      throw new Error(`Unknown die: d${sides}`);
    }
    if (sign < 0) throw new Error('Dice cannot be subtracted');
    if (id === 'd100') {
      // a D% is traditionally rolled with a tens die and a ones die
      dice.d100 = (dice.d100 ?? 0) + count;
      dice.d10 = (dice.d10 ?? 0) + count;
    } else {
      dice[id] = (dice[id] ?? 0) + count;
    }
  }
  if (consumed !== cleaned.length) throw new Error(`Cannot read notation: "${text}"`);
  return { dice, modifier };
}

/** Turns a dice selection back into readable notation, e.g. "2D6 + D20". */
export function formatNotation(dice, modifier = 0) {
  const order = ['d4', 'd6', 'd8', 'd10', 'd100', 'd12', 'd20'];
  const parts = order
    .filter((id) => dice[id] > 0)
    .map((id) => `${dice[id] > 1 ? dice[id] : ''}D${id === 'd100' ? '%' : id.slice(1)}`);
  let s = parts.join(' + ');
  if (modifier) s += ` ${modifier > 0 ? '+' : '−'} ${Math.abs(modifier)}`;
  return s;
}

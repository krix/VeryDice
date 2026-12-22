/** Stable 32-bit hash of a string (FNV-1a), e.g. to derive a seed from a date. */
export function hashString(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

// Seedable random number generator (mulberry32). The same seed produces the same
// throw parameters – handy for replays, tests or network games.
export function createRng(seed = (Math.random() * 2 ** 32) >>> 0) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.seed = seed;
  next.getState = () => a;           // for save games: continue exactly here later
  next.setState = (s) => { a = s >>> 0; };
  next.range = (min, max) => min + (max - min) * next();
  next.sign = () => (next() < 0.5 ? -1 : 1);
  return next;
}

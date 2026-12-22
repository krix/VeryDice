// Alles, was über einen Neustart hinweg bleibt: laufende Runs, Fortschritt, Bestenliste, Einstellungen.
// Der Speicher ist austauschbar, damit sich die Logik auch in Node testen lässt.
import { DIFFICULTIES, STYLE_BY_ID } from './content.js';
import { Run } from './run.js';

const SAVE_VERSION = 1;
const MAX_RUNS = 30;
const MAX_DAYS = 60;

export class Storage {
  constructor(backend = globalThis.localStorage) { this.backend = backend; }

  get(key) { try { return this.backend.getItem(key); } catch { return null; } }
  set(key, value) { try { this.backend.setItem(key, String(value)); return true; } catch { return false; } }
  remove(key) { try { this.backend.removeItem(key); } catch { /* Speicher gesperrt */ } }
  json(key, fallback) { try { return JSON.parse(this.get(key)) ?? fallback; } catch { return fallback; } }

  // ── Laufende Runs: ein Platz für normale Runs, einer für den Tages-Run ──
  slot(daily) { return daily ? 'vd-save-daily' : 'vd-save'; }

  /** @param {Array|null} dice Würfel auf dem Tisch: { uid, held, position, rotation, result } */
  saveRun(run, dice = null, tray = null) {
    return this.set(this.slot(run.daily), JSON.stringify({ v: SAVE_VERSION, run, dice, tray }));
  }

  /** @returns {{run:Run, dice:Array|null, tray:object|null}|null} null, wenn nichts Brauchbares gespeichert ist */
  loadRun(daily = false) {
    const data = this.json(this.slot(daily), null);
    if (!data) return null;
    try {
      if (data.v !== SAVE_VERSION) throw new Error('andere Version');
      return { run: Run.fromJSON(data.run), dice: data.dice, tray: data.tray };
    } catch (e) {
      console.warn('Spielstand verworfen:', e.message);
      this.clearRun(daily);
      return null;
    }
  }

  clearRun(daily = false) { this.remove(this.slot(daily)); }

  // ── Fortschritt über alle Runs ──
  /** winLevel: höchste Stufe mit gewonnenem Run als Index in DIFFICULTIES, -1 = noch keiner */
  loadProgress() {
    const p = { bestTable: 1, wins: 0, ...this.json('vd-progress', {}) };
    p.winLevel ??= p.wins > 0 ? 1 : -1; // Stände von vor den Schwierigkeitsstufen
    return p;
  }

  saveProgress(p) { this.set('vd-progress', JSON.stringify(p)); }

  // ── Bestenliste ──
  records() { return { runs: [], daily: [], ...this.json('vd-records', {}) }; }

  /**
   * Trägt einen Run ein (oder aktualisiert ihn, z. B. nach dem Endlosmodus).
   * Beim Tages-Run bleibt je Tag nur der beste Versuch.
   * @returns {{rank:number, list:'runs'|'daily', isBest:boolean}} rank ab 1; 0 = nicht (mehr) in der Liste
   */
  record(run, date = new Date()) {
    const all = this.records();
    const entry = {
      id: run.id, at: date.toISOString(), day: run.daily, style: run.style.id, diff: run.difficulty.id,
      table: run.table, roundIndex: run.roundIndex, rounds: run.stats.rounds, total: run.stats.total,
      best: run.stats.best, hands: run.stats.hands, won: run.won, endless: run.endless,
    };
    const name = run.daily ? 'daily' : 'runs';
    let list = all[name].filter((e) => e.id !== run.id);
    if (run.daily) {
      const old = list.find((e) => e.day === run.daily);
      if (old && compareRuns(old, entry) <= 0) return { rank: 0, list: name, isBest: false };
      list = list.filter((e) => e.day !== run.daily);
      list.push(entry);
      list.sort((a, b) => b.day.localeCompare(a.day));
      all.daily = list.slice(0, MAX_DAYS);
    } else {
      list.push(entry);
      list.sort(compareRuns);
      all.runs = list.slice(0, MAX_RUNS);
    }
    this.set('vd-records', JSON.stringify(all));
    const rank = all[name].findIndex((e) => e.id === run.id) + 1;
    return { rank, list: name, isBest: run.daily ? true : rank === 1 };
  }
}

/** Sortierung: mehr geschaffte Runden zuerst, bei Gleichstand mehr Punkte. */
export function compareRuns(a, b) { return b.rounds - a.rounds || b.total - a.total; }

export function isStyleUnlocked(id, p) {
  const st = STYLE_BY_ID[id];
  if (!st) return false;
  const u = st.unlock;
  return !u || (u.table && p.bestTable >= u.table) || (u.wins && p.wins >= u.wins) || false;
}

export function isDifficultyUnlocked(id, p) {
  const d = DIFFICULTIES.find((x) => x.id === id);
  return !!d && (!d.unlock || p.winLevel >= DIFFICULTIES.findIndex((x) => x.id === d.unlock));
}

/** Heutiges Datum in der Zeitzone des Geräts als JJJJ-MM-TT. */
export function today(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

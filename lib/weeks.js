// Week columns are identified by a full date key, "M/D/YYYY".
//
// The sheet's row 5 headers are a mix: real date cells (some shown as
// "12/2/2025", some as "12/17" with the year hidden) and plain text ("12/9",
// "4/1") with no year at all. Comparing the labels made Dec 2026's "12/9" land
// in Dec 2025's "12/9" column, so every week now carries its year. Real date
// cells give it directly; a text label takes the year from the column before
// it (columns run left to right in time), rolling over when the month jumps
// back (12/23 -> 1/7).
//
// Existing headers are never rewritten; only new week columns are written,
// and they are written with the year.

const MS_DAY = 86400000;

export function keyOf(y, m, d) {
  return `${m}/${d}/${y}`;
}

/** "12/9/2026" -> { y: 2026, m: 12, d: 9 }; anything else -> null. */
export function parseKey(key) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(key || '').trim());
  if (!m) return null;
  return { y: +m[3], m: +m[1], d: +m[2] };
}

function utc({ y, m, d }) {
  return Date.UTC(y, m - 1, d);
}

/** Google Sheets date serial (days since 1899-12-30) -> { y, m, d }. */
function fromSerial(n) {
  const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * MS_DAY);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

/**
 * Row 5 cells from the first date column on, read with
 * valueRenderOption UNFORMATTED_VALUE -> one key per cell ('' for a blank).
 * A cell that isn't a date keeps its own text as its key. A repeated key gets
 * " (2)", " (3)"… so no column's notes are ever hidden behind another's.
 */
export function headerKeys(cells, today = new Date()) {
  const keys = [];
  const seen = new Map();
  let prev = null;
  for (const raw of cells) {
    let date = null;
    let key = '';
    if (typeof raw === 'number' && raw > 20000 && raw < 80000) {
      date = fromSerial(raw);
    } else {
      const s = String(raw ?? '').trim();
      const m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(s);
      if (m) {
        const mo = +m[1];
        const d = +m[2];
        if (m[3]) {
          date = { y: m[3].length === 2 ? 2000 + +m[3] : +m[3], m: mo, d };
        } else if (prev) {
          date = { y: prev.y, m: mo, d };
          // A big step back in time means the year turned over.
          if (utc(date) < utc(prev) - 90 * MS_DAY) date.y += 1;
        } else {
          // No earlier column to go by: the most recent such date not far in the future.
          date = { y: today.getFullYear(), m: mo, d };
          if (utc(date) > today.getTime() + 60 * MS_DAY) date.y -= 1;
        }
      } else {
        key = s;
      }
    }
    if (date) {
      key = keyOf(date.y, date.m, date.d);
      prev = date;
    }
    if (key) {
      const n = (seen.get(key) || 0) + 1;
      seen.set(key, n);
      if (n > 1) key = `${key} (${n})`;
    }
    keys.push(key);
  }
  return keys;
}

/** The first Wednesday at least a week after the given week. */
export function nextWednesday(key, today = new Date()) {
  const p = parseKey(key);
  const base = p ? new Date(utc(p)) : new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  const d = new Date(base.getTime() + 7 * MS_DAY);
  while (d.getUTCDay() !== 3) d.setTime(d.getTime() + MS_DAY);
  return keyOf(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** Local midnight of a week key, for "has this week started yet?". */
export function startOf(key) {
  const p = parseKey(key);
  return p ? new Date(p.y, p.m - 1, p.d) : null;
}

/**
 * What the tabs show: "12/9", with the year added ("12/9/25") for weeks
 * outside the newest week's year, so last December never looks like this one.
 */
export function weekLabel(key, newestKey) {
  const p = parseKey(key);
  if (!p) return key;
  const newest = parseKey(newestKey);
  if (newest && newest.y === p.y) return `${p.m}/${p.d}`;
  return `${p.m}/${p.d}/${String(p.y).slice(2)}`;
}

/**
 * A typed tab rename: "M/D" (year taken from the week being renamed, nudged
 * to the nearest) or "M/D/YYYY" -> key, or null if it isn't a date.
 */
export function renameKey(input, fromKey) {
  const s = String(input || '').trim();
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) return keyOf(+m[3], +m[1], +m[2]);
  m = /^(\d{1,2})\/(\d{1,2})$/.exec(s);
  if (!m) return null;
  const from = parseKey(fromKey) || { y: new Date().getFullYear(), m: +m[1], d: +m[2] };
  let best = null;
  for (const y of [from.y - 1, from.y, from.y + 1]) {
    const cand = { y, m: +m[1], d: +m[2] };
    const gap = Math.abs(utc(cand) - utc(from));
    if (!best || gap < best.gap) best = { gap, cand };
  }
  return keyOf(best.cand.y, best.cand.m, best.cand.d);
}

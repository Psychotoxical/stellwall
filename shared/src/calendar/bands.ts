/**
 * Finding the rows of a photographed duty plan, so a tap can snap a band to one table row.
 *
 * The apps measure, for every pixel row of the photo (scaled down), how dark it is on average
 * across the middle of the page: 0 is white, 1 is black. Printed table lines are dark rows that
 * stand out from the text around them. Positions here are fractions of the photo height (0 top, 1 bottom).
 */

export type Band = { top: number; bottom: number };

/** Centres of the table lines, as fractions of the height, top to bottom. */
export function tableLines(profile: readonly number[]): number[] {
  const n = profile.length;
  if (n < 10) return [];
  const sorted = [...profile].sort((a, b) => a - b);
  const median = sorted[Math.floor(n / 2)]!;
  const max = sorted[n - 1]!;
  const limit = Math.max(0.25, median + (max - median) * 0.5);
  if (max < limit) return [];
  const lines: number[] = [];
  let from = -1;
  for (let y = 0; y <= n; y++) {
    const dark = y < n && profile[y]! >= limit;
    if (dark && from < 0) from = y;
    if (!dark && from >= 0) {
      lines.push((from + y - 1) / 2 / (n - 1));
      from = -1;
    }
  }
  return lines;
}

const MIN_ROW = 0.004;
const MAX_ROW = 0.2;

/** The usual height of one table row, or a guess when no lines were found. */
export function rowHeight(lines: readonly number[]): number {
  const gaps = lines.slice(1).map((l, i) => l - lines[i]!).filter((g) => g >= MIN_ROW && g <= MAX_ROW).sort((a, b) => a - b);
  return gaps.length ? gaps[Math.floor(gaps.length / 2)]! : 0.03;
}

const clampBand = (top: number, h: number): Band => {
  const t = Math.min(Math.max(0, top), 1 - h);
  return { top: t, bottom: t + h };
};

/** The row a tap at height y falls in: from the line above to the line below, else a band of the usual height around it. */
export function rowAt(lines: readonly number[], y: number): Band {
  const above = [...lines].reverse().find((l) => l <= y);
  const below = lines.find((l) => l > y);
  if (above !== undefined && below !== undefined && below - above >= MIN_ROW && below - above <= MAX_ROW) return { top: above, bottom: below };
  const h = rowHeight(lines);
  return clampBand(y - h / 2, h);
}

/** The next row up (dir -1) or down (dir 1) from a band. */
export function stepRow(lines: readonly number[], band: Band, dir: -1 | 1): Band {
  const h = band.bottom - band.top;
  const mid = (band.top + band.bottom) / 2;
  const target = dir === 1 ? band.bottom + Math.min(h, rowHeight(lines)) / 2 : band.top - Math.min(h, rowHeight(lines)) / 2;
  if (target <= 0 || target >= 1) return band;
  const next = rowAt(lines, target);
  // No lines to snap to: move by one band height.
  if (Math.abs((next.top + next.bottom) / 2 - mid) < 1e-6) return clampBand(band.top + dir * h, h);
  return next;
}

/** A small shift up (dir -1) or down (dir 1), a fifth of the band, for photos whose lines were not found. */
export function nudge(band: Band, dir: -1 | 1): Band {
  const h = band.bottom - band.top;
  return clampBand(band.top + dir * h * 0.2, h);
}

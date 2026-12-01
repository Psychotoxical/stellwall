import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { nudge, rowAt, rowHeight, stepRow, tableLines } from "./bands.ts";

/** A plan 200 pixel rows high: light text everywhere, a dark two-pixel line every 20 rows from row 20 on. */
function plan(): number[] {
  return Array.from({ length: 200 }, (_, y) => (y >= 20 && y % 20 < 2 ? 0.7 : 0.08 + ((y * 37) % 7) / 100));
}
const at = (row: number) => row / 199;
const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 4);

describe("table rows on a duty plan photo", () => {
  it("finds the printed lines and not the text", () => {
    const lines = tableLines(plan());
    expect(lines).toHaveLength(9);
    close(lines[0]!, at(20.5));
    close(lines[8]!, at(180.5));
    close(rowHeight(lines), 20 / 199);
  });

  it("a tap snaps to the row between the line above and the line below", () => {
    const band = rowAt(tableLines(plan()), at(73));
    close(band.top, at(60.5));
    close(band.bottom, at(80.5));
  });

  it("the arrows go to the next row up or down", () => {
    const lines = tableLines(plan());
    const band = rowAt(lines, at(73));
    const down = stepRow(lines, band, 1);
    close(down.top, at(80.5));
    close(down.bottom, at(100.5));
    const up = stepRow(lines, band, -1);
    close(up.top, at(40.5));
  });

  it("without lines a tap gives a band of a guessed height, kept inside the photo", () => {
    const flat = Array.from({ length: 100 }, () => 0.1);
    expect(tableLines(flat)).toEqual([]);
    const band = rowAt([], 0.99);
    close(band.bottom, 1);
    close(band.bottom - band.top, 0.03);
    const moved = stepRow([], { top: 0.5, bottom: 0.53 }, 1);
    close(moved.top, 0.53);
    close(nudge({ top: 0.5, bottom: 0.55 }, -1).top, 0.49);
  });

  it("writes the same cases for the Android and iPhone tests", () => {
    const profile = plan();
    const lines = tableLines(profile);
    const band = rowAt(lines, at(73));
    const example = {
      profile,
      lines,
      tap: at(73),
      band,
      down: stepRow(lines, band, 1),
      up: stepRow(lines, band, -1),
      empty: rowAt([], 0.99),
      nudgedUp: nudge({ top: 0.5, bottom: 0.55 }, -1),
    };
    const file = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "contract", "bands.json");
    const text = JSON.stringify(example, null, 2) + "\n";
    if (process.env.UPDATE_CONTRACT || !existsSync(file)) writeFileSync(file, text);
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(JSON.parse(text));
  });
});

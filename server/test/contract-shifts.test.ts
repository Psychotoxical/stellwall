import { describe, it } from "vitest";
import { createTestApp } from "./helpers.ts";
import { as, setupFamily } from "./family.ts";
import { contract } from "./contract.ts";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe("contract: shift plan", () => {
  it("writes the shift examples the apps parse", async () => {
    const { app } = await createTestApp({
      now: () => new Date("2026-11-30T10:00:00Z"),
      shiftReader: async () => [
        { day: 1, start: "13:00", end: "16:00", code: null },
        { day: 2, start: null, end: null, code: "hq" },
        { day: 3, start: "10:00", end: "18:00", code: null },
      ],
    });
    const f = await setupFamily(app);
    const sam = as(app, f.sam.cookie);
    contract("shifts", await sam.get("/api/shifts?month=2026-12"));
    contract("shifts-saved", await sam.put("/api/shifts", { days: [{ date: "2026-12-01", code: "S2" }, { date: "2026-12-24", code: "u" }, { date: "2026-12-03", code: "dienst", start: "10:00", end: "18:00" }] }));
    contract("shifts-read", await sam.post("/api/shifts/read", { month: "2026-12", image: { data: PNG, type: "image/png" } }));
    const off = await createTestApp({ now: () => new Date("2026-11-30T10:00:00Z") });
    const g = await setupFamily(off.app);
    contract("shifts-read-off", await as(off.app, g.sam.cookie).post("/api/shifts/read", { month: "2026-12", image: { data: PNG, type: "image/png" } }));
  });
});

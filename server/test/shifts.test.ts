import { describe, expect, it } from "vitest";
import { createTestApp } from "./helpers.ts";
import { as, setupFamily } from "./family.ts";
import { matchShift, type ShiftReader } from "../src/calendar/shifts.ts";

async function start(reader?: ShiftReader) {
  const { app } = await createTestApp({ now: () => new Date("2026-11-30T10:00:00Z"), shiftReader: reader });
  const f = await setupFamily(app);
  return { app, f, sam: as(app, f.sam.cookie), alex: as(app, f.alex.cookie) };
}

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64").toString("base64");

describe("shift plan", () => {
  it("days tapped with a shift appear in everyone's calendar, timed or all day", async () => {
    const { f, sam, alex } = await start();
    const res = await sam.put("/api/shifts", { days: [{ date: "2026-12-01", code: "S2" }, { date: "2026-12-02", code: "F1" }, { date: "2026-12-24", code: "u" }] });
    expect(res.statusCode).toBe(200);
    expect(res.json().days).toEqual([
      { date: "2026-12-01", code: "S2" },
      { date: "2026-12-02", code: "F1" },
      { date: "2026-12-24", code: "u" },
    ]);
    const cal = (await alex.get("/api/calendar?from=2026-11-30T23:00:00.000Z&to=2026-12-31T23:00:00.000Z")).json() as { title: string; start: string; end: string; allDay: boolean; forWhom: string[] }[];
    const late = cal.find((e) => e.title === "Spätdienst")!;
    expect(late.start).toBe("2026-12-01T12:00:00.000Z");
    expect(late.end).toBe("2026-12-01T15:00:00.000Z");
    expect(late.forWhom).toEqual([f.sam.id]);
    expect(cal.find((e) => e.title === "Frühdienst")!.start).toBe("2026-12-02T05:00:00.000Z");
    expect(cal.find((e) => e.title === "Urlaub")!.allDay).toBe(true);
  });

  it("a night shift sits on the day it starts and ends the next morning, also at the end of a month", async () => {
    const { sam } = await start();
    await sam.put("/api/shifts", { days: [{ date: "2026-12-04", code: "N1" }, { date: "2026-12-05", code: "N1" }, { date: "2026-12-31", code: "N1" }] });
    expect((await sam.get("/api/shifts?month=2026-12")).json().days).toEqual([{ date: "2026-12-04", code: "N1" }, { date: "2026-12-05", code: "N1" }, { date: "2026-12-31", code: "N1" }]);
    expect((await sam.get("/api/shifts?month=2027-01")).json().days).toEqual([]);
    const cal = (await sam.get("/api/calendar?from=2026-11-30T23:00:00.000Z&to=2026-12-31T23:00:00.000Z")).json() as { title: string; start: string; end: string; allDay: boolean }[];
    expect(cal.find((e) => e.title === "Nachtdienst")).toMatchObject({ start: "2026-12-04T19:30:00.000Z", end: "2026-12-05T05:15:00.000Z", allDay: false });
  });

  it("a day tapped again gets the new shift, or none", async () => {
    const { sam } = await start();
    await sam.put("/api/shifts", { days: [{ date: "2026-12-01", code: "S2" }] });
    await sam.put("/api/shifts", { days: [{ date: "2026-12-01", code: "F3" }] });
    expect((await sam.get("/api/shifts?month=2026-12")).json().days).toEqual([{ date: "2026-12-01", code: "F3" }]);
    await sam.put("/api/shifts", { days: [{ date: "2026-12-01", code: null }] });
    expect((await sam.get("/api/shifts?month=2026-12")).json().days).toEqual([]);
  });

  it("each person has their own plan", async () => {
    const { sam, alex } = await start();
    await sam.put("/api/shifts", { days: [{ date: "2026-12-01", code: "S2" }] });
    expect((await alex.get("/api/shifts?month=2026-12")).json().days).toEqual([]);
    await alex.put("/api/shifts", { days: [{ date: "2026-12-01", code: null }] });
    expect((await sam.get("/api/shifts?month=2026-12")).json().days).toHaveLength(1);
  });

  it("someone else's plan can be filled in for them and sits with them", async () => {
    const { f, sam, alex } = await start();
    const res = await alex.put("/api/shifts", { memberId: f.sam.id, days: [{ date: "2026-12-01", code: "S2" }] });
    expect(res.statusCode).toBe(200);
    expect((await sam.get("/api/shifts?month=2026-12")).json().days).toEqual([{ date: "2026-12-01", code: "S2" }]);
    expect((await alex.get(`/api/shifts?month=2026-12&memberId=${f.sam.id}`)).json().days).toEqual([{ date: "2026-12-01", code: "S2" }]);
    expect((await alex.get("/api/shifts?month=2026-12")).json().days).toEqual([]);
    const cal = (await alex.get("/api/calendar?from=2026-11-30T23:00:00.000Z&to=2026-12-31T23:00:00.000Z")).json() as { title: string; forWhom: string[] }[];
    expect(cal.find((e) => e.title === "Spätdienst")!.forWhom).toEqual([f.sam.id]);
    // Her own change replaces the one filled in for her.
    await sam.put("/api/shifts", { days: [{ date: "2026-12-01", code: "F1" }] });
    expect((await alex.get(`/api/shifts?month=2026-12&memberId=${f.sam.id}`)).json().days).toEqual([{ date: "2026-12-01", code: "F1" }]);
    expect((await alex.put("/api/shifts", { memberId: "00000000-0000-4000-8000-000000000999", days: [{ date: "2026-12-01", code: "F1" }] })).statusCode).toBe(400);
  });

  it("a shift at other times is kept with its own times", async () => {
    const { sam } = await start();
    await sam.put("/api/shifts", { days: [{ date: "2026-12-03", code: "dienst", start: "10:00", end: "18:00" }] });
    expect((await sam.get("/api/shifts?month=2026-12")).json().days).toEqual([{ date: "2026-12-03", code: "dienst", start: "10:00", end: "18:00" }]);
  });

  it("lists the shift types and whether a photo can be read", async () => {
    const { sam } = await start();
    const r = (await sam.get("/api/shifts?month=2026-12")).json();
    expect(r.types.map((t: { code: string }) => t.code)).toContain("hq");
    expect(r.reader).toBe(false);
  });

  it("refuses unknown codes, bad dates and other times without both ends", async () => {
    const { sam } = await start();
    expect((await sam.put("/api/shifts", { days: [{ date: "2026-12-01", code: "xx" }] })).statusCode).toBe(400);
    expect((await sam.put("/api/shifts", { days: [{ date: "1.12.", code: "F1" }] })).statusCode).toBe(400);
    expect((await sam.put("/api/shifts", { days: [{ date: "2026-12-01", code: "dienst", start: "10:00" }] })).statusCode).toBe(400);
  });

  it("a photo of the row comes back as days to check, matched to the shift types", async () => {
    const seen: { month: string; days: number }[] = [];
    const { sam } = await start(async (img, month, days) => {
      seen.push({ month, days });
      expect(img.type).toBe("image/png");
      return [
        { day: 1, start: "13:00", end: "16:00", code: null },
        { day: 2, start: null, end: null, code: "hq" },
        { day: 3, start: null, end: null, code: "SB" },
        { day: 4, start: "06:00", end: "13:30", code: null },
        { day: 5, start: "10:00", end: "18:00", code: null },
        { day: 6, start: null, end: null, code: "fa" },
        { day: 7, start: null, end: null, code: "?" },
        { day: 40, start: "06:00", end: "13:00", code: null },
      ];
    });
    const res = await sam.post("/api/shifts/read", { month: "2026-12", image: { data: PNG, type: "image/png" } });
    expect(res.statusCode).toBe(200);
    expect(seen).toEqual([{ month: "2026-12", days: 31 }]);
    expect(res.json().days).toEqual([
      { date: "2026-12-01", code: "S2" },
      { date: "2026-12-02", code: "hq" },
      { date: "2026-12-03", code: "hq" },
      { date: "2026-12-04", code: "F2" },
      { date: "2026-12-05", code: "dienst", start: "10:00", end: "18:00" },
      { date: "2026-12-06", code: "fa" },
    ]);
    // Reading writes nothing; the person checks and saves.
    expect((await sam.get("/api/shifts?month=2026-12")).json().days).toEqual([]);
  });

  it("without a key the photo cannot be read", async () => {
    const { sam } = await start();
    expect((await sam.post("/api/shifts/read", { month: "2026-12", image: { data: PNG, type: "image/png" } })).statusCode).toBe(503);
  });
});

describe("matchShift", () => {
  it("knows the codes and times of the plan", () => {
    expect(matchShift({ start: "14:00", end: "21:00", code: null })).toEqual({ code: "S5" });
    expect(matchShift({ start: "20:30", end: "6:15", code: null })).toEqual({ code: "N1" });
    expect(matchShift({ start: null, end: null, code: " U " })).toEqual({ code: "u" });
    expect(matchShift({ start: "6:00", end: "13:00", code: null })).toEqual({ code: "F1" });
    expect(matchShift({ start: null, end: null, code: null })).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { createTestApp } from "./helpers.ts";
import { as, setupFamily } from "./family.ts";
import { sameBin, wasteTitle, WasteError, type Pickup, type WasteSource } from "../src/calendar/waste.ts";

const clock = (iso: string) => () => new Date(iso);

/** A district with two places; the second street is split by house numbers. */
function fakeSource(pickups: Pickup[]) {
  const calls = { pickups: 0 };
  const src: WasteSource & { pickupsNow: Pickup[]; down: boolean } = {
    pickupsNow: pickups,
    down: false,
    places: async () => [{ id: 1, name: "Beispielort" }, { id: 2, name: "Nachbarort" }],
    streets: async (placeId) =>
      placeId === 1
        ? [
            { id: 11, name: "Musterstraße", houses: [] },
            { id: 12, name: "Langer Weg", houses: [{ id: 121, name: "1-9" }, { id: 122, name: "10-20" }] },
          ]
        : [],
    fractions: async () => [
      { id: 1, name: "Restabfall 2 wö", color: "#c0c0c0" },
      { id: 3, name: "Bioabfall", color: "#8a4d09" },
      { id: 9, name: "Gelber Sack/Tonne", color: "#f5f73f" },
      { id: 11, name: "Altpapier", color: "#3f45f7" },
    ],
    pickups: async () => {
      calls.pickups++;
      if (src.down) throw new WasteError("waste_unreachable");
      return src.pickupsNow;
    },
  };
  return { src, calls };
}

const PICKUPS: Pickup[] = [
  { fractionId: 1, date: "2026-11-24" },
  { fractionId: 1, date: "2026-12-08" },
  { fractionId: 1, date: "2026-12-22" },
  { fractionId: 3, date: "2026-12-09" },
  { fractionId: 9, date: "2026-12-10" },
  { fractionId: 11, date: "2026-12-15" },
];

const calendar = async (a: ReturnType<typeof as>) =>
  (await a.get("/api/calendar?from=2026-12-01T00:00:00Z&to=2027-01-31T00:00:00Z")).json() as { id: string; title: string; date: string; allDay: boolean; forWhom: string[] }[];

describe("waste calendar names", () => {
  it("drops the rhythm from the bin's name", () => {
    expect(wasteTitle("Restabfall 2 wö")).toBe("Restabfall");
    expect(wasteTitle("Restabfall 60l 4 wö")).toBe("Restabfall 60l");
    expect(wasteTitle("Gelber Sack/Tonne")).toBe("Gelber Sack/Tonne");
  });
  it("knows an imported event of the same bin", () => {
    const rest = { id: 1, name: "Restabfall 2 wö", color: "" };
    const yellow = { id: 9, name: "Gelber Sack/Tonne", color: "" };
    expect(sameBin("Restabfall 2 wö", rest)).toBe(true);
    expect(sameBin("Restmüll", rest)).toBe(true);
    expect(sameBin("Gelbe Tonne", yellow)).toBe(true);
    expect(sameBin("Zahnarzt", rest)).toBe(false);
  });
});

describe("waste calendar", () => {
  it("offers places, streets and bins of the district", async () => {
    const { app } = await createTestApp({ now: clock("2026-12-04T10:00:00Z"), wasteSource: fakeSource(PICKUPS).src });
    const a = as(app, (await setupFamily(app)).alex.cookie);
    expect((await a.get("/api/waste")).json()).toEqual({ calendar: null });
    expect((await a.get("/api/waste/places")).json()).toHaveLength(2);
    expect((await a.get("/api/waste/places/1/streets")).json()[1]).toMatchObject({ name: "Langer Weg", houses: [{ id: 121, name: "1-9" }, { id: 122, name: "10-20" }] });
    expect((await a.get("/api/waste/fractions?street=11")).json()).toHaveLength(4);
    expect((await app.inject({ method: "GET", url: "/api/waste/places" })).statusCode).toBe(401);
  });

  it("shows the pickups ahead and the earlier imported ones it takes over", async () => {
    const { app } = await createTestApp({ now: clock("2026-12-04T10:00:00Z"), wasteSource: fakeSource(PICKUPS).src });
    const f = await setupFamily(app);
    const a = as(app, f.alex.cookie);
    await importOld(a);
    const r = await a.post("/api/waste/preview", { placeId: 1, streetId: 11, houseId: null, fractions: [1, 9, 11] });
    expect(r.statusCode).toBe(200);
    expect(r.json().groups).toEqual([
      { fraction: { id: 1, name: "Restabfall 2 wö", title: "Restabfall", color: "#c0c0c0" }, dates: ["2026-12-08", "2026-12-22"] },
      { fraction: { id: 9, name: "Gelber Sack/Tonne", title: "Gelber Sack/Tonne", color: "#f5f73f" }, dates: ["2026-12-10"] },
      { fraction: { id: 11, name: "Altpapier", title: "Altpapier", color: "#3f45f7" }, dates: ["2026-12-15"] },
    ]);
    expect(r.json().old.map((o: { title: string; date: string }) => [o.date, o.title])).toEqual([
      ["2026-12-08", "Restmüll"],
      ["2026-12-10", "Gelbe Tonne"],
    ]);
    // A street split by house numbers needs the house.
    expect((await a.post("/api/waste/preview", { placeId: 1, streetId: 12, houseId: null, fractions: [1] })).statusCode).toBe(400);
    expect((await a.post("/api/waste/preview", { placeId: 1, streetId: 12, houseId: 122, fractions: [1] })).statusCode).toBe(200);
    expect((await a.post("/api/waste/preview", { placeId: 2, streetId: 11, houseId: null, fractions: [1] })).statusCode).toBe(400);
  });

  it("shows a pickup the service lists twice only once", async () => {
    const fake = fakeSource([...PICKUPS, { fractionId: 11, date: "2026-12-15" }]);
    const { app } = await createTestApp({ now: clock("2026-12-04T10:00:00Z"), wasteSource: fake.src });
    const a = as(app, (await setupFamily(app)).alex.cookie);
    const r = await a.post("/api/waste/preview", { placeId: 1, streetId: 11, houseId: null, fractions: [11] });
    expect(r.json().groups[0].dates).toEqual(["2026-12-15"]);
  });

  it("sets it up for everyone with a reminder, replaces the old imports and leaves out what was taken out", async () => {
    const { app } = await createTestApp({ now: clock("2026-12-04T10:00:00Z"), wasteSource: fakeSource(PICKUPS).src });
    const f = await setupFamily(app);
    const a = as(app, f.alex.cookie);
    await importOld(a);
    const r = await a.put("/api/waste", { placeId: 1, streetId: 11, houseId: null, fractions: [1, 9, 11], skipped: ["11:2026-12-15"], forWhom: [], reminders: [1440], replaceOld: true });
    expect(r.statusCode).toBe(200);
    expect(r.json().calendar).toMatchObject({ place: "Beispielort", street: "Musterstraße", forWhom: [], reminders: [1440], count: 3, error: null });

    const kim = (await calendar(as(app, f.kim.cookie))).filter((e) => e.title !== "Zahnarzt");
    expect(kim.map((e) => [e.date, e.title, e.allDay])).toEqual([
      ["2026-12-08", "Restabfall", true],
      ["2026-12-10", "Gelber Sack/Tonne", true],
      ["2026-12-22", "Restabfall", true],
    ]);
    expect(kim[0]!.forWhom.sort()).toEqual([f.alex.id, f.sam.id, f.kim.id].sort());
    // The dentist stays, only the old pickups went.
    expect((await calendar(a)).some((e) => e.title === "Zahnarzt")).toBe(true);
    expect((await calendar(a)).filter((e) => e.title === "Restmüll" || e.title === "Gelbe Tonne")).toEqual([]);
  });

  it("changes who it is for and the reminder for all pickups ahead at once", async () => {
    const { app } = await createTestApp({ now: clock("2026-12-04T10:00:00Z"), wasteSource: fakeSource(PICKUPS).src });
    const f = await setupFamily(app);
    const a = as(app, f.alex.cookie);
    await a.put("/api/waste", { placeId: 1, streetId: 11, houseId: null, fractions: [1], forWhom: [], reminders: [] });
    const r = await as(app, f.sam.cookie).patch("/api/waste", { forWhom: [f.sam.id], reminders: [1440], fractions: [1, 3] });
    expect(r.statusCode).toBe(200);
    expect(r.json().calendar).toMatchObject({ forWhom: [f.sam.id], reminders: [1440], count: 3 });
    const sam = await calendar(as(app, f.sam.cookie));
    expect(sam.map((e) => [e.date, e.title])).toEqual([["2026-12-08", "Restabfall"], ["2026-12-09", "Bioabfall"], ["2026-12-22", "Restabfall"]]);
    expect(sam.every((e) => e.forWhom.join() === f.sam.id)).toBe(true);
    expect(await calendar(as(app, f.kim.cookie))).toEqual([]);
    expect((await a.patch("/api/waste", { forWhom: ["00000000-0000-4000-8000-000000000000"] })).statusCode).toBe(400);
  });

  it("takes new dates on the next fetch and drops those the district took back", async () => {
    const fake = fakeSource(PICKUPS);
    let now = new Date("2026-12-04T10:00:00Z");
    const { app } = await createTestApp({ now: () => now, wasteSource: fake.src });
    const f = await setupFamily(app);
    const a = as(app, f.alex.cookie);
    await a.put("/api/waste", { placeId: 1, streetId: 11, houseId: null, fractions: [1], forWhom: [], reminders: [] });
    fake.src.pickupsNow = [{ fractionId: 1, date: "2026-12-08" }, { fractionId: 1, date: "2027-01-05" }];
    now = new Date("2026-12-05T10:00:00Z");
    expect((await a.post("/api/waste/refresh")).json().calendar.count).toBe(2);
    expect((await calendar(a)).map((e) => e.date)).toEqual(["2026-12-08", "2027-01-05"]);

    fake.src.down = true;
    expect((await a.post("/api/waste/refresh")).statusCode).toBe(502);
    expect((await a.get("/api/waste")).json().calendar.error).toBe("waste_unreachable");
    expect((await calendar(a)).length).toBe(2);
  });

  it("removes the calendar and its pickups", async () => {
    const { app } = await createTestApp({ now: clock("2026-12-04T10:00:00Z"), wasteSource: fakeSource(PICKUPS).src });
    const f = await setupFamily(app);
    const a = as(app, f.alex.cookie);
    await a.put("/api/waste", { placeId: 1, streetId: 11, houseId: null, fractions: [1], forWhom: [], reminders: [] });
    expect((await a.del("/api/waste")).json()).toEqual({ ok: true });
    expect((await a.get("/api/waste")).json()).toEqual({ calendar: null });
    expect(await calendar(a)).toEqual([]);
  });
});

/** What a person had imported from the district's file by hand: two pickups and an unrelated event. */
async function importOld(a: ReturnType<typeof as>) {
  const ev = (uid: string, day: string, title: string) =>
    `BEGIN:VEVENT\r\nUID:${uid}\r\nDTSTART;VALUE=DATE:${day}\r\nDTEND;VALUE=DATE:${day.slice(0, 6)}${String(Number(day.slice(6)) + 1).padStart(2, "0")}\r\nSUMMARY:${title}\r\nEND:VEVENT\r\n`;
  const ics = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${ev("a", "20261208", "Restmüll")}${ev("b", "20261210", "Gelbe Tonne")}${ev("c", "20261208", "Zahnarzt")}END:VCALENDAR\r\n`;
  const pre = await a.post("/api/import/preview", { ics });
  expect(pre.statusCode).toBe(200);
  await a.post("/api/import/commit", { token: pre.json().token, from: "today", visibility: { everyone: true, memberIds: [] } });
}

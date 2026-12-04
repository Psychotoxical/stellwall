import { describe, expect, it } from "vitest";
import { createTestApp } from "./helpers.ts";
import { as, setupFamily } from "./family.ts";

const clock = (iso: string) => () => new Date(iso);
const URL_ = "/api/cook/gemuese-lasagne/2026-12-04";

describe("shared cooking view", () => {
  it("shares ticks between everyone cooking the same recipe that day, with who ticked", async () => {
    const { app } = await createTestApp({ now: clock("2026-12-04T10:00:00Z") });
    const f = await setupFamily(app);
    const a = as(app, f.alex.cookie);
    const s = as(app, f.sam.cookie);
    expect((await a.get(URL_)).json()).toEqual({ marks: [], with: [] });
    await a.put(URL_ + "/marks", { part: "i", idx: 0, on: true });
    const r = await s.put(URL_ + "/marks", { part: "s", idx: 2, on: true });
    expect(r.json().marks).toEqual([
      { part: "i", idx: 0, by: f.alex.id },
      { part: "s", idx: 2, by: f.sam.id },
    ]);
    // Ticking what is ticked keeps the first one; anyone may take a tick away.
    await s.put(URL_ + "/marks", { part: "i", idx: 0, on: true });
    expect((await a.get(URL_)).json().marks[0]).toEqual({ part: "i", idx: 0, by: f.alex.id });
    await s.put(URL_ + "/marks", { part: "i", idx: 0, on: false });
    expect((await a.get(URL_)).json().marks).toEqual([{ part: "s", idx: 2, by: f.sam.id }]);
    // Another day of the same recipe starts empty.
    expect((await a.get("/api/cook/gemuese-lasagne/2026-12-05")).json().marks).toEqual([]);
    expect((await a.del(URL_ + "/marks")).json().marks).toEqual([]);
  });

  it("knows who has the view open", async () => {
    const { app } = await createTestApp({ now: clock("2026-12-04T10:00:00Z") });
    const f = await setupFamily(app);
    const a = as(app, f.alex.cookie);
    await a.post(URL_ + "/here");
    expect((await as(app, f.sam.cookie).post(URL_ + "/here")).json().with.sort()).toEqual([f.alex.id, f.sam.id].sort());
    await a.del(URL_ + "/here");
    expect((await a.get(URL_)).json().with).toEqual([f.sam.id]);
  });

  it("refuses odd input and strangers", async () => {
    const { app } = await createTestApp({ now: clock("2026-12-04T10:00:00Z") });
    const a = as(app, (await setupFamily(app)).alex.cookie);
    expect((await a.get("/api/cook/Bad Slug/2026-12-04")).statusCode).toBe(400);
    expect((await a.put(URL_ + "/marks", { part: "x", idx: 0, on: true })).statusCode).toBe(400);
    expect((await app.inject({ method: "GET", url: URL_ })).statusCode).toBe(401);
  });
});

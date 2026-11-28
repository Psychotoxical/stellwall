import { describe, expect, it } from "vitest";
import { CATEGORIES } from "@stellwall/shared";
import { createTestApp } from "./helpers.ts";
import { as, setupFamily } from "./family.ts";

describe("order of the areas in a list", () => {
  it("starts in the usual order", async () => {
    const { app } = await createTestApp();
    const f = await setupFamily(app);
    const [l] = (await as(app, f.alex.cookie).get("/api/lists")).json();
    expect(l.categoryOrder).toEqual([...CATEGORIES]);
  });

  it("is kept per list and the same for everyone who sees it", async () => {
    const { app } = await createTestApp();
    const f = await setupFamily(app);
    const [l] = (await as(app, f.alex.cookie).get("/api/lists")).json();
    const order = ["Obst & Gemüse", "Backwaren", "Fleisch & Fisch", "Kühlregal", "Vorrat", "Tier", "Tiefkühl", "Getränke"];
    const res = await as(app, f.sam.cookie).patch("/api/lists/" + l.id, { categoryOrder: order });
    expect(res.statusCode).toBe(200);
    expect(res.json().categoryOrder.slice(0, order.length)).toEqual(order);
    expect(res.json().categoryOrder).toHaveLength(CATEGORIES.length);
    const [seen] = (await as(app, f.alex.cookie).get("/api/lists")).json();
    expect(seen.categoryOrder).toEqual(res.json().categoryOrder);
    const other = (await as(app, f.alex.cookie).post("/api/lists", { name: "Drogerie", visibility: { everyone: true, memberIds: [] } })).json();
    expect(other.categoryOrder).toEqual([...CATEGORIES]);
  });

  it("refuses unknown and doubled areas", async () => {
    const { app } = await createTestApp();
    const f = await setupFamily(app);
    const [l] = (await as(app, f.alex.cookie).get("/api/lists")).json();
    expect((await as(app, f.alex.cookie).patch("/api/lists/" + l.id, { categoryOrder: ["Gibt es nicht"] })).statusCode).toBe(400);
    expect((await as(app, f.alex.cookie).patch("/api/lists/" + l.id, { categoryOrder: ["Tier", "Tier"] })).statusCode).toBe(400);
  });
});

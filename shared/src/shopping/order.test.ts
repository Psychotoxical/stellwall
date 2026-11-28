import { describe, expect, it } from "vitest";
import { CATEGORIES } from "./categories.ts";
import { categoryOrder } from "./order.ts";

describe("categoryOrder", () => {
  it("is the usual order when a list has none", () => {
    expect(categoryOrder(null)).toEqual([...CATEGORIES]);
    expect(categoryOrder(undefined)).toEqual([...CATEGORIES]);
  });

  it("puts the saved areas first and the rest after them in the usual order", () => {
    const order = categoryOrder(["Getränke", "Obst & Gemüse"]);
    expect(order.slice(0, 3)).toEqual(["Getränke", "Obst & Gemüse", "Backwaren"]);
    expect(order).toHaveLength(CATEGORIES.length);
  });

  it("drops unknown and doubled names", () => {
    expect(categoryOrder(["Tier", "Gibt es nicht", "Tier"]).slice(0, 2)).toEqual(["Tier", "Obst & Gemüse"]);
  });
});

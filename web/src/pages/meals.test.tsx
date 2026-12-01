import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { alex, fakeApi, renderAt, sam } from "../test-utils.tsx";
import { de } from "../text/de.ts";
import { addDays, todayYmd, weekStart } from "../calendar-api.ts";

afterEach(() => vi.unstubAllGlobals());

const monday = weekStart(todayYmd());
const veg = { id: "11111111-1111-4111-8111-111111111111", slug: "gemuese-pfanne", name: "Gemüsepfanne" };
const recipe = {
  ...veg, servings: 4, hasImage: true, steps: ["Reis kochen.", "Gemüse anbraten."],
  ingredients: [{ quantity: 200, unit: "g", food: "Reis", note: "" }, { quantity: 1.5, unit: "EL", food: "Öl", note: "" }, { quantity: null, unit: null, food: "Salz", note: "" }],
};

function base(meals: unknown[] = [], more: Record<string, (b: unknown) => { status: number; body: unknown }> = {}) {
  return {
    "GET /api/me": () => ({ status: 200, body: alex }),
    "GET /api/members": () => ({ status: 200, body: [alex, sam] }),
    "GET /api/board": () => ({ status: 200, body: [] }),
    "GET /api/todos?*": () => ({ status: 200, body: [] }),
    "GET /api/calendar?*": () => ({ status: 200, body: [] }),
    "GET /api/meals?*": () => ({ status: 200, body: meals }),
    "GET /api/recipes?*": () => ({ status: 200, body: [{ ...veg, servings: 4, hasImage: true }] }),
    [`GET /api/recipes/${veg.slug}`]: () => ({ status: 200, body: recipe }),
    ...more,
  };
}

describe("meal plan page", () => {
  it("shows the week with what is planned for lunch", async () => {
    fakeApi(base([{ date: monday, recipe: veg, text: null, cookId: "s1", servings: 4, updatedBy: "a1" }, { date: addDays(monday, 1), recipe: null, text: "Pizza bestellen", cookId: null, servings: 4, updatedBy: "a1" }]));
    renderAt("/essen");
    expect(await screen.findByText("Gemüsepfanne")).toBeInTheDocument();
    expect(screen.getByText("Pizza bestellen")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: new RegExp(de.meals.nothing) }).length).toBe(5);
  });

  it("a meal goes to tomorrow from its sheet, and the note puts it back", async () => {
    const tue = addDays(monday, 1);
    const moved = { swapped: false, meals: [{ date: tue, recipe: null, text: "Reste", cookId: null, servings: 2, updatedBy: "a1" }] };
    const calls = fakeApi(base([{ date: monday, recipe: null, text: "Reste", cookId: null, servings: 2, updatedBy: "a1" }], { "POST /api/meals/move": () => ({ status: 200, body: moved }) }));
    renderAt("/essen");
    fireEvent.click(await screen.findByRole("button", { name: /Reste/ }));
    fireEvent.click(await screen.findByRole("button", { name: de.meals.tomorrow }));
    await waitFor(() => expect(calls.find((c) => c.key === "POST /api/meals/move")?.body).toEqual({ from: monday, to: tue }));
    fireEvent.click(await screen.findByRole("button", { name: de.meals.undo }));
    await waitFor(() => expect(calls.filter((c) => c.key === "POST /api/meals/move").map((c) => c.body)).toEqual([{ from: monday, to: tue }, { from: tue, to: monday }]));
  });

  it("a meal is dragged onto another day with the mouse", async () => {
    const wed = addDays(monday, 2);
    const calls = fakeApi(base([{ date: monday, recipe: veg, text: null, cookId: null, servings: 4, updatedBy: "a1" }], { "POST /api/meals/move": () => ({ status: 200, body: { swapped: false, meals: [{ date: wed, recipe: veg, text: null, cookId: null, servings: 4, updatedBy: "a1" }] } }) }));
    renderAt("/essen");
    const row = (await screen.findByText("Gemüsepfanne")).closest("li")!;
    const target = document.querySelector(`li[data-drop="${wed}"]`)!;
    document.elementFromPoint = vi.fn(() => target);
    fireEvent.pointerDown(row, { button: 0, pointerType: "mouse", clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 10, clientY: 60 });
    fireEvent.pointerMove(window, { clientX: 10, clientY: 140 });
    expect(target).toHaveClass("is-target");
    fireEvent.pointerUp(window, { clientX: 10, clientY: 140 });
    await waitFor(() => expect(calls.find((c) => c.key === "POST /api/meals/move")?.body).toEqual({ from: monday, to: wed }));
    expect(await screen.findByText(/Gemüsepfanne jetzt am/)).toBeInTheDocument();
    // A tap after the drag opens a day again.
    await new Promise((r) => setTimeout(r, 450));
    fireEvent.click(within(row).getAllByRole("button")[0]!);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("a free text can be planned", async () => {
    const calls = fakeApi(base([], { "PUT /api/meals/*": () => ({ status: 200, body: {} }), [`PUT /api/meals/${monday}`]: (b) => ({ status: 200, body: b }) }));
    renderAt("/essen");
    fireEvent.click((await screen.findAllByRole("button", { name: new RegExp(de.meals.nothing) }))[0]!);
    fireEvent.click(await screen.findByRole("button", { name: de.meals.modes.text }));
    fireEvent.change(screen.getByLabelText(de.meals.text), { target: { value: "Reste" } });
    fireEvent.click(screen.getByRole("button", { name: de.members.save }));
    await waitFor(() => expect(calls.find((c) => c.key === `PUT /api/meals/${monday}`)?.body).toEqual({ text: "Reste", recipe: null, cookId: null, servings: 4 }));
  });

  it("a recipe from Mealie can be picked", async () => {
    const calls = fakeApi(base([], { [`PUT /api/meals/${monday}`]: (b) => ({ status: 200, body: b }) }));
    renderAt("/essen");
    fireEvent.click((await screen.findAllByRole("button", { name: new RegExp(de.meals.nothing) }))[0]!);
    fireEvent.change(await screen.findByLabelText(de.meals.search), { target: { value: "pfanne" } });
    fireEvent.click(await screen.findByRole("button", { name: /Gemüsepfanne/ }));
    await waitFor(() => expect(calls.find((c) => c.key === `PUT /api/meals/${monday}`)?.body).toEqual({ recipe: veg, text: null, cookId: null, servings: 4 }));
    await waitFor(() => expect(screen.queryByLabelText(de.meals.search)).toBeNull());
  });

  it("a tap on a recipe keeps the servings set before", async () => {
    const calls = fakeApi(base([], { [`PUT /api/meals/${monday}`]: (b) => ({ status: 200, body: b }) }));
    renderAt("/essen");
    fireEvent.click((await screen.findAllByRole("button", { name: new RegExp(de.meals.nothing) }))[0]!);
    fireEvent.click(await screen.findByRole("button", { name: de.meals.fewer }));
    fireEvent.change(await screen.findByLabelText(de.meals.search), { target: { value: "pfanne" } });
    fireEvent.click(await screen.findByRole("button", { name: /Gemüsepfanne/ }));
    await waitFor(() => expect(calls.find((c) => c.key === `PUT /api/meals/${monday}`)?.body).toEqual({ recipe: veg, text: null, cookId: null, servings: 3 }));
  });

  it("without Mealie the page says so and free text still works", async () => {
    fakeApi(base([], { "GET /api/recipes?*": () => ({ status: 409, body: { error: "mealie_not_configured" } }) }));
    renderAt("/essen");
    fireEvent.click((await screen.findAllByRole("button", { name: new RegExp(de.meals.nothing) }))[0]!);
    expect(await screen.findByText(de.meals.errors.mealie_not_configured!)).toBeInTheDocument();
    expect(screen.getByLabelText(de.meals.text)).toBeInTheDocument();
  });
});

describe("recipe view", () => {
  it("recalculates the ingredients for other servings", async () => {
    fakeApi(base());
    renderAt(`/essen/rezept/${veg.slug}?portionen=4`);
    expect(await screen.findByText("200 g")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: de.meals.fewer }));
    fireEvent.click(screen.getByRole("button", { name: de.meals.fewer }));
    expect(await screen.findByText("100 g")).toBeInTheDocument();
    expect(screen.getByText("¾ EL")).toBeInTheDocument();
    expect(screen.getByText("Gemüse anbraten.")).toBeInTheDocument();
  });
});

describe("shopping for the week", () => {
  it("special things are ticked, pantry things are asked about", async () => {
    const calls = fakeApi(base([{ date: monday, recipe: veg, text: null, cookId: null, servings: 4, updatedBy: "a1" }], {
      "POST /api/meals/shopping/preview": () => ({ status: 200, body: { listId: "l1", listName: "Wocheneinkauf", missing: [], special: [{ food: "Paprika", quantity: "2×", display: "2" }], pantry: [{ food: "Salz", quantity: "", display: "" }] } }),
      "POST /api/meals/shopping/commit": (b) => ({ status: 200, body: { added: (b as { lines: unknown[] }).lines.length, listId: "l1", listName: "Wocheneinkauf" } }),
    }));
    renderAt("/essen");
    fireEvent.click(await screen.findByRole("button", { name: de.meals.shopWeek }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByRole("checkbox", { name: /Paprika/ })).toBeChecked();
    expect(within(dialog).getByRole("checkbox", { name: /Salz/ })).not.toBeChecked();
    fireEvent.click(within(dialog).getByRole("button", { name: de.meals.putOn(1, "Wocheneinkauf") }));
    await waitFor(() => expect(calls.find((c) => c.key === "POST /api/meals/shopping/commit")?.body).toEqual({ lines: [{ food: "Paprika", quantity: "2×" }] }));
    expect(await screen.findByText(de.meals.done(1, "Wocheneinkauf"))).toBeInTheDocument();
  });
});

describe("review fixes", () => {
  it("with Mealie down, a recipe day keeps its recipe when only the cook changes", async () => {
    const calls = fakeApi(base([{ date: monday, recipe: veg, text: null, cookId: null, servings: 4, updatedBy: "a1" }], {
      "GET /api/recipes?*": () => ({ status: 502, body: { error: "mealie_unreachable" } }),
      [`PUT /api/meals/${monday}`]: (b) => ({ status: 200, body: b }),
    }));
    renderAt("/essen");
    fireEvent.click(await screen.findByRole("button", { name: /Gemüsepfanne/ }));
    fireEvent.change(await screen.findByLabelText(de.meals.cook), { target: { value: "s1" } });
    fireEvent.click(screen.getByRole("button", { name: de.members.save }));
    await waitFor(() => expect(calls.find((c) => c.key === `PUT /api/meals/${monday}`)?.body).toEqual({ recipe: veg, text: null, cookId: "s1", servings: 4 }));
  });

  it("the same food in two units has two separate ticks", async () => {
    const calls = fakeApi(base([], {
      "POST /api/meals/shopping/preview": () => ({ status: 200, body: { listId: "l1", listName: "Liste", missing: [], pantry: [], special: [{ food: "Mehl", quantity: "300 g", display: "300 g" }, { food: "Mehl", quantity: "2 EL", display: "2 EL" }] } }),
      "POST /api/meals/shopping/commit": (b) => ({ status: 200, body: { added: (b as { lines: unknown[] }).lines.length, listId: "l1", listName: "Liste" } }),
    }));
    renderAt("/essen");
    fireEvent.click(await screen.findByRole("button", { name: de.meals.shopWeek }));
    const boxes = await within(await screen.findByRole("dialog")).findAllByRole("checkbox", { name: /Mehl/ });
    fireEvent.click(boxes[0]!);
    expect(boxes[1]).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: de.meals.putOn(1, "Liste") }));
    await waitFor(() => expect(calls.find((c) => c.key === "POST /api/meals/shopping/commit")?.body).toEqual({ lines: [{ food: "Mehl", quantity: "2 EL" }] }));
  });

  it("the recipe page shops for the servings set on it", async () => {
    const calls = fakeApi(base([], { "POST /api/meals/shopping/preview": () => ({ status: 200, body: { listId: "l1", listName: "Liste", missing: [], pantry: [], special: [] } }) }));
    renderAt(`/essen/rezept/${veg.slug}?portionen=4&tag=${monday}`);
    fireEvent.click(await screen.findByRole("button", { name: de.meals.more }));
    fireEvent.click(screen.getByRole("button", { name: de.meals.more }));
    fireEvent.click(screen.getByRole("button", { name: de.meals.shopRecipe }));
    await waitFor(() => expect(calls.find((c) => c.key === "POST /api/meals/shopping/preview")?.body).toEqual({ dates: [monday], servings: 6 }));
  });
});

describe("recipe book", () => {
  const preview = { listId: "l1", listName: "Wocheneinkauf", special: [{ food: "Paprika", quantity: "1×", display: "" }], pantry: [{ food: "Reis", quantity: "200 g", display: "200 g" }], missing: [] };

  it("lists every recipe and opens one without a planned day", async () => {
    fakeApi(base());
    renderAt("/essen");
    fireEvent.click(await screen.findByRole("link", { name: de.meals.recipes }));
    fireEvent.click(await screen.findByRole("link", { name: /Gemüsepfanne/ }));
    expect(await screen.findByRole("heading", { name: "Gemüsepfanne" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: de.meals.shopRecipe })).toBeInTheDocument();
  });

  it("filters the book by category, fullest first, and finds recipes in none", async () => {
    const haupt = { id: "c1", slug: "hauptgericht", name: "Hauptgericht" };
    const backen = { id: "c2", slug: "backen", name: "Backen" };
    fakeApi(base([], {
      "GET /api/recipes?*": () => ({ status: 200, body: [
        { ...veg, servings: 4, hasImage: false, categories: [haupt] },
        { id: "r2", slug: "pfannkuchen", name: "Pfannkuchen", servings: 2, hasImage: false, categories: [backen, haupt] },
        { id: "r3", slug: "brot", name: "Brot", servings: 1, hasImage: false, categories: [] },
      ] }),
    }));
    renderAt("/essen/rezepte");
    const group = await screen.findByRole("group", { name: de.meals.categoryFilter });
    expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual(["Hauptgericht", "Backen", de.meals.noCategory]);
    fireEvent.click(within(group).getByRole("button", { name: "Backen" }));
    fireEvent.click(within(group).getByRole("button", { name: "Hauptgericht" }));
    expect(screen.getAllByRole("link", { name: /Pfannkuchen|Gemüsepfanne|Brot/ }).map((l) => l.textContent)).toEqual(["Pfannkuchen"]);
    fireEvent.click(within(group).getByRole("button", { name: de.meals.noCategory }));
    expect(screen.getAllByRole("link", { name: /Pfannkuchen|Gemüsepfanne|Brot/ }).map((l) => l.textContent)).toEqual(["Brot"]);
  });

  it("changes a recipe's categories from its page", async () => {
    const cats = [{ id: "c1", slug: "hauptgericht", name: "Hauptgericht" }, { id: "c3", slug: "indisch", name: "Indisch" }];
    const calls = fakeApi(base([], {
      [`GET /api/recipes/${veg.slug}`]: () => ({ status: 200, body: { ...recipe, categories: [cats[0]] } }),
      "GET /api/recipe-categories": () => ({ status: 200, body: cats }),
      [`PUT /api/recipes/${veg.slug}/categories`]: () => ({ status: 200, body: { ...recipe, categories: cats } }),
    }));
    renderAt(`/essen/rezept/${veg.slug}`);
    fireEvent.click(await screen.findByRole("button", { name: de.meals.categories }));
    const group = await screen.findByRole("group", { name: de.meals.categoriesTitle });
    expect(await within(group).findByRole("button", { name: "Hauptgericht" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(group).getByRole("button", { name: "Indisch" }));
    fireEvent.click(screen.getByRole("button", { name: de.members.save }));
    await waitFor(() => expect(calls.find((c) => c.key === `PUT /api/recipes/${veg.slug}/categories`)?.body).toEqual({ ids: ["c1", "c3"] }));
    expect(await screen.findByText("Hauptgericht, Indisch")).toBeInTheDocument();
  });

  it("shows bold in a step as bold, without the stars", async () => {
    fakeApi(base([], { [`GET /api/recipes/${veg.slug}`]: () => ({ status: 200, body: { ...recipe, steps: ["Mit **250 g Butter** verrühren."] } }) }));
    renderAt(`/essen/rezept/${veg.slug}`);
    const strong = await screen.findByText("250 g Butter");
    expect(strong.tagName).toBe("STRONG");
    expect(screen.queryByText(/\*\*/)).toBeNull();
  });

  it("shops for the recipe itself, at the servings set", async () => {
    const calls = fakeApi(base([], { "POST /api/meals/shopping/preview": () => ({ status: 200, body: preview }) }));
    renderAt(`/essen/rezept/${veg.slug}`);
    fireEvent.click(await screen.findByRole("button", { name: de.meals.shopRecipe }));
    await waitFor(() => expect(calls.find((c) => c.key === "POST /api/meals/shopping/preview")?.body).toEqual({ recipe: { slug: veg.slug, servings: 4 } }));
  });

  it("a recipe goes on a chosen day", async () => {
    const calls = fakeApi(base([], { "PUT /api/meals/2026-12-05": (b) => ({ status: 200, body: b }) }));
    renderAt(`/essen/rezept/${veg.slug}`);
    fireEvent.click(await screen.findByRole("button", { name: de.meals.planRecipe }));
    const box = await screen.findByRole("dialog", { name: de.meals.planRecipe });
    fireEvent.change(within(box).getByLabelText(de.meals.planFor), { target: { value: "2026-12-05" } });
    fireEvent.click(within(box).getByRole("button", { name: de.meals.planRecipe }));
    await waitFor(() => expect(calls.find((c) => c.key === "PUT /api/meals/2026-12-05")?.body).toEqual({ recipe: veg, text: null, cookId: null, servings: 4 }));
    expect(await screen.findByText(/eingeplant/)).toBeInTheDocument();
  });

  it("a baking sheet without servings keeps its amounts as written", async () => {
    fakeApi(base([], { [`GET /api/recipes/${veg.slug}`]: () => ({ status: 200, body: { ...recipe, servingsKnown: false } }) }));
    renderAt(`/essen/rezept/${veg.slug}`);
    expect(await screen.findByText(de.meals.asWritten)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /mehr|weniger/i })).toBeNull();
  });

  it("a recipe added from a link opens right after Mealie made it", async () => {
    const calls = fakeApi(base([], {
      "POST /api/recipes/import": () => ({ status: 201, body: { ...veg, servings: 4, servingsKnown: true, hasImage: false } }),
    }));
    renderAt("/essen/rezepte");
    fireEvent.click(await screen.findByRole("button", { name: de.meals.addRecipe }));
    const box = await screen.findByRole("dialog", { name: de.meals.addRecipe });
    fireEvent.click(within(box).getByRole("button", { name: de.meals.addWays.link }));
    fireEvent.change(within(box).getByLabelText(de.meals.link), { target: { value: "https://example.com/rezept" } });
    fireEvent.click(within(box).getByRole("button", { name: de.meals.importButton }));
    await waitFor(() => expect(calls.find((c) => c.key === "POST /api/recipes/import")?.body).toEqual({ url: "https://example.com/rezept" }));
    expect(await screen.findByRole("heading", { name: "Gemüsepfanne" })).toBeInTheDocument();
  });

  it("says plainly when Mealie could not make a recipe", async () => {
    fakeApi(base([], { "POST /api/recipes/import": () => ({ status: 422, body: { error: "mealie_import_failed" } }) }));
    renderAt("/essen/rezepte");
    fireEvent.click(await screen.findByRole("button", { name: de.meals.addRecipe }));
    const box = await screen.findByRole("dialog", { name: de.meals.addRecipe });
    fireEvent.click(within(box).getByRole("button", { name: de.meals.addWays.text }));
    fireEvent.change(within(box).getByLabelText(de.meals.recipeText), { target: { value: "Brot backen" } });
    fireEvent.click(within(box).getByRole("button", { name: de.meals.importButton }));
    expect(await within(box).findByText(de.meals.errors.mealie_import_failed!)).toBeInTheDocument();
  });
});

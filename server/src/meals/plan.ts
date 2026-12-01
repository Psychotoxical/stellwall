import type { FastifyInstance } from "fastify";
import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { formatAmount, isPantry, itemKey, mergeIngredients, scaleIngredient, shoppingQuantity, type Ingredient } from "@stellwall/shared";
import type { Db } from "../db/client.ts";
import { lists, mealPlan, members, pantryStaples, settings } from "../db/schema.ts";
import { requireMember } from "../auth/guard.ts";
import { findVisibleList } from "../shopping/visibility.ts";
import { addToList } from "../shopping/items.ts";
import type { Notifier } from "../shopping/notify.ts";
import { MealieError, type Mealie } from "./mealie.ts";

const MEAL_LIST_NAME = "Wocheneinkauf";
const dateSchema = z.iso.date();
const recipeRef = z.object({ id: z.string().regex(/^[0-9a-f-]{8,64}$/), slug: z.string().regex(/^[a-z0-9-]{1,200}$/), name: z.string().trim().min(1).max(200) });
const mealBody = z
  .object({ recipe: recipeRef.nullable().optional(), text: z.string().trim().max(120).nullable().optional(), cookId: z.uuid().nullable(), servings: z.number().int().min(1).max(50) })
  .refine((b) => !!b.recipe !== !!b.text, "recipe or text");
// The planned days, or one recipe from the recipe book at the servings asked for.
const previewBody = z.union([
  z.object({ dates: z.array(dateSchema).min(1).max(14), servings: z.number().int().min(1).max(50).optional() }).strict(),
  z.object({ recipe: z.object({ slug: z.string().regex(/^[a-z0-9-]{1,200}$/), servings: z.number().int().min(1).max(50) }) }).strict(),
]);
const commitBody = z.object({ lines: z.array(z.object({ food: z.string().trim().min(1).max(80), quantity: z.string().trim().max(30) })).min(1).max(200) });
const pantryBody = z.object({ name: z.string().trim().min(1).max(80), variants: z.array(z.string().trim().min(1).max(80)).max(20).default([]) });
const idParam = z.object({ id: z.uuid() });
const DAY = 86_400_000;
const addDays = (d: string, n: number) => new Date(new Date(d + "T00:00:00Z").getTime() + n * DAY).toISOString().slice(0, 10);

type Line = { food: string; quantity: string; display: string };
const lineOf = (i: Ingredient): Line => ({ food: i.food, quantity: shoppingQuantity(i), display: [i.quantity === null ? "" : formatAmount(i.quantity), i.unit ?? ""].filter(Boolean).join(" ") });

function dto(m: typeof mealPlan.$inferSelect) {
  return {
    date: m.date,
    recipe: m.recipeSlug ? { id: m.recipeId!, slug: m.recipeSlug, name: m.recipeName! } : null,
    text: m.text,
    cookId: m.cookId,
    servings: m.servings,
    updatedBy: m.updatedBy,
  };
}

export async function mealRoutes(app: FastifyInstance, opts: { db: Db; now: () => Date; mealie: Mealie; notify: Notifier }) {
  const { db, now, mealie, notify } = opts;

  /** The fixed list for meal shopping; a family list is made when none is chosen or the chosen one was deleted. */
  async function mealList(me: string) {
    let id = (await db.select().from(settings).where(eq(settings.key, "meal_list_id")))[0]?.value;
    if (!id || !(await db.select({ id: lists.id }).from(lists).where(eq(lists.id, id))).length) {
      id = await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('meal_list_id'))`);
        const cur = (await tx.select().from(settings).where(eq(settings.key, "meal_list_id")))[0]?.value;
        if (cur && (await tx.select({ id: lists.id }).from(lists).where(eq(lists.id, cur))).length) return cur;
        const [l] = await tx.insert(lists).values({ name: MEAL_LIST_NAME, everyone: true, createdBy: me, createdAt: now() }).returning();
        await tx
          .insert(settings)
          .values({ key: "meal_list_id", value: l!.id, updatedAt: now() })
          .onConflictDoUpdate({ target: settings.key, set: { value: l!.id, updatedAt: now() } });
        return l!.id;
      });
      notify.lists();
    }
    const l = await findVisibleList(db, id, me);
    if (!l) return { error: "meal_list_hidden" as const };
    return { list: l };
  }

  app.get("/api/meals", { preHandler: requireMember }, async (req, reply) => {
    const q = z.object({ week: dateSchema }).safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: "invalid_input" });
    const rows = await db.select().from(mealPlan).where(and(gte(mealPlan.date, q.data.week), lt(mealPlan.date, addDays(q.data.week, 7))));
    return rows.sort((a, b) => a.date.localeCompare(b.date)).map(dto);
  });

  app.put("/api/meals/:date", { preHandler: requireMember }, async (req, reply) => {
    const p = z.object({ date: dateSchema }).safeParse(req.params);
    const b = mealBody.safeParse(req.body);
    if (!p.success || !b.success) return reply.code(400).send({ error: "invalid_input" });
    if (b.data.cookId && !(await db.select({ id: members.id }).from(members).where(eq(members.id, b.data.cookId))).length) return reply.code(400).send({ error: "invalid_input" });
    const values = {
      recipeId: b.data.recipe?.id ?? null,
      recipeSlug: b.data.recipe?.slug ?? null,
      recipeName: b.data.recipe?.name ?? null,
      text: b.data.recipe ? null : b.data.text!,
      cookId: b.data.cookId,
      servings: b.data.servings,
      updatedBy: req.member!.id,
      updatedAt: now(),
    };
    const before = (await db.select({ cookId: mealPlan.cookId }).from(mealPlan).where(eq(mealPlan.date, p.data.date)))[0];
    const [row] = await db.insert(mealPlan).values({ date: p.data.date, ...values }).onConflictDoUpdate({ target: mealPlan.date, set: values }).returning();
    notify.meals();
    if (b.data.cookId && b.data.cookId !== before?.cookId) notify.cook(p.data.date, b.data.cookId, req.member!);
    return dto(row!);
  });

  // A meal to another day: onto a free day it moves, onto a planned day the two swap places. Cook and servings go with it.
  app.post("/api/meals/move", { preHandler: requireMember }, async (req, reply) => {
    const b = z.object({ from: dateSchema, to: dateSchema }).refine((x) => x.from !== x.to).safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "invalid_input" });
    const { from, to } = b.data;
    const result = await db.transaction(async (tx) => {
      const rows = await tx.select().from(mealPlan).where(inArray(mealPlan.date, [from, to])).for("update");
      const a = rows.find((r) => r.date === from);
      const other = rows.find((r) => r.date === to);
      if (!a) return null;
      await tx.delete(mealPlan).where(inArray(mealPlan.date, [from, to]));
      const stamp = { updatedBy: req.member!.id, updatedAt: now() };
      const moved = [{ ...a, ...stamp, date: to }, ...(other ? [{ ...other, ...stamp, date: from }] : [])];
      const out = await tx.insert(mealPlan).values(moved).returning();
      return { swapped: !!other, meals: out.sort((x, y) => x.date.localeCompare(y.date)).map(dto) };
    });
    if (!result) return reply.code(404).send({ error: "not_found" });
    notify.meals();
    return result;
  });

  app.delete("/api/meals/:date", { preHandler: requireMember }, async (req, reply) => {
    const p = z.object({ date: dateSchema }).safeParse(req.params);
    if (!p.success) return reply.code(400).send({ error: "invalid_input" });
    await db.delete(mealPlan).where(eq(mealPlan.date, p.data.date));
    notify.meals();
    return { ok: true };
  });

  app.post("/api/meals/shopping/preview", { preHandler: requireMember }, async (req, reply) => {
    const b = previewBody.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "invalid_input" });
    const target = await mealList(req.member!.id);
    if ("error" in target) return reply.code(409).send({ error: target.error });
    const all: Ingredient[] = [];
    const missing: string[] = [];
    if ("recipe" in b.data) {
      const asked = b.data.recipe;
      try {
        const r = await mealie.recipe(asked.slug);
        all.push(...r.ingredients.map((i) => scaleIngredient(i, asked.servings / r.servings)));
      } catch (e) {
        if (e instanceof MealieError) return reply.code(e.code === "not_found" ? 404 : 502).send({ error: e.code });
        throw e;
      }
    }
    const meals = "dates" in b.data ? await db.select().from(mealPlan).where(inArray(mealPlan.date, b.data.dates)) : [];
    meals.sort((a, c) => a.date.localeCompare(c.date));
    const dates = "dates" in b.data ? b.data.dates : [];
    const askedServings = "dates" in b.data ? b.data.servings : undefined;
    for (const m of meals) {
      if (!m.recipeSlug) continue;
      try {
        const r = await mealie.recipe(m.recipeSlug);
        // The recipe page may shop for other servings than planned; that only applies to its one day.
        const servings = askedServings && dates.length === 1 ? askedServings : m.servings;
        all.push(...r.ingredients.map((i) => scaleIngredient(i, servings / r.servings)));
      } catch (e) {
        if (e instanceof MealieError && e.code !== "not_found") return reply.code(502).send({ error: e.code });
        missing.push(m.recipeName ?? m.recipeSlug);
      }
    }
    const staples = await db.select().from(pantryStaples);
    const merged = mergeIngredients(all);
    return {
      listId: target.list.id,
      listName: target.list.name,
      special: merged.filter((i) => !isPantry(i.food, staples)).map(lineOf),
      pantry: merged.filter((i) => isPantry(i.food, staples)).map(lineOf),
      missing,
    };
  });

  app.post("/api/meals/shopping/commit", { preHandler: requireMember }, async (req, reply) => {
    const b = commitBody.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "invalid_input" });
    const me = req.member!.id;
    const target = await mealList(me);
    if ("error" in target) return reply.code(409).send({ error: target.error });
    await db.transaction(async (tx) => {
      for (const l of b.data.lines) await addToList(tx, { listId: target.list.id, name: l.food, quantity: l.quantity, me, at: now() });
    });
    notify.list(target.list.id);
    notify.itemsAdded(target.list.id, req.member!, b.data.lines.length);
    return { added: b.data.lines.length, listId: target.list.id, listName: target.list.name };
  });

  app.get("/api/pantry", { preHandler: requireMember }, async () => {
    const rows = await db.select().from(pantryStaples);
    return rows.sort((a, b) => a.name.localeCompare(b.name, "de")).map((r) => ({ id: r.id, name: r.name, variants: r.variants }));
  });

  app.post("/api/pantry", { preHandler: requireMember }, async (req, reply) => {
    const b = pantryBody.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "invalid_input" });
    const all = await db.select({ name: pantryStaples.name }).from(pantryStaples);
    if (all.some((s) => itemKey(s.name) === itemKey(b.data.name))) return reply.code(409).send({ error: "exists" });
    const [row] = await db.insert(pantryStaples).values({ name: b.data.name, variants: b.data.variants }).returning();
    return { id: row!.id, name: row!.name, variants: row!.variants };
  });

  app.delete("/api/pantry/:id", { preHandler: requireMember }, async (req, reply) => {
    const p = idParam.safeParse(req.params);
    if (!p.success) return reply.code(404).send({ error: "not_found" });
    await db.delete(pantryStaples).where(eq(pantryStaples.id, p.data.id));
    return { ok: true };
  });
}

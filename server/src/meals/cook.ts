import type { FastifyInstance } from "fastify";
import { and, eq, lt } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client.ts";
import { cookMarks } from "../db/schema.ts";
import { requireMember } from "../auth/guard.ts";

const DAY = 86_400_000;
/** A cooking view that has not said "still here" for this long has been closed. */
const HERE_MS = 45_000;
/** Ticks of days long past are of no use any more. */
const KEEP_DAYS = 7;

const target = z.object({ slug: z.string().regex(/^[a-z0-9-]{1,200}$/), day: z.iso.date() });
const markBody = z.object({ part: z.enum(["i", "s"]), idx: z.number().int().min(0).max(500), on: z.boolean() });

export type CookLive = { cooking(slug: string, day: string): void };

/**
 * The ticks of the cooking view, shared by everyone who cooks the same recipe on the same day,
 * and who has the view open right now. Who is there lives in memory only.
 */
export async function cookRoutes(app: FastifyInstance, opts: { db: Db; now: () => Date; live: CookLive }) {
  const { db, now, live } = opts;
  const here = new Map<string, Map<string, number>>();
  const keyOf = (t: { slug: string; day: string }) => `${t.slug}|${t.day}`;
  const present = (key: string) => {
    const m = here.get(key);
    if (!m) return [];
    const t = Date.now();
    for (const [id, until] of m) if (until < t) m.delete(id);
    if (!m.size) here.delete(key);
    return [...m.keys()];
  };

  async function state(t: { slug: string; day: string }) {
    const rows = await db.select().from(cookMarks).where(and(eq(cookMarks.slug, t.slug), eq(cookMarks.day, t.day)));
    return {
      marks: rows.sort((a, b) => a.part.localeCompare(b.part) || a.idx - b.idx).map((r) => ({ part: r.part, idx: r.idx, by: r.memberId })),
      with: present(keyOf(t)),
    };
  }

  app.get("/api/cook/:slug/:day", { preHandler: requireMember }, async (req, reply) => {
    const p = target.safeParse(req.params);
    if (!p.success) return reply.code(400).send({ error: "invalid_input" });
    return state(p.data);
  });

  app.put("/api/cook/:slug/:day/marks", { preHandler: requireMember }, async (req, reply) => {
    const p = target.safeParse(req.params);
    const b = markBody.safeParse(req.body);
    if (!p.success || !b.success) return reply.code(400).send({ error: "invalid_input" });
    const at = now();
    const where = and(eq(cookMarks.slug, p.data.slug), eq(cookMarks.day, p.data.day), eq(cookMarks.part, b.data.part), eq(cookMarks.idx, b.data.idx));
    if (b.data.on)
      await db.insert(cookMarks).values({ ...p.data, part: b.data.part, idx: b.data.idx, memberId: req.member!.id, at }).onConflictDoNothing();
    else await db.delete(cookMarks).where(where);
    await db.delete(cookMarks).where(lt(cookMarks.day, new Date(at.getTime() - KEEP_DAYS * DAY).toISOString().slice(0, 10)));
    live.cooking(p.data.slug, p.data.day);
    return state(p.data);
  });

  /** Starts the list over, for a second round of the same recipe that day. */
  app.delete("/api/cook/:slug/:day/marks", { preHandler: requireMember }, async (req, reply) => {
    const p = target.safeParse(req.params);
    if (!p.success) return reply.code(400).send({ error: "invalid_input" });
    await db.delete(cookMarks).where(and(eq(cookMarks.slug, p.data.slug), eq(cookMarks.day, p.data.day)));
    live.cooking(p.data.slug, p.data.day);
    return state(p.data);
  });

  /** The cooking view says it is open; it repeats this while it stays open. */
  app.post("/api/cook/:slug/:day/here", { preHandler: requireMember }, async (req, reply) => {
    const p = target.safeParse(req.params);
    if (!p.success) return reply.code(400).send({ error: "invalid_input" });
    const key = keyOf(p.data);
    const before = present(key);
    const m = here.get(key) ?? new Map<string, number>();
    m.set(req.member!.id, Date.now() + HERE_MS);
    here.set(key, m);
    if (!before.includes(req.member!.id)) live.cooking(p.data.slug, p.data.day);
    return state(p.data);
  });

  app.delete("/api/cook/:slug/:day/here", { preHandler: requireMember }, async (req, reply) => {
    const p = target.safeParse(req.params);
    if (!p.success) return reply.code(400).send({ error: "invalid_input" });
    const m = here.get(keyOf(p.data));
    if (m?.delete(req.member!.id)) live.cooking(p.data.slug, p.data.day);
    return { ok: true };
  });
}

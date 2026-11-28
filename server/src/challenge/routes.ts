import type { FastifyInstance } from "fastify";
import { and, count, desc, eq, gte, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import { z } from "zod";
import { localDate, zonedTime } from "@stellwall/shared";
import type { Db } from "../db/client.ts";
import { challengePlayers, challengeRedeemed, challenges, members, todoDone } from "../db/schema.ts";
import { requireAdmin, requireMember } from "../auth/guard.ts";

const prize = z.string().trim().min(1).max(80);
const code = z.string().trim().max(200).nullable().optional();
const link = z.url().max(500).refine((u) => u.startsWith("https://"), "https only").nullable().optional();
const players = z.array(z.uuid()).min(1).max(20).refine((p) => new Set(p).size === p.length, "doubled player");
const createBody = z.object({ prize, code, link, players }).strict();
const patchBody = createBody.partial().strict();
const idParam = z.object({ id: z.uuid() });

type Row = typeof challenges.$inferSelect;

/** The month after a YYYY-MM month. */
export function nextMonth(m: string): string {
  const [y, mo] = m.split("-").map(Number) as [number, number];
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
}

export async function challengeRoutes(app: FastifyInstance, opts: { db: Db; now: () => Date; timeZone: string }) {
  const { db, now, timeZone: tz } = opts;
  const monthOf = (t: Date) => localDate(t, tz).slice(0, 7);
  const span = (m: string) => [zonedTime(`${m}-01`, "00:00", tz), zonedTime(`${nextMonth(m)}-01`, "00:00", tz)] as const;

  async function playersOf(id: string) {
    return (await db.select({ id: challengePlayers.memberId }).from(challengePlayers).where(eq(challengePlayers.challengeId, id))).map((r) => r.id);
  }

  /** Each player's ticks in the month, most first; equal ones by name. */
  async function standings(c: Row, month: string) {
    const ids = await playersOf(c.id);
    if (!ids.length) return [];
    const [from, to] = span(month);
    const counted = await db
      .select({ id: todoDone.doneBy, n: count() })
      .from(todoDone)
      .where(and(inArray(todoDone.doneBy, ids), gte(todoDone.doneAt, from), lt(todoDone.doneAt, to)))
      .groupBy(todoDone.doneBy);
    const names = await db.select({ id: members.id, name: members.displayName }).from(members).where(inArray(members.id, ids));
    const nameOf = (id: string) => names.find((n) => n.id === id)?.name ?? "";
    return ids
      .filter((id) => names.some((n) => n.id === id))
      .map((id) => ({ id, points: counted.find((r) => r.id === id)?.n ?? 0 }))
      .sort((a, b) => b.points - a.points || nameOf(a.id).localeCompare(nameOf(b.id), "de"));
  }

  /** Ends the months that are over: with points the leaders win, without them the prize waits a month. */
  async function settle() {
    const current = monthOf(now());
    for (const c of await db.select().from(challenges).where(isNull(challenges.winners))) {
      let month = c.month;
      let winners: string[] | null = null;
      while (month < current) {
        const s = await standings(c, month);
        const top = s[0]?.points ?? 0;
        if (top > 0) {
          winners = s.filter((p) => p.points === top).map((p) => p.id);
          break;
        }
        month = nextMonth(month);
      }
      if (winners || month !== c.month) await db.update(challenges).set({ month, winners }).where(eq(challenges.id, c.id));
    }
  }

  async function open() {
    return (await db.select().from(challenges).where(isNull(challenges.winners)).limit(1))[0] ?? null;
  }

  async function known(ids: string[]) {
    return (await db.select({ id: members.id }).from(members).where(inArray(members.id, ids))).length === ids.length;
  }

  async function setPlayers(id: string, ids: string[]) {
    await db.delete(challengePlayers).where(eq(challengePlayers.challengeId, id));
    await db.insert(challengePlayers).values(ids.map((memberId) => ({ challengeId: id, memberId })));
  }

  app.get("/api/challenge", { preHandler: requireMember }, async (req) => {
    await settle();
    const me = req.member!;
    const admin = me.role === "admin";
    const c = await open();
    const current = c && {
      id: c.id,
      prize: c.prize,
      month: c.month,
      running: c.month === monthOf(now()),
      players: await standings(c, c.month),
      ...(admin ? { code: c.code, link: c.link } : {}),
    };
    const done = await db.select().from(challenges).where(isNotNull(challenges.winners)).orderBy(desc(challenges.month), desc(challenges.createdAt));
    const used = (await db.select({ id: challengeRedeemed.challengeId }).from(challengeRedeemed).where(eq(challengeRedeemed.memberId, me.id))).map((r) => r.id);
    const won = done
      .filter((w) => w.winners!.includes(me.id) && !used.includes(w.id))
      .map((w) => ({ id: w.id, prize: w.prize, month: w.month, code: w.code, link: w.link, winners: w.winners! }));
    const l = done[0];
    return { current, won, last: l ? { id: l.id, prize: l.prize, month: l.month, winners: l.winners! } : null };
  });

  app.post("/api/challenge", { preHandler: requireAdmin }, async (req, reply) => {
    const b = createBody.safeParse(req.body);
    if (!b.success || !(await known(b.data.players))) return reply.code(400).send({ error: "invalid_input" });
    await settle();
    if (await open()) return reply.code(409).send({ error: "challenge_running" });
    // Announced at once, counted from the first of the next month: everyone gets the same time.
    const [c] = await db
      .insert(challenges)
      .values({ prize: b.data.prize, code: b.data.code || null, link: b.data.link || null, month: nextMonth(monthOf(now())), createdBy: req.member!.id, createdAt: now() })
      .returning();
    await setPlayers(c!.id, b.data.players);
    return { id: c!.id, prize: c!.prize, month: c!.month, code: c!.code, link: c!.link };
  });

  app.patch("/api/challenge/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const p = idParam.safeParse(req.params);
    const b = patchBody.safeParse(req.body);
    if (!p.success) return reply.code(404).send({ error: "not_found" });
    if (!b.success || (b.data.players && !(await known(b.data.players)))) return reply.code(400).send({ error: "invalid_input" });
    const c = (await db.select().from(challenges).where(and(eq(challenges.id, p.data.id), isNull(challenges.winners))))[0];
    if (!c) return reply.code(404).send({ error: "not_found" });
    const set: Partial<typeof challenges.$inferInsert> = {};
    if (b.data.prize !== undefined) set.prize = b.data.prize;
    if (b.data.code !== undefined) set.code = b.data.code || null;
    if (b.data.link !== undefined) set.link = b.data.link || null;
    const [u] = Object.keys(set).length ? await db.update(challenges).set(set).where(eq(challenges.id, c.id)).returning() : [c];
    if (b.data.players) await setPlayers(c.id, b.data.players);
    return { id: u!.id, prize: u!.prize, month: u!.month, code: u!.code, link: u!.link };
  });

  app.delete("/api/challenge/:id", { preHandler: requireAdmin }, async (req, reply) => {
    const p = idParam.safeParse(req.params);
    if (!p.success) return reply.code(404).send({ error: "not_found" });
    const gone = await db.delete(challenges).where(eq(challenges.id, p.data.id)).returning({ id: challenges.id });
    if (!gone.length) return reply.code(404).send({ error: "not_found" });
    return { ok: true };
  });

  app.post("/api/challenge/:id/redeemed", { preHandler: requireMember }, async (req, reply) => {
    const p = idParam.safeParse(req.params);
    if (!p.success) return reply.code(404).send({ error: "not_found" });
    const c = (await db.select().from(challenges).where(eq(challenges.id, p.data.id)))[0];
    if (!c) return reply.code(404).send({ error: "not_found" });
    if (!c.winners?.includes(req.member!.id)) return reply.code(403).send({ error: "not_winner" });
    await db.insert(challengeRedeemed).values({ challengeId: c.id, memberId: req.member!.id, at: now() }).onConflictDoNothing();
    return { ok: true };
  });

}

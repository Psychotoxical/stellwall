import type { FastifyInstance } from "fastify";
import { and, eq, gte, isNotNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { OTHER_SHIFT, SHIFT_ALIASES, SHIFT_TYPES, localDate, shiftType, zonedTime } from "@stellwall/shared";
import type { Db } from "../db/client.ts";
import { eventFor, eventMembers, events, members } from "../db/schema.ts";
import { requireMember } from "../auth/guard.ts";
import type { Notifier } from "../shopping/notify.ts";

/** One day as a photo of the plan shows it: times, or a short code, or both empty. */
export type ReadDay = { day: number; start: string | null; end: string | null; code: string | null };
/** Reads one row of a printed duty plan; the month says how many days it has. */
export type ShiftReader = (image: { data: Buffer; type: string }, month: string, days: number) => Promise<ReadDay[]>;

export type ShiftDay = { date: string; code: string; start?: string; end?: string };

const DAY = 86_400_000;
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const codes: [string, ...string[]] = [OTHER_SHIFT, ...SHIFT_TYPES.map((t) => t.code)];
const dayBody = z
  .object({ date, code: z.enum(codes).nullable(), start: time.optional(), end: time.optional() })
  .refine((d) => d.code !== OTHER_SHIFT || (d.start && d.end), "other times need both ends");
/** memberId: whose plan it is; without it one's own. */
const putBody = z.object({ memberId: z.uuid().optional(), days: z.array(dayBody).min(1).max(62) }).strict();
const readBody = z.object({ month, image: z.object({ data: z.base64().max(14_000_000), type: z.enum(["image/jpeg", "image/png", "image/webp"]) }) }).strict();

const pad = (t: string) => (/^\d:\d\d$/.test(t) ? "0" + t : t);
const daysIn = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();
const addDays = (d: string, n: number) => new Date(new Date(d + "T00:00:00Z").getTime() + n * DAY).toISOString().slice(0, 10);

/** What a read day is: a known code, the times of a type, other times, or nothing. */
export function matchShift(d: { start: string | null; end: string | null; code: string | null }): { code: string; start?: string; end?: string } | null {
  const c = d.code?.trim().toLowerCase();
  if (c) {
    const known = SHIFT_ALIASES[c] ?? SHIFT_TYPES.find((t) => t.code.toLowerCase() === c)?.code;
    if (known) return { code: known };
  }
  if (d.start && d.end) {
    const start = pad(d.start.trim());
    const end = pad(d.end.trim());
    if (!time.safeParse(start).success || !time.safeParse(end).success) return null;
    const t = SHIFT_TYPES.find((x) => x.start === start && x.end === end);
    return t ? { code: t.code } : { code: OTHER_SHIFT, start, end };
  }
  return null;
}

export async function shiftRoutes(app: FastifyInstance, opts: { db: Db; now: () => Date; timeZone: string; notify: Notifier; reader: ShiftReader | null }) {
  const { db, now, timeZone: tz, notify, reader } = opts;

  /** A shift belongs to the person it is for, whoever filled it in. */
  const shiftOf = (who: string, from: string, to: string) =>
    and(
      isNotNull(events.shift),
      sql`exists (select 1 from ${eventFor} where ${eventFor.eventId} = ${events.id} and ${eventFor.memberId} = ${who})`,
      gte(events.startAt, zonedTime(from, "00:00", tz)),
      lt(events.startAt, zonedTime(to, "00:00", tz)),
    );

  const known = async (id: string) => (await db.select({ id: members.id }).from(members).where(eq(members.id, id))).length === 1;

  async function mine(who: string, from: string, to: string) {
    const rows = await db.select().from(events).where(shiftOf(who, from, to));
    return rows
      .map((e): ShiftDay => {
        const d = { date: localDate(e.startAt, tz), code: e.shift! };
        if (e.shift !== OTHER_SHIFT) return d;
        const hm = (t: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(t);
        return { ...d, start: hm(e.startAt), end: hm(e.endAt) };
      })
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  app.get("/api/shifts", { preHandler: requireMember }, async (req, reply) => {
    const q = z.object({ month, memberId: z.uuid().optional() }).safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: "invalid_input" });
    const from = `${q.data.month}-01`;
    return { types: SHIFT_TYPES, days: await mine(q.data.memberId ?? req.member!.id, from, addDays(from, daysIn(q.data.month))), reader: !!reader };
  });

  app.put("/api/shifts", { preHandler: requireMember }, async (req, reply) => {
    const b = putBody.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "invalid_input" });
    const me = req.member!.id;
    // Anyone in the family may fill in someone's plan for them ("kannst du den mal eben eintragen").
    const who = b.data.memberId ?? me;
    if (who !== me && !(await known(who))) return reply.code(400).send({ error: "invalid_input" });
    await db.transaction(async (q) => {
      for (const d of b.data.days) {
        // A day has one shift: the old one goes, the new one comes.
        const old = await q.select({ id: events.id }).from(events).where(shiftOf(who, d.date, addDays(d.date, 1)));
        for (const o of old) await q.delete(events).where(eq(events.id, o.id));
        if (!d.code) continue;
        const t = shiftType(d.code);
        const start = t ? t.start : d.start!;
        const end = t ? t.end : d.end!;
        const allDay = start === null || end === null;
        const startAt = allDay ? zonedTime(d.date, "00:00", tz) : zonedTime(d.date, start, tz);
        // A shift that ends after midnight ends the next day.
        const endAt = allDay ? zonedTime(addDays(d.date, 1), "00:00", tz) : zonedTime(end! > start! ? d.date : addDays(d.date, 1), end!, tz);
        const [ev] = await q
          .insert(events)
          .values({ title: t?.label ?? "Dienst", startAt, endAt, allDay, tz, everyone: true, createdBy: me, createdAt: now(), shift: d.code })
          .returning({ id: events.id });
        await q.insert(eventFor).values({ eventId: ev!.id, memberId: who, addedBy: me, addedAt: now() });
        await q.insert(eventMembers).values([...new Set([who, me])].map((memberId) => ({ eventId: ev!.id, memberId })));
      }
    });
    // Shifts are seen by everyone: every calendar loads again.
    notify.calendarGone(null);
    const dates = b.data.days.map((d) => d.date).sort();
    return { days: await mine(who, dates[0]!, addDays(dates[dates.length - 1]!, 1)) };
  });

  app.post("/api/shifts/read", { preHandler: requireMember, bodyLimit: 20 * 1024 * 1024 }, async (req, reply) => {
    const b = readBody.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "invalid_input" });
    if (!reader) return reply.code(503).send({ error: "reader_not_configured" });
    const n = daysIn(b.data.month);
    let read: ReadDay[];
    try {
      read = await reader({ data: Buffer.from(b.data.image.data, "base64"), type: b.data.image.type }, b.data.month, n);
    } catch {
      return reply.code(502).send({ error: "reader_failed" });
    }
    const days: ShiftDay[] = [];
    for (const r of read) {
      if (!Number.isInteger(r.day) || r.day < 1 || r.day > n || days.some((d) => d.date.endsWith(`-${String(r.day).padStart(2, "0")}`))) continue;
      const m = matchShift(r);
      if (m) days.push({ date: `${b.data.month}-${String(r.day).padStart(2, "0")}`, ...m });
    }
    return { days: days.sort((a, b2) => a.date.localeCompare(b2.date)) };
  });
}

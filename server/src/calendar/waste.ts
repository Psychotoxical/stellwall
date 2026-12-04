import type { FastifyInstance } from "fastify";
import { and, eq, gte, inArray, isNotNull, isNull } from "drizzle-orm";
import { z } from "zod";
import { localDate, zonedTime } from "@stellwall/shared";
import type { Db } from "../db/client.ts";
import { eventFor, eventMembers, events, members, wasteCalendar } from "../db/schema.ts";
import { requireMember } from "../auth/guard.ts";
import type { Notifier } from "../shopping/notify.ts";

// ---------- the district's collection service ----------

export type Place = { id: number; name: string };
export type House = { id: number; name: string };
export type Street = { id: number; name: string; houses: House[] };
export type Fraction = { id: number; name: string; color: string };
export type Pickup = { fractionId: number; date: string };
/** A street, or one house of it where the street is split by house numbers. */
export type Address = { streetId: number; houseId: number | null };

export interface WasteSource {
  places(): Promise<Place[]>;
  streets(placeId: number): Promise<Street[]>;
  fractions(a: Address): Promise<Fraction[]>;
  pickups(a: Address): Promise<Pickup[]>;
}

export class WasteError extends Error {}

const DAY = 86_400_000;
const TIMEOUT_MS = 15_000;
const LIST_TTL_MS = DAY;
/** The service used by the district (Kreis Heinsberg); other RegioIT districts differ only in this address. */
export const REGIOIT_KRHS = "https://krhs-abfallapp.regioit.de/abfall-app-krhs/rest";

const placeSchema = z.array(z.object({ id: z.number().int(), name: z.string() }));
const streetSchema = z.array(
  z.object({ id: z.number().int(), name: z.string(), hausNrList: z.array(z.unknown()).nullish() }),
);
/** Streets split by house numbers; none in the district so far, so their shape is taken loosely. */
const houseSchema = z.object({ id: z.number().int(), nr: z.string() });
const fractionSchema = z.array(z.object({ id: z.number().int(), name: z.string(), farbeRgb: z.string().nullish() }));
const pickupSchema = z.array(z.object({ datum: z.iso.date(), bezirk: z.object({ fraktionId: z.number().int() }) }));

export function regioIt(base: string = REGIOIT_KRHS): WasteSource {
  const cache = new Map<string, { at: number; value: unknown }>();
  async function get<T>(path: string, schema: z.ZodType<T>, ttl = 0): Promise<T> {
    const hit = cache.get(path);
    if (ttl && hit && Date.now() - hit.at < ttl) return hit.value as T;
    let res: Response;
    try {
      res = await fetch(base + path, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "application/json" } });
    } catch {
      throw new WasteError("waste_unreachable");
    }
    if (res.status === 404) throw new WasteError("not_found");
    if (!res.ok) throw new WasteError("waste_unreachable");
    const parsed = schema.safeParse(await res.json().catch(() => null));
    if (!parsed.success) throw new WasteError("waste_bad");
    if (ttl) cache.set(path, { at: Date.now(), value: parsed.data });
    return parsed.data;
  }
  const at = (a: Address) => (a.houseId ? `/hausnummern/${a.houseId}` : `/strassen/${a.streetId}`);
  return {
    places: async () => (await get("/orte", placeSchema, LIST_TTL_MS)).sort((x, y) => x.name.localeCompare(y.name, "de")),
    streets: async (placeId) =>
      (await get(`/orte/${placeId}/strassen`, streetSchema, LIST_TTL_MS))
        .map((s) => ({ id: s.id, name: s.name, houses: (s.hausNrList ?? []).flatMap((h) => (houseSchema.safeParse(h).success ? [{ id: (h as { id: number }).id, name: (h as { nr: string }).nr }] : [])) }))
        .sort((x, y) => x.name.localeCompare(y.name, "de", { numeric: true })),
    fractions: async (a) => (await get(`${at(a)}/fraktionen`, fractionSchema)).map((f) => ({ id: f.id, name: f.name, color: "#" + (f.farbeRgb ?? "999999").slice(0, 6) })),
    pickups: async (a) => (await get(`${at(a)}/termine`, pickupSchema)).map((p) => ({ fractionId: p.bezirk.fraktionId, date: p.datum })),
  };
}

/** "Restabfall 2 wö" is the bin, not its rhythm. */
export const wasteTitle = (name: string) => name.replace(/\s+(\d+\s+)?wö\.?$/i, "").trim() || name;

/** An event the person imported earlier that is this pickup: same day, a title naming the same bin. */
export function sameBin(title: string, fraction: Fraction) {
  const t = title.toLowerCase();
  const clean = wasteTitle(fraction.name).toLowerCase();
  if (t === fraction.name.toLowerCase() || t.startsWith(clean)) return true;
  const stem = clean.split(/[\s/(]/)[0]!.slice(0, 4);
  return stem.length === 4 && t.split(/[\s/(,-]+/).some((w) => w.startsWith(stem));
}

const keyOf = (p: Pickup) => `${p.fractionId}:${p.date}`;
/** The service lists some pickups twice, as identical entries. */
const distinct = (ps: Pickup[]) => [...new Map(ps.map((p) => [keyOf(p), p])).values()];
const nextDay = (d: string) => new Date(new Date(d + "T00:00:00Z").getTime() + DAY).toISOString().slice(0, 10);

type Cal = typeof wasteCalendar.$inferSelect;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Earlier imported pickups the calendar takes over: imported, all-day, not yet owned, on a pickup's day with the same bin. */
async function oldPickups(db: Db | Tx, wanted: Pickup[], fractions: Fraction[], tz: string, today: string) {
  const byId = new Map(fractions.map((f) => [f.id, f]));
  const days = new Map<string, Fraction[]>();
  for (const p of wanted) {
    const f = byId.get(p.fractionId);
    if (f && p.date >= today) days.set(p.date, [...(days.get(p.date) ?? []), f]);
  }
  if (!days.size) return [];
  const rows = await db
    .select({ id: events.id, title: events.title, startAt: events.startAt, tz: events.tz })
    .from(events)
    .where(and(isNotNull(events.importUid), isNull(events.wasteId), isNull(events.shift), eq(events.allDay, true), isNull(events.rrule), gte(events.startAt, zonedTime(today, "00:00", tz))));
  return rows
    .map((r) => ({ id: r.id, title: r.title, date: localDate(r.startAt, r.tz) }))
    .filter((r) => (days.get(r.date) ?? []).some((f) => sameBin(r.title, f)))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Brings the calendar's events in line: new pickups added, dropped ones removed, who and reminders set on all ahead. */
async function sync(db: Db, src: WasteSource, cal: Cal, tz: string, now: Date) {
  const today = localDate(now, tz);
  const fractions = cal.fractions as Fraction[];
  const byId = new Map(fractions.map((f) => [f.id, f]));
  const skipped = new Set(cal.skipped as string[]);
  const all = await src.pickups({ streetId: cal.streetId, houseId: cal.houseId });
  const wanted = new Map(all.filter((p) => byId.has(p.fractionId) && p.date >= today && !skipped.has(keyOf(p))).map((p) => [`waste:${keyOf(p)}`, p]));
  const forWhom = cal.forWhom as string[];
  const everyone = forWhom.length === 0;
  await db.transaction(async (tx) => {
    const people = everyone ? (await tx.select({ id: members.id }).from(members)).map((m) => m.id) : forWhom;
    const have = await tx.select({ id: events.id, uid: events.importUid, startAt: events.startAt }).from(events).where(eq(events.wasteId, cal.id));
    const start = zonedTime(today, "00:00", tz);
    const drop = have.filter((e) => e.startAt >= start && !wanted.has(e.uid ?? "")).map((e) => e.id);
    if (drop.length) await tx.delete(events).where(inArray(events.id, drop));
    const known = new Set(have.map((e) => e.uid));
    const fresh = [...wanted].filter(([uid]) => !known.has(uid));
    if (fresh.length)
      await tx
        .insert(events)
        .values(
          fresh.map(([uid, p]) => ({
            title: wasteTitle(byId.get(p.fractionId)!.name),
            startAt: zonedTime(p.date, "00:00", tz),
            endAt: zonedTime(nextDay(p.date), "00:00", tz),
            allDay: true,
            tz,
            everyone,
            createdBy: cal.createdBy,
            createdAt: now,
            reminders: cal.reminders as number[],
            importUid: uid,
            importOwner: cal.createdBy,
            wasteId: cal.id,
          })),
        )
        .onConflictDoNothing();
    const ahead = (await tx.select({ id: events.id }).from(events).where(and(eq(events.wasteId, cal.id), gte(events.startAt, start)))).map((e) => e.id);
    if (ahead.length) {
      await tx.update(events).set({ everyone, reminders: cal.reminders as number[] }).where(inArray(events.id, ahead));
      await tx.delete(eventFor).where(inArray(eventFor.eventId, ahead));
      await tx.delete(eventMembers).where(inArray(eventMembers.eventId, ahead));
      if (people.length) {
        await tx.insert(eventFor).values(ahead.flatMap((eventId) => people.map((memberId) => ({ eventId, memberId, addedBy: cal.createdBy, addedAt: now }))));
        if (!everyone) await tx.insert(eventMembers).values(ahead.flatMap((eventId) => people.map((memberId) => ({ eventId, memberId }))));
      }
    }
    await tx.update(wasteCalendar).set({ fetchedAt: now, fetchError: null }).where(eq(wasteCalendar.id, cal.id));
  });
}

// ---------- routes ----------

const addressBody = { placeId: z.number().int(), streetId: z.number().int(), houseId: z.number().int().nullable().default(null) };
const previewBody = z.object({ ...addressBody, fractions: z.array(z.number().int()).min(1).max(40) });
const setupBody = z.object({
  ...addressBody,
  fractions: z.array(z.number().int()).min(1).max(40),
  skipped: z.array(z.string().regex(/^\d+:\d{4}-\d{2}-\d{2}$/)).max(2000).default([]),
  forWhom: z.array(z.uuid()).max(50),
  reminders: z.array(z.number().int().min(0).max(60 * 24 * 30)).max(8),
  replaceOld: z.boolean().default(false),
});
const changeBody = z.object({
  fractions: z.array(z.number().int()).min(1).max(40).optional(),
  forWhom: z.array(z.uuid()).max(50).optional(),
  reminders: z.array(z.number().int().min(0).max(60 * 24 * 30)).max(8).optional(),
});
const REFRESH_EVERY_MS = 7 * DAY;

export function createWaste(opts: { db: Db; src: WasteSource; timeZone: string; now: () => Date; notify: Notifier }) {
  const { db, src, timeZone: tz, now, notify } = opts;
  const current = async () => (await db.select().from(wasteCalendar).limit(1))[0] ?? null;
  async function run(cal: Cal) {
    try {
      await sync(db, src, cal, tz, now());
    } catch (e) {
      await db.update(wasteCalendar).set({ fetchError: e instanceof WasteError ? e.message : "waste_failed" }).where(eq(wasteCalendar.id, cal.id));
      throw e;
    }
    notify.calendarGone(null);
  }
  return {
    current,
    run,
    /** The weekly fetch; also picks up the next year's dates once the district publishes them. */
    refreshDue: async () => {
      const cal = await current();
      if (cal && (!cal.fetchedAt || now().getTime() - cal.fetchedAt.getTime() >= REFRESH_EVERY_MS)) await run(cal).catch(() => {});
    },
  };
}

export type Waste = ReturnType<typeof createWaste>;

export async function wasteRoutes(app: FastifyInstance, opts: { db: Db; src: WasteSource; waste: Waste; timeZone: string; now: () => Date; notify: Notifier }) {
  const { db, src, waste, timeZone: tz, now, notify } = opts;

  const fail = (reply: { code: (n: number) => { send: (b: unknown) => unknown } }, e: unknown) => {
    if (e instanceof WasteError) return reply.code(e.message === "not_found" ? 404 : 502).send({ error: e.message });
    throw e;
  };

  async function dto(cal: Cal | null) {
    if (!cal) return { calendar: null };
    const start = zonedTime(localDate(now(), tz), "00:00", tz);
    const ahead = await db.select({ id: events.id }).from(events).where(and(eq(events.wasteId, cal.id), gte(events.startAt, start)));
    return {
      calendar: {
        place: cal.placeName,
        street: cal.streetName,
        house: cal.houseName,
        placeId: cal.placeId,
        streetId: cal.streetId,
        houseId: cal.houseId,
        fractions: cal.fractions as Fraction[],
        forWhom: cal.forWhom as string[],
        reminders: cal.reminders as number[],
        fetchedAt: cal.fetchedAt?.toISOString() ?? null,
        error: cal.fetchError,
        count: ahead.length,
      },
    };
  }

  /** The address as the service names it; also proves the ids belong together. */
  async function resolve(b: { placeId: number; streetId: number; houseId: number | null }) {
    const place = (await src.places()).find((p) => p.id === b.placeId);
    const street = place && (await src.streets(place.id)).find((s) => s.id === b.streetId);
    if (!place || !street) return null;
    const house = b.houseId === null ? null : street.houses.find((h) => h.id === b.houseId);
    if (b.houseId !== null && !house) return null;
    if (b.houseId === null && street.houses.length) return null;
    return { place, street, house: house ?? null };
  }

  app.get("/api/waste", { preHandler: requireMember }, async () => dto(await waste.current()));

  app.get("/api/waste/places", { preHandler: requireMember }, async (_req, reply) => {
    try {
      return await src.places();
    } catch (e) {
      return fail(reply, e);
    }
  });

  app.get("/api/waste/places/:id/streets", { preHandler: requireMember }, async (req, reply) => {
    const p = z.object({ id: z.coerce.number().int() }).safeParse(req.params);
    if (!p.success) return reply.code(400).send({ error: "invalid_input" });
    try {
      return await src.streets(p.data.id);
    } catch (e) {
      return fail(reply, e);
    }
  });

  app.get("/api/waste/fractions", { preHandler: requireMember }, async (req, reply) => {
    const q = z.object({ street: z.coerce.number().int(), house: z.coerce.number().int().optional() }).safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: "invalid_input" });
    try {
      return await src.fractions({ streetId: q.data.street, houseId: q.data.house ?? null });
    } catch (e) {
      return fail(reply, e);
    }
  });

  app.post("/api/waste/preview", { preHandler: requireMember }, async (req, reply) => {
    const b = previewBody.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "invalid_input" });
    try {
      const at = await resolve(b.data);
      if (!at) return reply.code(400).send({ error: "invalid_input" });
      const address = { streetId: b.data.streetId, houseId: b.data.houseId };
      const fractions = (await src.fractions(address)).filter((f) => b.data.fractions.includes(f.id));
      const today = localDate(now(), tz);
      const pickups = distinct(await src.pickups(address)).filter((p) => p.date >= today);
      const groups = fractions
        .map((f) => ({ fraction: { ...f, title: wasteTitle(f.name) }, dates: pickups.filter((p) => p.fractionId === f.id).map((p) => p.date).sort() }))
        .filter((g) => g.dates.length);
      const old = await oldPickups(db, pickups, fractions, tz, today);
      return { groups, old };
    } catch (e) {
      return fail(reply, e);
    }
  });

  /** Sets up the waste calendar, or moves it to another address; there is one for the family. */
  app.put("/api/waste", { preHandler: requireMember }, async (req, reply) => {
    const b = setupBody.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "invalid_input" });
    const me = req.member!.id;
    if (b.data.forWhom.length) {
      const known = await db.select({ id: members.id }).from(members).where(inArray(members.id, b.data.forWhom));
      if (known.length !== new Set(b.data.forWhom).size) return reply.code(400).send({ error: "invalid_input" });
    }
    let cal: Cal;
    try {
      const at = await resolve(b.data);
      if (!at) return reply.code(400).send({ error: "invalid_input" });
      const address = { streetId: b.data.streetId, houseId: b.data.houseId };
      const fractions = (await src.fractions(address)).filter((f) => b.data.fractions.includes(f.id));
      if (!fractions.length) return reply.code(400).send({ error: "invalid_input" });
      const today = localDate(now(), tz);
      const old = b.data.replaceOld ? await oldPickups(db, (await src.pickups(address)).filter((p) => p.date >= today), fractions, tz, today) : [];
      const values = {
        placeId: at.place.id,
        placeName: at.place.name,
        streetId: at.street.id,
        streetName: at.street.name,
        houseId: at.house?.id ?? null,
        houseName: at.house?.name ?? null,
        fractions,
        skipped: b.data.skipped,
        forWhom: [...new Set(b.data.forWhom)],
        reminders: b.data.reminders,
        createdBy: me,
        createdAt: now(),
      };
      cal = await db.transaction(async (tx) => {
        if (old.length) await tx.delete(events).where(inArray(events.id, old.map((o) => o.id)));
        // A new address starts over; its old pickups go with the old calendar.
        await tx.delete(wasteCalendar);
        return (await tx.insert(wasteCalendar).values(values).returning())[0]!;
      });
      await waste.run(cal);
    } catch (e) {
      return fail(reply, e);
    }
    return dto((await waste.current()) ?? null);
  });

  /** Changes who it is for, the reminder or the bins: for every pickup ahead at once. */
  app.patch("/api/waste", { preHandler: requireMember }, async (req, reply) => {
    const b = changeBody.safeParse(req.body);
    if (!b.success) return reply.code(400).send({ error: "invalid_input" });
    const cal = await waste.current();
    if (!cal) return reply.code(404).send({ error: "not_found" });
    const set: Partial<Cal> = {};
    if (b.data.forWhom) {
      const known = await db.select({ id: members.id }).from(members).where(inArray(members.id, b.data.forWhom.length ? b.data.forWhom : [cal.createdBy]));
      if (b.data.forWhom.length && known.length !== new Set(b.data.forWhom).size) return reply.code(400).send({ error: "invalid_input" });
      set.forWhom = [...new Set(b.data.forWhom)];
    }
    if (b.data.reminders) set.reminders = b.data.reminders;
    try {
      if (b.data.fractions) {
        const offered = await src.fractions({ streetId: cal.streetId, houseId: cal.houseId });
        const fractions = offered.filter((f) => b.data.fractions!.includes(f.id));
        if (!fractions.length) return reply.code(400).send({ error: "invalid_input" });
        set.fractions = fractions;
      }
      const [next] = await db.update(wasteCalendar).set(set).where(eq(wasteCalendar.id, cal.id)).returning();
      await waste.run(next!);
    } catch (e) {
      return fail(reply, e);
    }
    return dto(await waste.current());
  });

  app.post("/api/waste/refresh", { preHandler: requireMember }, async (_req, reply) => {
    const cal = await waste.current();
    if (!cal) return reply.code(404).send({ error: "not_found" });
    try {
      await waste.run(cal);
    } catch (e) {
      return fail(reply, e);
    }
    return dto(await waste.current());
  });

  app.delete("/api/waste", { preHandler: requireMember }, async () => {
    await db.delete(wasteCalendar);
    notify.calendarGone(null);
    return { ok: true };
  });
}

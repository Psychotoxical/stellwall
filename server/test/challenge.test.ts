import { describe, expect, it } from "vitest";
import { createTestApp } from "./helpers.ts";
import { as, setupFamily } from "./family.ts";

/** A clock the test moves on; the family lives in Europe/Berlin. */
function clock(iso: string) {
  let t = new Date(iso);
  return { now: () => t, set: (next: string) => { t = new Date(next); } };
}

async function start(at = "2026-11-20T10:00:00Z") {
  const c = clock(at);
  const { app } = await createTestApp({ now: c.now });
  const f = await setupFamily(app);
  return { app, f, c, alex: as(app, f.alex.cookie), sam: as(app, f.sam.cookie), kim: as(app, f.kim.cookie) };
}

async function todo(user: ReturnType<typeof as>, title: string, assignees: string[] = []) {
  const res = await user.post("/api/todos", {
    title, visibility: { everyone: true, memberIds: [] }, assignees, startDate: null, time: null,
    recurrence: { kind: "none" }, until: null, needsConfirm: false, reminders: [],
  });
  return res.json().id as string;
}

describe("challenge", () => {
  it("only an admin sets one up, and it is announced at once for the next month", async () => {
    const { f, alex, sam } = await start();
    expect((await sam.post("/api/challenge", { prize: "Kino", players: [f.sam.id] })).statusCode).toBe(403);
    const res = await alex.post("/api/challenge", { prize: "Amazon-Gutschein 15 €", code: "ABCD-1234", link: "https://www.amazon.de/gc/redeem", players: [f.sam.id, f.kim.id] });
    expect(res.statusCode).toBe(200);
    const seen = (await sam.get("/api/challenge")).json();
    expect(seen.current).toMatchObject({ prize: "Amazon-Gutschein 15 €", month: "2026-12", running: false });
    expect(seen.current.code).toBeUndefined();
    expect(seen.current.players.map((p: { id: string; points: number }) => p.points)).toEqual([0, 0]);
    expect((await alex.get("/api/challenge")).json().current.code).toBe("ABCD-1234");
    expect((await alex.post("/api/challenge", { prize: "Noch einer", players: [f.sam.id] })).statusCode).toBe(409);
  });

  it("counts every tick of a player in the month, not before it", async () => {
    const { f, c, alex, sam, kim } = await start();
    await alex.post("/api/challenge", { prize: "Kino", players: [f.sam.id, f.kim.id] });
    const early = await todo(alex, "Fenster putzen");
    await sam.post(`/api/todos/${early}/done`, { date: "1970-01-01" });
    c.set("2026-12-03T10:00:00Z");
    const a = await todo(alex, "Müll rausbringen");
    const b = await todo(alex, "Spülmaschine");
    await sam.post(`/api/todos/${a}/done`, { date: "1970-01-01" });
    await sam.post(`/api/todos/${b}/done`, { date: "1970-01-01" });
    const k = await todo(alex, "Rasen mähen");
    await kim.post(`/api/todos/${k}/done`, { date: "1970-01-01" });
    const now = (await kim.get("/api/challenge")).json().current;
    expect(now.running).toBe(true);
    expect(now.players).toEqual([{ id: f.sam.id, points: 2 }, { id: f.kim.id, points: 1 }]);
  });

  it("the leader of the month wins and alone sees the code until it is redeemed", async () => {
    const { f, c, alex, sam, kim } = await start();
    await alex.post("/api/challenge", { prize: "Amazon 15 €", code: "ABCD-1234", link: "https://www.amazon.de/gc/redeem", players: [f.sam.id, f.kim.id] });
    c.set("2026-12-10T10:00:00Z");
    const a = await todo(alex, "Müll rausbringen");
    await sam.post(`/api/todos/${a}/done`, { date: "1970-01-01" });
    c.set("2027-01-01T09:00:00Z");
    const forSam = (await sam.get("/api/challenge")).json();
    expect(forSam.current).toBeNull();
    expect(forSam.won).toEqual([{ id: expect.any(String), prize: "Amazon 15 €", month: "2026-12", code: "ABCD-1234", link: "https://www.amazon.de/gc/redeem", winners: [f.sam.id] }]);
    expect((await kim.get("/api/challenge")).json().won).toEqual([]);
    expect((await kim.get("/api/challenge")).json().last).toMatchObject({ prize: "Amazon 15 €", month: "2026-12", winners: [f.sam.id] });
    expect((await kim.post(`/api/challenge/${forSam.won[0].id}/redeemed`)).statusCode).toBe(403);
    expect((await sam.post(`/api/challenge/${forSam.won[0].id}/redeemed`)).statusCode).toBe(200);
    expect((await sam.get("/api/challenge")).json().won).toEqual([]);
    expect((await alex.post("/api/challenge", { prize: "Kino", players: [f.kim.id] })).statusCode).toBe(200);
  });

  it("a tie makes every leader a winner", async () => {
    const { f, c, alex, sam, kim } = await start();
    await alex.post("/api/challenge", { prize: "Pizza", players: [f.sam.id, f.kim.id] });
    c.set("2026-12-10T10:00:00Z");
    const a = await todo(alex, "A");
    const b = await todo(alex, "B");
    await sam.post(`/api/todos/${a}/done`, { date: "1970-01-01" });
    await kim.post(`/api/todos/${b}/done`, { date: "1970-01-01" });
    c.set("2027-01-02T09:00:00Z");
    expect((await sam.get("/api/challenge")).json().won[0].winners.sort()).toEqual([f.sam.id, f.kim.id].sort());
    expect((await kim.get("/api/challenge")).json().won).toHaveLength(1);
  });

  it("a month without points keeps the prize for the next month", async () => {
    const { f, c, alex, sam } = await start();
    await alex.post("/api/challenge", { prize: "Kino", players: [f.sam.id] });
    c.set("2027-01-05T10:00:00Z");
    const now = (await sam.get("/api/challenge")).json();
    expect(now.current).toMatchObject({ prize: "Kino", month: "2027-01", running: true });
    expect(now.won).toEqual([]);
  });

  it("an admin changes or calls off the challenge", async () => {
    const { f, alex, sam } = await start();
    const id = (await alex.post("/api/challenge", { prize: "Kino", players: [f.sam.id] })).json().id as string;
    expect((await sam.patch(`/api/challenge/${id}`, { prize: "Zoo" })).statusCode).toBe(403);
    expect((await alex.patch(`/api/challenge/${id}`, { prize: "Zoo", players: [f.sam.id, f.kim.id] })).statusCode).toBe(200);
    expect((await sam.get("/api/challenge")).json().current).toMatchObject({ prize: "Zoo" });
    expect((await alex.del(`/api/challenge/${id}`)).statusCode).toBe(200);
    expect((await sam.get("/api/challenge")).json().current).toBeNull();
  });

  it("refuses an empty prize, no players, strangers and a link that is not https", async () => {
    const { f, alex } = await start();
    expect((await alex.post("/api/challenge", { prize: " ", players: [f.sam.id] })).statusCode).toBe(400);
    expect((await alex.post("/api/challenge", { prize: "Kino", players: [] })).statusCode).toBe(400);
    expect((await alex.post("/api/challenge", { prize: "Kino", players: ["00000000-0000-4000-8000-000000000999"] })).statusCode).toBe(400);
    expect((await alex.post("/api/challenge", { prize: "Kino", players: [f.sam.id], link: "javascript:alert(1)" })).statusCode).toBe(400);
  });
});

describe("taking over a to-do", () => {
  it("a to-do nobody has is taken with one tap, the first one keeps it", async () => {
    const { f, alex, sam, kim } = await start();
    const id = await todo(alex, "Fenster putzen");
    const res = await sam.post(`/api/todos/${id}/take`);
    expect(res.statusCode).toBe(200);
    expect(res.json().assignees).toEqual([f.sam.id]);
    expect((await kim.post(`/api/todos/${id}/take`)).statusCode).toBe(409);
    const given = await todo(alex, "Auto waschen", [f.kim.id]);
    expect((await sam.post(`/api/todos/${given}/take`)).statusCode).toBe(409);
  });
});

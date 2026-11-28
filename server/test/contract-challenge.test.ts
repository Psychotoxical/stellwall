import { describe, it } from "vitest";
import { createTestApp } from "./helpers.ts";
import { as, setupFamily } from "./family.ts";
import { contract } from "./contract.ts";

describe("contract: challenge", () => {
  it("writes the challenge examples the apps parse", async () => {
    let t = new Date("2026-11-20T10:00:00Z");
    const { app } = await createTestApp({ now: () => t });
    const f = await setupFamily(app);
    const alex = as(app, f.alex.cookie);
    const sam = as(app, f.sam.cookie);

    contract("challenge-none", await sam.get("/api/challenge"));
    contract("challenge-created", await alex.post("/api/challenge", { prize: "Amazon-Gutschein 15 €", code: "ABCD-1234", link: "https://www.amazon.de/gc/redeem", players: [f.sam.id, f.kim.id] }));
    contract("challenge-announced", await sam.get("/api/challenge"));
    contract("challenge-admin", await alex.get("/api/challenge"));
    t = new Date("2026-12-03T10:00:00Z");
    const todo = (await alex.post("/api/todos", {
      title: "Fenster putzen", visibility: { everyone: true, memberIds: [] }, assignees: [], startDate: null, time: null,
      recurrence: { kind: "none" }, until: null, needsConfirm: false, reminders: [],
    })).json().id as string;
    contract("todo-taken", await sam.post(`/api/todos/${todo}/take`));
    contract("todo-take-taken", await alex.post(`/api/todos/${todo}/take`));
    await sam.post(`/api/todos/${todo}/done`, { date: "1970-01-01" });
    contract("challenge-running", await sam.get("/api/challenge"));
    t = new Date("2027-01-01T09:00:00Z");
    const won = await sam.get("/api/challenge");
    contract("challenge-won", won);
    contract("challenge-redeemed", await sam.post(`/api/challenge/${won.json().won[0].id}/redeemed`));
  });
});

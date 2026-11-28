import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { alex, fakeApi, renderAt, sam } from "../test-utils.tsx";
import { de } from "../text/de.ts";

afterEach(() => vi.unstubAllGlobals());

const none = { current: null, won: [], last: null };
const announced = { current: { id: "c1", prize: "Amazon-Gutschein 15 €", month: "2026-12", running: false, players: [{ id: "s1", points: 0 }, { id: "a1", points: 0 }] }, won: [], last: null };
const running = { ...announced, current: { ...announced.current, running: true, players: [{ id: "s1", points: 3 }, { id: "a1", points: 1 }] } };
const won = { current: null, won: [{ id: "c1", prize: "Amazon-Gutschein 15 €", month: "2026-12", code: "ABCD-1234", link: "https://www.amazon.de/gc/redeem", winners: ["s1"] }], last: { id: "c1", prize: "Amazon-Gutschein 15 €", month: "2026-12", winners: ["s1"] } };

function base(challenge: unknown, me = sam) {
  return {
    "GET /api/me": () => ({ status: 200, body: me }),
    "GET /api/members": () => ({ status: 200, body: [alex, sam] }),
    "GET /api/board": () => ({ status: 200, body: [] }),
    "GET /api/challenge": () => ({ status: 200, body: challenge }),
  };
}

describe("challenge on the start page", () => {
  it("is announced with its prize before the month starts", async () => {
    fakeApi(base(announced));
    renderAt("/");
    expect(await screen.findByRole("heading", { name: de.challenge.announced("Dezember") })).toBeInTheDocument();
    expect(screen.getByText("Amazon-Gutschein 15 €")).toBeInTheDocument();
    expect(screen.getByText(de.challenge.startsOn("Dezember"))).toBeInTheDocument();
  });

  it("shows the standings while it runs", async () => {
    fakeApi(base(running));
    renderAt("/");
    const box = await screen.findByRole("region", { name: de.challenge.page });
    expect(within(box).getByRole("heading", { name: de.challenge.running("Dezember") })).toBeInTheDocument();
    expect(within(box).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Sam" + de.challenge.points(3), "Alex" + de.challenge.points(1)]);
  });

  it("the winner sees the code and link and ticks the prize off as redeemed", async () => {
    const calls = fakeApi({ ...base(won), "POST /api/challenge/c1/redeemed": () => ({ status: 200, body: { ok: true } }) });
    renderAt("/");
    const card = await screen.findByRole("region", { name: de.challenge.won });
    expect(within(card).getByText("ABCD-1234")).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: de.challenge.redeem })).toHaveAttribute("href", "https://www.amazon.de/gc/redeem");
    fireEvent.click(within(card).getByRole("button", { name: de.challenge.redeemed }));
    await waitFor(() => expect(calls.some((c) => c.key === "POST /api/challenge/c1/redeemed")).toBe(true));
  });

  it("shows nothing when there is no challenge", async () => {
    fakeApi(base(none));
    renderAt("/");
    await screen.findByText(de.home.board);
    expect(screen.queryByRole("region", { name: de.challenge.page })).not.toBeInTheDocument();
  });
});

describe("taking over a to-do", () => {
  const occ = { todoId: "t1", title: "Fenster putzen", date: null, at: null, overdue: false, done: null, assignees: [], needsConfirm: false, everyone: true, createdBy: "a1" };
  it("a to-do nobody has is taken with one tap", async () => {
    const calls = fakeApi({
      ...base(none),
      "GET /api/todos?view=today&mine=1": () => ({ status: 200, body: [] }),
      "GET /api/todos?view=today": () => ({ status: 200, body: [{ ...occ, date: "2026-12-03" }] }),
      "POST /api/todos/t1/take": () => ({ status: 200, body: {} }),
    });
    renderAt("/todos");
    fireEvent.click(await screen.findByRole("button", { name: de.todos.all }));
    fireEvent.click(await screen.findByRole("button", { name: de.todos.takeLabel("Fenster putzen") }));
    await waitFor(() => expect(calls.some((c) => c.key === "POST /api/todos/t1/take")).toBe(true));
  });

  it("says so when someone else was quicker", async () => {
    fakeApi({
      ...base(none),
      "GET /api/todos?view=today&mine=1": () => ({ status: 200, body: [] }),
      "GET /api/todos?view=today": () => ({ status: 200, body: [{ ...occ, date: "2026-12-03" }] }),
      "POST /api/todos/t1/take": () => ({ status: 409, body: { error: "taken" } }),
    });
    renderAt("/todos");
    fireEvent.click(await screen.findByRole("button", { name: de.todos.all }));
    fireEvent.click(await screen.findByRole("button", { name: de.todos.takeLabel("Fenster putzen") }));
    expect(await screen.findByText(de.todos.taken)).toBeInTheDocument();
  });
});

describe("challenge settings", () => {
  it("an admin sets up a challenge with prize, code, link and players", async () => {
    const calls = fakeApi({ ...base(none, alex), "POST /api/challenge": () => ({ status: 200, body: { id: "c1" } }) });
    renderAt("/challenge");
    fireEvent.change(await screen.findByLabelText(de.challenge.prizeLabel), { target: { value: "Kino" } });
    fireEvent.change(screen.getByLabelText(de.challenge.codeLabel), { target: { value: "X1" } });
    fireEvent.change(screen.getByLabelText(de.challenge.linkLabel), { target: { value: "https://example.com/einloesen" } });
    fireEvent.click(await screen.findByRole("checkbox", { name: /Sam/ }));
    fireEvent.click(screen.getByRole("button", { name: de.challenge.create }));
    await waitFor(() => expect(calls.find((c) => c.key === "POST /api/challenge")?.body).toEqual({ prize: "Kino", code: "X1", link: "https://example.com/einloesen", players: ["s1"] }));
  });

  it("a link without https cannot be saved", async () => {
    fakeApi(base(none, alex));
    renderAt("/challenge");
    fireEvent.change(await screen.findByLabelText(de.challenge.prizeLabel), { target: { value: "Kino" } });
    fireEvent.click(await screen.findByRole("checkbox", { name: /Sam/ }));
    fireEvent.change(screen.getByLabelText(de.challenge.linkLabel), { target: { value: "http://example.com" } });
    expect(screen.getByText(de.challenge.badLink)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: de.challenge.create })).toBeDisabled();
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { alex, fakeApi, renderAt, sam } from "../test-utils.tsx";
import { de } from "../text/de.ts";
import { shiftTag } from "./Shifts.tsx";

afterEach(() => vi.unstubAllGlobals());

const types = [
  { code: "F1", label: "Frühdienst", short: "Früh 6–13", start: "06:00", end: "13:00" },
  { code: "S2", label: "Spätdienst", short: "Spät 13–16", start: "13:00", end: "16:00" },
  { code: "hq", label: "Schule", short: "Schule", start: "08:15", end: "16:00" },
  { code: "u", label: "Urlaub", short: "Urlaub", start: null, end: null },
  { code: "fa", label: "Freizeitausgleich", short: "Freizeitausgleich", start: null, end: null },
];

function base(days: unknown[] = [], reader = false) {
  return {
    "GET /api/me": () => ({ status: 200, body: sam }),
    "GET /api/members": () => ({ status: 200, body: [alex, sam] }),
    "GET /api/shifts?*": () => ({ status: 200, body: { types, days, reader } }),
    "PUT /api/shifts": (b: unknown) => ({ status: 200, body: b }),
  };
}

describe("duty plan", () => {
  it("an empty day gets the chosen shift at once, for the person chosen above", async () => {
    const calls = fakeApi(base());
    renderAt("/kalender/dienstplan");
    fireEvent.click(await screen.findByRole("radio", { name: /Alex/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Spät 13–16" }));
    fireEvent.click(await screen.findByRole("button", { name: `3. ${de.shifts.none}` }));
    await waitFor(() => expect(calls.find((c) => c.key === "PUT /api/shifts")?.body).toEqual({ memberId: "a1", days: [{ date: expect.stringMatching(/-03$/), code: "S2" }] }));
  });

  it("a day with a shift asks before it changes or goes", async () => {
    const calls = fakeApi(base([{ date: "2026-12-02", code: "S2" }]));
    renderAt("/kalender/dienstplan");
    fireEvent.click(await screen.findByRole("button", { name: /^2\. 13–16$/ }));
    expect(calls.some((c) => c.key === "PUT /api/shifts")).toBe(false);
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: de.shifts.changeTo("Früh 6–13") }));
    await waitFor(() => expect(calls.find((c) => c.key === "PUT /api/shifts")?.body).toEqual({ memberId: "s1", days: [{ date: "2026-12-02", code: "F1" }] }));
  });

  it("a month is emptied only after asking", async () => {
    const calls = fakeApi(base([{ date: "2026-12-02", code: "S2" }, { date: "2026-12-05", code: "u" }]));
    renderAt("/kalender/dienstplan");
    fireEvent.click(await screen.findByRole("button", { name: de.shifts.clearMonth }));
    expect(calls.some((c) => c.key === "PUT /api/shifts")).toBe(false);
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: de.shifts.clearMonth }));
    await waitFor(() => expect((calls.find((c) => c.key === "PUT /api/shifts")?.body as { days: unknown[] }).days).toEqual([{ date: "2026-12-02", code: null }, { date: "2026-12-05", code: null }]));
  });

  it("the photo button shows only when the server can read photos", async () => {
    fakeApi(base([], false));
    renderAt("/kalender/dienstplan");
    await screen.findByRole("button", { name: "Früh 6–13" });
    expect(screen.queryByRole("button", { name: de.shifts.photo })).not.toBeInTheDocument();
  });

  it("is linked from the calendar", async () => {
    fakeApi({ ...base(), "GET /api/calendar?*": () => ({ status: 200, body: [] }) });
    renderAt("/kalender");
    expect(await screen.findByRole("link", { name: de.shifts.link })).toHaveAttribute("href", "/kalender/dienstplan");
  });
});

describe("shiftTag", () => {
  it("reads like the plan: times, school, holiday, off", () => {
    expect(shiftTag({ date: "d", code: "F1" }, types)).toBe("6–13");
    expect(shiftTag({ date: "d", code: "hq" }, types)).toBe("Schule");
    expect(shiftTag({ date: "d", code: "u" }, types)).toBe("Urlaub");
    expect(shiftTag({ date: "d", code: "fa" }, types)).toBe("frei");
    expect(shiftTag({ date: "d", code: "dienst", start: "10:00", end: "18:30" }, types)).toBe("10–18:30");
  });
});

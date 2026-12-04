import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { alex, fakeApi, renderAt } from "../test-utils.tsx";
import { de } from "../text/de.ts";

afterEach(() => vi.unstubAllGlobals());

const sam = { ...alex, id: "s1", username: "sam", displayName: "Sam", color: "person-lilac", role: "member" };
const fractions = [
  { id: 1, name: "Restabfall 2 wö", color: "#c0c0c0" },
  { id: 3, name: "Bioabfall", color: "#8a4d09" },
  { id: 11, name: "Altpapier", color: "#3f45f7" },
];
const calendar = {
  place: "Beispielort", street: "Musterstraße", house: null, placeId: 1, streetId: 11, houseId: null,
  fractions: [fractions[0]], forWhom: [], reminders: [1440], fetchedAt: "2026-12-04T03:00:00Z", error: null, count: 2,
};
const base = (more: Record<string, (b: unknown) => { status: number; body: unknown }> = {}) => ({
  "GET /api/me": () => ({ status: 200, body: alex }),
  "GET /api/members": () => ({ status: 200, body: [alex, sam] }),
  "GET /api/waste/places": () => ({ status: 200, body: [{ id: 1, name: "Beispielort" }] }),
  "GET /api/waste/places/1/streets": () => ({ status: 200, body: [{ id: 11, name: "Musterstraße", houses: [] }, { id: 12, name: "Mühlenweg", houses: [] }] }),
  "GET /api/waste/fractions?*": () => ({ status: 200, body: fractions }),
  ...more,
});

describe("waste calendar", () => {
  it("goes from address to bins to the review and sets it up for everyone with a reminder", async () => {
    const preview = {
      groups: [
        { fraction: { ...fractions[0], title: "Restabfall" }, dates: ["2026-12-08", "2026-12-22"] },
        { fraction: { ...fractions[2], title: "Altpapier" }, dates: ["2026-12-15"] },
      ],
      old: [{ id: "e1", title: "Restmüll", date: "2026-12-08" }],
    };
    const calls = fakeApi(base({
      "GET /api/waste": () => ({ status: 200, body: { calendar: null } }),
      "POST /api/waste/preview": () => ({ status: 200, body: preview }),
      "PUT /api/waste": () => ({ status: 200, body: { calendar } }),
    }));
    renderAt("/kalender/abfall");
    await screen.findByRole("option", { name: "Beispielort" });
    fireEvent.change(screen.getByLabelText(de.waste.place), { target: { value: "1" } });
    fireEvent.change(await screen.findByLabelText(de.waste.street), { target: { value: "muster" } });
    fireEvent.click(await screen.findByRole("button", { name: "Musterstraße" }));
    // Nothing is chosen until the bins are tapped.
    const next = await screen.findByRole("button", { name: de.waste.toReview });
    expect(next).toBeDisabled();
    fireEvent.click(await screen.findByRole("button", { name: "Restabfall 2 wö" }));
    fireEvent.click(screen.getByRole("button", { name: "Altpapier" }));
    fireEvent.click(next);
    await waitFor(() => expect(calls.find((c) => c.key === "POST /api/waste/preview")?.body).toEqual({ placeId: 1, streetId: 11, houseId: null, fractions: [1, 11] }));

    expect(await screen.findByText(de.waste.replaceOld(1))).toBeInTheDocument();
    // One paper date taken out: the paper bin goes, two dates stay.
    fireEvent.click(screen.getByRole("checkbox", { name: /Altpapier/ }));
    fireEvent.click(screen.getByRole("button", { name: de.waste.take(2) }));
    await waitFor(() =>
      expect(calls.find((c) => c.key === "PUT /api/waste")?.body).toEqual({
        placeId: 1, streetId: 11, houseId: null, fractions: [1], skipped: ["11:2026-12-15"], forWhom: [], reminders: [1440], replaceOld: true,
      }),
    );
  });

  it("changes who it is for and the reminder for all pickups at once", async () => {
    const calls = fakeApi(base({
      "GET /api/waste": () => ({ status: 200, body: { calendar } }),
      "PATCH /api/waste": () => ({ status: 200, body: { calendar } }),
    }));
    renderAt("/kalender/abfall");
    expect(await screen.findByText("Musterstraße")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Sam" }));
    await waitFor(() => expect(calls.find((c) => c.key === "PATCH /api/waste")?.body).toEqual({ forWhom: ["s1"] }));
    fireEvent.click(screen.getByRole("button", { name: de.waste.noReminder }));
    await waitFor(() => expect(calls.filter((c) => c.key === "PATCH /api/waste").at(-1)?.body).toEqual({ reminders: [] }));
    fireEvent.click(screen.getByRole("button", { name: de.waste.remove }));
    expect(screen.getByText(de.waste.removeAsk(2))).toBeInTheDocument();
  });
});

import { useQuery } from "@tanstack/react-query";
import { api } from "./api.ts";

export type Standing = { id: string; points: number };
export type ChallengeNow = {
  id: string;
  prize: string;
  month: string;
  /** False while it is only announced: it counts from the first of `month`. */
  running: boolean;
  players: Standing[];
  /** Only for admins. */
  code?: string | null;
  link?: string | null;
};
export type ChallengeWon = { id: string; prize: string; month: string; code: string | null; link: string | null; winners: string[] };
export type ChallengeDto = {
  current: ChallengeNow | null;
  won: ChallengeWon[];
  last: { id: string; prize: string; month: string; winners: string[] } | null;
};

export const useChallenge = () => useQuery({ queryKey: ["challenge"], queryFn: () => api<ChallengeDto>("/api/challenge") });

/** "Dezember" for 2026-12. */
export function monthName(m: string): string {
  return new Date(`${m}-01T12:00:00`).toLocaleDateString("de-DE", { month: "long" });
}

import { useQuery } from "@tanstack/react-query";
import { api } from "./api.ts";

export type WastePlace = { id: number; name: string };
export type WasteStreet = { id: number; name: string; houses: { id: number; name: string }[] };
export type WasteFraction = { id: number; name: string; color: string };
export type WastePreview = {
  groups: { fraction: WasteFraction & { title: string }; dates: string[] }[];
  old: { id: string; title: string; date: string }[];
};
export type WasteCalendar = {
  place: string;
  street: string;
  house: string | null;
  placeId: number;
  streetId: number;
  houseId: number | null;
  fractions: WasteFraction[];
  /** Empty: everyone. */
  forWhom: string[];
  reminders: number[];
  fetchedAt: string | null;
  error: string | null;
  count: number;
};

/** Reminders of all-day events come the evening before at 18:00, whatever lead time is set. */
export const EVENING_BEFORE = 1440;

export const useWaste = () => useQuery({ queryKey: ["waste"], queryFn: () => api<{ calendar: WasteCalendar | null }>("/api/waste") });
export const useWastePlaces = (on: boolean) => useQuery({ queryKey: ["waste-places"], queryFn: () => api<WastePlace[]>("/api/waste/places"), enabled: on, staleTime: 3_600_000 });
export const useWasteStreets = (placeId: number | null) =>
  useQuery({ queryKey: ["waste-streets", placeId], queryFn: () => api<WasteStreet[]>(`/api/waste/places/${placeId}/streets`), enabled: placeId !== null, staleTime: 3_600_000 });
export const useWasteFractions = (streetId: number | null, houseId: number | null, on: boolean) =>
  useQuery({
    queryKey: ["waste-fractions", streetId, houseId],
    queryFn: () => api<WasteFraction[]>(`/api/waste/fractions?street=${streetId}${houseId ? `&house=${houseId}` : ""}`),
    enabled: on && streetId !== null,
  });

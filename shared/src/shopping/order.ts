import { CATEGORIES, type Category } from "./categories.ts";

/**
 * The areas of a list in the order of the way through the shop: the saved ones first, the rest after
 * them in the usual order. Unknown and doubled names are dropped, so every area shows up once.
 */
export function categoryOrder(saved: readonly string[] | null | undefined): Category[] {
  const known = new Set<string>(CATEGORIES);
  const first = [...new Set(saved ?? [])].filter((c): c is Category => known.has(c));
  return [...first, ...CATEGORIES.filter((c) => !first.includes(c))];
}

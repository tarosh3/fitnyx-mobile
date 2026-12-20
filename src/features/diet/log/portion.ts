/** Amount maths for a picked food: how many portions, and the grams they come to. Pure, tested. */

export const MAX_QTY = 20;
export const MIN_QTY = 0.05;

/** "1 katori (150 g)" → 150. Null when the portion doesn't say. */
export function portionGrams(label: string): number | null {
  const m = /(\d+(?:\.\d+)?)\s*g(?:m|ms|rams?)?\b/i.exec(label);
  const n = m ? Number(m[1]) : 0;
  return n > 0 ? n : null;
}

export const clampQty = (q: number) => Math.min(MAX_QTY, Math.max(MIN_QTY, Math.round(q * 1000) / 1000));

/** The next half portion up or down: 1.3 goes to 1.5 or 1, never 1.8. */
export function stepQty(q: number, dir: 1 | -1): number {
  const next = dir > 0 ? Math.floor(q * 2 + 1e-6) / 2 + 0.5 : Math.ceil(q * 2 - 1e-6) / 2 - 0.5;
  return Math.min(MAX_QTY, Math.max(0.5, next));
}

/** Typed text → portions; null while it isn't an amount yet ("", "0.", "."). */
export function typedQty(text: string, gramsPerPortion: number | null): number | null {
  const n = Number(text.replace(',', '.'));
  if (!text || !Number.isFinite(n) || n <= 0) return null;
  return clampQty(gramsPerPortion ? n / gramsPerPortion : n);
}

export const shownQty = (q: number, gramsPerPortion: number | null) =>
  gramsPerPortion ? String(Math.round(q * gramsPerPortion)) : String(Math.round(q * 100) / 100);

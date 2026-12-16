/**
 * Supersets: neighbouring exercises done back to back, resting only after the last one.
 * A superset is a shared number on a run of two or more neighbours; `null` = on its own.
 * Every function takes the groups in exercise order and returns new ones. Pure.
 */
export type Groups = (number | null)[];

/** Renumbers the runs 1, 2, 3… from the top; a number left alone by a move or removal is no superset. */
export function tidyGroups(groups: (number | null | undefined)[]): Groups {
  const out: Groups = [];
  let n = 0;
  for (let i = 0; i < groups.length;) {
    let j = i + 1;
    while (j < groups.length && groups[i] != null && groups[j] === groups[i]) j++;
    const id = j - i > 1 ? ++n : null;
    for (; i < j; i++) out.push(id);
  }
  return out;
}

/** Joins exercise `i` with the one below it (and with the supersets either is already in). */
export function linkNext(groups: Groups, i: number): Groups {
  if (i < 0 || i + 1 >= groups.length) return groups;
  const next = groups[i + 1];
  const id = groups[i] ?? next ?? Math.max(0, ...groups.map((g) => g ?? 0)) + 1;
  return tidyGroups(groups.map((g, j) => (j === i || j === i + 1 || (next != null && g === next) ? id : g)));
}

/** After a drag (`groups` is already in the new order): dropped inside a superset, it joins it. */
export function groupsAfterMove(groups: Groups, to: number): Groups {
  const [above, below] = [groups[to - 1], groups[to + 1]];
  return tidyGroups(groups.map((g, j) => (j === to && above != null && above === below ? above : g)));
}

/** Where an exercise taken out of its superset goes: from the middle it moves below, so the rest stay together. */
export function unlinkTarget(groups: Groups, i: number): number {
  const id = groups[i];
  if (id == null || groups[i - 1] !== id || groups[i + 1] !== id) return i;
  return groups.lastIndexOf(id);
}

export interface SupersetPlace {
  letter: string;
  position: number;
  size: number;
}

/** "Superset A · 1 of 2" for exercise `i`, or null. */
export function supersetPlace(groups: (number | null | undefined)[], i: number): SupersetPlace | null {
  const id = groups[i];
  if (id == null) return null;
  const first = groups.indexOf(id);
  return { letter: String.fromCharCode(64 + id), position: i - first + 1, size: groups.filter((g) => g === id).length };
}

export const supersetLabel = (p: SupersetPlace) => `Superset ${p.letter} · ${p.position} of ${p.size}`;

/**
 * Where a `move` message should put an item: the id it goes before, or null for the end.
 * Returns null (no result object) when the move would change nothing.
 * `to` is either a direction (Alt+Up / Alt+Down) or an insertion index 0..ids.length (drag and drop).
 */
export type MoveTo = { dir: 'up' | 'down' } | { index: number };

export function moveTarget(ids: string[], id: string, to: MoveTo): { before: string | null } | null {
  const from = ids.indexOf(id);
  if (from < 0) return null;
  let at: number;
  if ('dir' in to) {
    if (to.dir === 'up') {
      if (from === 0) return null;
      at = from - 1;
    } else {
      if (from === ids.length - 1) return null;
      at = from + 2;
    }
  } else {
    at = to.index;
  }
  if (at === from || at === from + 1) return null;
  return { before: at < ids.length ? ids[at] : null };
}

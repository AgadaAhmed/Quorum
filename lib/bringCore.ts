// The bring list: who's bringing what (plans/{id}/bring). Pure helpers shared
// by the plan screen; the rules decide who may claim, let go or remove.

export type BringItem = { id: string; text: string; addedBy: string; bringer: string | null };

export const BRING_MAX = 30;
export const BRING_SUGGESTIONS = ['Meat', 'Ice', 'Charcoal', 'Drinks', 'Speaker', 'Plates', 'Snacks', 'Cups'];

export const cleanBringText = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 80);

export function bringFrom(id: string, d: any): BringItem {
  return {
    id,
    text: typeof d?.text === 'string' ? d.text : '',
    addedBy: typeof d?.addedBy === 'string' ? d.addedBy : '',
    bringer: typeof d?.bringer === 'string' && d.bringer ? d.bringer : null,
  };
}

/** "2 still needed" / "All sorted" (null when the list is empty). */
export function bringSummary(items: BringItem[]): string | null {
  if (!items.length) return null;
  const open = items.filter((i) => !i.bringer).length;
  return open ? `${open} still needed` : 'All sorted';
}

/** Suggestions not already on the list (case-insensitive). */
export function suggestionsLeft(items: BringItem[], all = BRING_SUGGESTIONS): string[] {
  const have = new Set(items.map((i) => i.text.trim().toLowerCase()));
  return all.filter((s) => !have.has(s.toLowerCase()));
}

/** Who's on it, from your point of view. */
export function bringerLabel(item: BringItem, me: string, nameOf: (uid: string) => string): string | null {
  if (!item.bringer) return null;
  return item.bringer === me ? 'You’re bringing it' : `${nameOf(item.bringer)}’s bringing it`;
}

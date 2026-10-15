import { bringFrom, bringSummary, bringerLabel, cleanBringText, suggestionsLeft } from '../lib/bringCore';

const item = (id: string, text: string, bringer: string | null = null) => bringFrom(id, { text, addedBy: 'a', bringer });

describe('bring list', () => {
  it('reads items defensively', () => {
    expect(bringFrom('x', { text: 'Ice', addedBy: 'a', bringer: '' })).toEqual({ id: 'x', text: 'Ice', addedBy: 'a', bringer: null });
    expect(bringFrom('y', null)).toEqual({ id: 'y', text: '', addedBy: '', bringer: null });
  });
  it('says what is still needed', () => {
    expect(bringSummary([])).toBeNull();
    expect(bringSummary([item('1', 'Ice', 'kea'), item('2', 'Meat')])).toBe('1 still needed');
    expect(bringSummary([item('1', 'Ice', 'kea')])).toBe('All sorted');
  });
  it('suggests only what is not on the list yet', () => {
    expect(suggestionsLeft([item('1', ' ice '), item('2', 'MEAT')], ['Meat', 'Ice', 'Cups'])).toEqual(['Cups']);
  });
  it('tidies what people type', () => {
    expect(cleanBringText('  2   bags of ice ')).toBe('2 bags of ice');
    expect(cleanBringText('x'.repeat(100))).toHaveLength(80);
  });
  it('says who is on it', () => {
    const names = (u: string) => ({ kea: 'Kea' } as Record<string, string>)[u] || 'Someone';
    expect(bringerLabel(item('1', 'Ice', 'kea'), 'me', names)).toBe('Kea’s bringing it');
    expect(bringerLabel(item('1', 'Ice', 'me'), 'me', names)).toBe('You’re bringing it');
    expect(bringerLabel(item('1', 'Ice'), 'me', names)).toBeNull();
  });
});

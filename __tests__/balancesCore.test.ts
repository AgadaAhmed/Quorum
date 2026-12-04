import { balanceLine, formatRand, payKind, payText, totals, type Balance } from '../lib/balancesCore';

describe('balances', () => {
  it('reads like a person would say it', () => {
    expect(balanceLine({ name: 'Kea', net: 120 })).toBe('Kea owes you R120');
    expect(balanceLine({ name: 'Kea', net: -75.5 })).toBe('You owe Kea R75.50');
    expect(formatRand(30)).toBe('R30');
  });
  it('totals both ways', () => {
    const people = [{ net: 100 }, { net: -75.5 }, { net: 20 }] as Balance[];
    expect(totals(people)).toEqual({ owe: 75.5, owed: 120 });
  });
  it('what to paste into the banking app', () => {
    expect(payText({ planId: 'p', title: 'Braai', amount: 100, payTo: 'PayShap 082 123 4567', theyOweMe: false }, 'Kea'))
      .toBe('R100 to Kea · PayShap 082 123 4567 · Ref: Quorum Braai');
    expect(payText({ planId: 'p', title: 'Braai', amount: 100, payTo: '', theyOweMe: false }, 'Kea'))
      .toBe('R100 to Kea · ask Kea how to pay · Ref: Quorum Braai');
  });
  it('PayShap or EFT', () => {
    expect(payKind('PayShap 082 123 4567')).toBe('PayShap');
    expect(payKind('0821234567')).toBe('PayShap');
    expect(payKind('FNB 62000000000 branch 250655')).toBe('EFT');
  });
});

// Running balances (Phase 5): what you owe and are owed across your plans with
// chip in, per person (the server adds it up: myBalances / functions/phase5.js).

export type BalancePlan = { planId: string; title: string; amount: number; payTo: string; theyOweMe: boolean };
export type Balance = { uid: string; name: string; net: number; plans: BalancePlan[] };

export const formatRand = (n: number) => `R${Number.isInteger(n) ? n : n.toFixed(2)}`;

/** "Kea owes you R120" / "You owe Kea R230". */
export const balanceLine = (b: Pick<Balance, 'name' | 'net'>) =>
  b.net > 0 ? `${b.name} owes you ${formatRand(b.net)}` : `You owe ${b.name} ${formatRand(-b.net)}`;

/** Totals for the summary: what you owe, what you're owed. */
export function totals(people: Balance[]) {
  let owe = 0;
  let owed = 0;
  for (const p of people) {
    if (p.net < 0) owe += -p.net;
    else owed += p.net;
  }
  return { owe: Math.round(owe * 100) / 100, owed: Math.round(owed * 100) / 100 };
}

/**
 * What to paste into your banking app: amount, the host's pay details (their
 * PayShap number or account), and a reference. Banks have no shared pay link.
 */
export function payText(p: BalancePlan, toName: string): string {
  const how = p.payTo.trim() || `ask ${toName} how to pay`;
  return `${formatRand(p.amount)} to ${toName} · ${how} · Ref: Quorum ${p.title}`.slice(0, 300);
}

/** "PayShap" when the pay details look like a phone number or ShapID, else "EFT". */
export const payKind = (payTo: string) => (/payshap|shap|(?:^|\D)0[6-8]\d[\s-]?\d{3}[\s-]?\d{4}(?:\D|$)/i.test(payTo) ? 'PayShap' : 'EFT');

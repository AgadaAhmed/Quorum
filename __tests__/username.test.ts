import { isValidUsername } from '../lib/username';

describe('isValidUsername', () => {
  it('accepts normal names', () => {
    for (const n of ['ama', 'Jabu_99', 'kea2026', 'a_b']) expect(isValidUsername(n)).toBe(true);
  });
  it('rejects names that are just numbers or start with one', () => {
    for (const n of ['12345', '0000000', '9lives', '_123', '___']) expect(isValidUsername(n)).toBe(false);
  });
  it('enforces length and characters', () => {
    for (const n of ['ab', 'a'.repeat(21), 'has space', 'émile', 'dash-name']) expect(isValidUsername(n)).toBe(false);
    expect(isValidUsername('a'.repeat(20))).toBe(true);
  });
});

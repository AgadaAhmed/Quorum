import { palettes, THEME_META, type ThemeName } from '../lib/theme';

// WCAG relative luminance / contrast for #rrggbb colours.
function lum(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

const names = Object.keys(palettes) as ThemeName[];

describe.each(names)('%s theme', (name) => {
  const p = palettes[name];
  it('has readable body text (AA large-body, >= 7:1 preferred, >= 4.5 required)', () => {
    expect(contrast(p.text, p.background)).toBeGreaterThanOrEqual(7);
    expect(contrast(p.textSecondary, p.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.textMuted, p.background)).toBeGreaterThanOrEqual(4.5);
  });
  it('has legible button labels on the primary fill', () => {
    expect(contrast(p.background, p.primary)).toBeGreaterThanOrEqual(4.5);
  });
  it('keeps text readable on raised cards', () => {
    expect(contrast(p.text, p.surfaceRaised)).toBeGreaterThanOrEqual(7);
  });
  it('declares whether it is dark, consistently with its background', () => {
    expect(THEME_META[name].dark).toBe(lum(p.background) < 0.2);
  });
});

it('ships the new themes', () => {
  expect(names).toEqual(expect.arrayContaining(['paper', 'forest', 'neon']));
});

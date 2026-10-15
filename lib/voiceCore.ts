// Voice notes in chat: limits and labels (the server's push says the same,
// functions/phase5.js voicePreview).

/** Longest voice note (2 minutes); recording stops there. */
export const VOICE_MAX_MS = 120_000;
/** Shorter than this is a slip of the thumb, not a voice note. */
export const VOICE_MIN_MS = 800;

/** 12_400 → "0:12", 75_000 → "1:15". */
export function formatClock(ms: number): string {
  const s = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const voicePreview = (durationMs?: number) => `Voice note (${formatClock(durationMs ?? 0)})`;

/** Playback speeds, like WhatsApp: 1× → 1.5× → 2× → 1×. */
export const nextRate = (rate: number) => (rate < 1.5 ? 1.5 : rate < 2 ? 2 : 1);
export const rateLabel = (rate: number) => `${rate === 1.5 ? '1.5' : Math.round(rate)}×`;

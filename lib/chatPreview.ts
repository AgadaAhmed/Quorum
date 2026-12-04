import { voicePreview } from './voiceCore';

/** One-line description of a chat message for room previews and replies. */
export function previewOf(m: { type?: string; text?: string; place?: { name?: string } | null; durationMs?: number }): string {
  if (m.type === 'gif') return 'GIF';
  if (m.type === 'image') return 'Photo';
  if (m.type === 'sticker') return 'Sticker';
  if (m.type === 'place') return m.place?.name || 'Place';
  if (m.type === 'location') return 'Location';
  if (m.type === 'voice') return voicePreview(m.durationMs);
  return (m.text || '').slice(0, 80);
}

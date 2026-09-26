/** One-line description of a chat message for room previews and replies. */
export function previewOf(m: { type?: string; text?: string; place?: { name?: string } | null }): string {
  if (m.type === 'gif') return 'GIF';
  if (m.type === 'image') return 'Photo';
  if (m.type === 'sticker') return 'Sticker';
  if (m.type === 'place') return m.place?.name || 'Place';
  if (m.type === 'location') return 'Location';
  return (m.text || '').slice(0, 80);
}

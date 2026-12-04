// Tickets on a plan (Phase 5): plans/{id}/tickets + Storage tickets/{planId}/{forUid}/…
// Only the person a ticket is for and whoever added it can see it (rules).

export type Ticket = { id: string; forUid: string; uploadedBy: string; name: string; path: string; contentType: string };

export const TICKET_MAX_BYTES = 10 * 1024 * 1024;

export function ticketFrom(id: string, d: any): Ticket | null {
  if (!d || typeof d.forUid !== 'string' || typeof d.path !== 'string') return null;
  return {
    id,
    forUid: d.forUid,
    uploadedBy: typeof d.uploadedBy === 'string' ? d.uploadedBy : '',
    name: typeof d.name === 'string' && d.name ? d.name : 'Ticket',
    path: d.path,
    contentType: typeof d.contentType === 'string' ? d.contentType : 'application/pdf',
  };
}

/** Yours (to open), and the ones you added for other people (to take down if wrong). */
export function splitTickets(tickets: Ticket[], uid: string) {
  return {
    mine: tickets.filter((t) => t.forUid === uid),
    sent: tickets.filter((t) => t.uploadedBy === uid && t.forUid !== uid),
  };
}

export const isPdf = (contentType: string) => contentType === 'application/pdf';

/** A ticket's type, or null if it isn't a PDF or an image. */
export function ticketType(mime: string | null | undefined, name = ''): string | null {
  const m = (mime || '').toLowerCase();
  if (m === 'application/pdf' || /\.pdf$/i.test(name)) return 'application/pdf';
  if (/^image\/[a-z0-9.+-]+$/.test(m)) return m;
  if (/\.(jpe?g)$/i.test(name)) return 'image/jpeg';
  if (/\.png$/i.test(name)) return 'image/png';
  return null;
}

const EXT: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic' };

/** Where the file goes: tickets/{planId}/{forUid}/{id}.{ext} (the rules allow only this shape). */
export const ticketPath = (planId: string, forUid: string, fileId: string, contentType: string) =>
  `tickets/${planId}/${forUid}/${fileId.replace(/[^A-Za-z0-9_-]/g, '')}.${EXT[contentType] ?? 'bin'}`;

/** A tidy name to show: the file's own name, 80 characters at most. */
export const ticketName = (name: string | null | undefined) =>
  (name || 'Ticket').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 80) || 'Ticket';

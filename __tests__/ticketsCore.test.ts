import { splitTickets, ticketFrom, ticketName, ticketPath, ticketType } from '../lib/ticketsCore';

describe('tickets', () => {
  const t = (id: string, forUid: string, uploadedBy: string) => ticketFrom(id, { forUid, uploadedBy, name: `${id}.pdf`, path: `tickets/p/${forUid}/${id}.pdf`, contentType: 'application/pdf' })!;
  it('yours, and the ones you added for others', () => {
    const all = [t('1', 'me', 'kea'), t('2', 'kea', 'me'), t('3', 'me', 'me'), t('4', 'sipho', 'kea')];
    const { mine, sent } = splitTickets(all, 'me');
    expect(mine.map((x) => x.id)).toEqual(['1', '3']);
    expect(sent.map((x) => x.id)).toEqual(['2']);
  });
  it('PDFs and images only', () => {
    expect(ticketType('application/pdf')).toBe('application/pdf');
    expect(ticketType('image/jpeg')).toBe('image/jpeg');
    expect(ticketType(null, 'ticket.PDF')).toBe('application/pdf');
    expect(ticketType('application/octet-stream', 'scan.jpg')).toBe('image/jpeg');
    expect(ticketType('text/html', 'x.html')).toBeNull();
  });
  it('the storage path the rules expect', () => {
    expect(ticketPath('plan1', 'bob', 'abc-1/..', 'application/pdf')).toBe('tickets/plan1/bob/abc-1.pdf');
    expect(ticketPath('plan1', 'bob', 'x', 'image/png')).toBe('tickets/plan1/bob/x.png');
  });
  it('names and bad data', () => {
    expect(ticketName('  Kings of Leon\n- Row F.pdf ')).toBe('Kings of Leon - Row F.pdf');
    expect(ticketName('')).toBe('Ticket');
    expect(ticketFrom('x', { name: 'y' })).toBeNull();
  });
});

import { useEffect, useState } from 'react';
import { subscribeBring } from '../lib/bring';
import { subscribeTickets } from '../lib/tickets';
import type { BringItem } from '../lib/bringCore';
import type { Ticket } from '../lib/ticketsCore';

/** The plan's bring list (live). */
export function useBringItems(planId: string | null | undefined): BringItem[] {
  const [items, setItems] = useState<BringItem[]>([]);
  useEffect(() => (planId ? subscribeBring(planId, setItems) : undefined), [planId]);
  return items;
}

/** Tickets on the plan that you can see (yours, and the ones you added). */
export function useTickets(planId: string | null | undefined, uid: string): Ticket[] {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  useEffect(() => (planId && uid ? subscribeTickets(planId, uid, setTickets) : undefined), [planId, uid]);
  return tickets;
}

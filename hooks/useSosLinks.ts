import { useEffect, useState } from 'react';
import { subscribeMySosContacts, subscribeSosRequestsForMe, type SosLink } from '../lib/sos';

/** My SOS links (people I asked) and the ones where I'm someone's contact. */
export function useSosLinks(uid: string | null | undefined) {
  const [mine, setMine] = useState<SosLink[]>([]);
  const [forMe, setForMe] = useState<SosLink[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!uid) {
      setMine([]);
      setForMe([]);
      return;
    }
    let got = 0;
    const done = () => { got += 1; if (got >= 2) setReady(true); };
    const a = subscribeMySosContacts(uid, (l) => { setMine(l); done(); });
    const b = subscribeSosRequestsForMe(uid, (l) => { setForMe(l); done(); });
    return () => { a(); b(); };
  }, [uid]);
  return { mine, forMe, ready };
}

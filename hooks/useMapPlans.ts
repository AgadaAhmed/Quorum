import { useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, query, where, type DocumentData } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { distanceKm, type LatLng } from '../lib/geo';
import { isMappable, planStartMs, type MapPlan } from '../lib/mapCore';

const PUBLIC_RADIUS_KM = 40;

function toMapPlan(id: string, d: DocumentData, uid: string): MapPlan & { mappable: boolean } {
  const startMs = planStartMs(d.dateTimestamp);
  const lat = typeof d.lat === 'number' ? d.lat : d.place?.lat;
  const lng = typeof d.lng === 'number' ? d.lng : d.place?.lng;
  return {
    id,
    title: d.title || 'Plan',
    lat,
    lng,
    votes: Array.isArray(d.votes) ? d.votes.length : 0,
    required: d.requiredVotes || 3,
    confirmed: d.status === 'confirmed',
    startMs,
    mine: Array.isArray(d.participants) && d.participants.includes(uid),
    category: d.category ?? null,
    mappable: isMappable({ lat, lng, startMs }),
  };
}

/**
 * Plans worth a pin: mine (any distance) plus public plans within 40 km of
 * `center`, upcoming or happening now, with coordinates. Live.
 */
export function useMapPlans(uid: string, center: LatLng | null): MapPlan[] {
  const [mine, setMine] = useState<Record<string, MapPlan>>({});
  const [pub, setPub] = useState<Record<string, MapPlan>>({});

  useEffect(() => {
    if (!uid) return;
    const q = query(collection(db, 'plans'), where('participants', 'array-contains', uid), limit(60));
    return onSnapshot(q, (s) => {
      const next: Record<string, MapPlan> = {};
      s.docs.forEach((d) => {
        const p = toMapPlan(d.id, d.data(), uid);
        if (p.mappable) next[p.id] = p;
      });
      setMine(next);
    }, () => {});
  }, [uid]);

  useEffect(() => {
    if (!uid) return;
    const q = query(collection(db, 'plans'), where('isPublic', '==', true), limit(80));
    return onSnapshot(q, (s) => {
      const next: Record<string, MapPlan> = {};
      s.docs.forEach((d) => {
        const p = toMapPlan(d.id, d.data(), uid);
        if (p.mappable) next[p.id] = p;
      });
      setPub(next);
    }, () => {});
  }, [uid]);

  return useMemo(() => {
    const all = { ...pub, ...mine }; // mine wins (has the right `mine` flag)
    return Object.values(all).filter(
      (p) => p.mine || !center || distanceKm(center, p) <= PUBLIC_RADIUS_KM,
    );
  }, [mine, pub, center]);
}

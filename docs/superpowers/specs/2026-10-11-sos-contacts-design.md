# SOS contacts — design (2026-10-11)

## What the user asked for
Ask someone (up to 3 people) to be your emergency SOS contacts. When you're in
trouble, hold the emergency button for ~10 seconds; your SOS contacts' phones
vibrate and they immediately see your live location on a map.

## Decisions (defaults, flagged to the user)
- **Contacts are Quorum friends.** You pick from your friends; they get a
  request and must accept. Max 3 accepted. Either side can end it.
- **Hold 10 s** on a big SOS button. A ring fills, the phone ticks every second
  with a haptic, the count shows ("Hold 7…"). Letting go cancels. Nothing is
  sent until the full 10 s — no false alarms from a brush.
- **Live location keeps going with the screen off.** Tracking runs as an
  Android foreground service (persistent "Quorum SOS is sharing your location"
  notification) started at the moment of SOS, every ~5 s. This does NOT need the
  "all the time" background-location permission; Play needs a foreground-service
  declaration (location) at submission.
- **Contacts are alerted by a high-priority push** on a dedicated Android
  channel `sos` (max importance, long vibration, sound, shows on the lock
  screen). If they have Quorum open, it vibrates in-app too and opens the map.
- **Emergency numbers**: the SOS screens offer one-tap 112 (works on every SA
  mobile network) and 10111 (SAPS).
- iOS: not shipping yet — no background mode added (user: leave Apple for now).

## Data (Firestore)
`sosLinks/{ownerId}__{contactId}` — `{ ownerId, contactId, ownerName, contactName,
status: 'pending'|'accepted'|'declined', createdAt, respondedAt }`
- owner creates (pending, as themself, not to self, not to someone who blocked them)
- contact sets status accepted/declined (only `status`, `respondedAt`)
- either deletes; both read

`sosAlerts/{alertId}` — `{ ownerId, ownerName, contacts: [≤3 uids], status:
'active'|'resolved', startedAt, resolvedAt, lat, lng, accuracy, updatedAt,
acks: { [uid]: 'seen'|'coming' } }`
- owner creates: every contact must have an **accepted** link (rules check each)
- owner updates location/status; each contact may only set their own `acks.<uid>`
- readable by the owner and the listed contacts only

## Server (Cloud Functions)
- `sosLinks` create → push the contact ("X asked you to be their SOS contact");
  accepted → push the owner.
- `sosAlerts` create → **high-priority push on the `sos` channel** to contacts
  ("SOS from X — tap to see their live location").
- ack `coming` → push the owner ("Y is on the way"). resolved → push contacts
  ("X is safe").

## App
- **Settings → Safety → SOS contacts**: your contacts (pending/accepted), add from
  friends (max 3), remove; incoming requests with Accept / Decline; what it does.
- **Hold-to-SOS button**: on the Map tab and in the plan SOS sheet.
- **/sos (you)**: red "SOS active" screen — your live position, who has seen it /
  is coming, call 112 / 10111, "I'm safe" (hold 2 s) ends it.
- **/sos-watch (contacts)**: full-screen map with the live pin and a trail,
  "updated Ns ago", accuracy, "I'm on my way", directions, call 112, message.
- Global listener: an incoming active alert vibrates and opens /sos-watch; your
  own active alert shows a banner back to /sos after a restart.
- Map tab: alerts you're watching show as a pulsing red pin.
- Plan SOS sheet "Share location" now shares your real GPS position (was the
  plan's typed venue — review finding).

## Not in this pass
- Safety-timer expiry auto-triggering SOS (needs a server-side check).
- SMS fallback to people without Quorum.

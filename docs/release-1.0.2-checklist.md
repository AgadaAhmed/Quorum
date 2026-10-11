# Quorum 1.0.2 (versionCode 17) — release checklist

Built locally with `scripts/build-aab.mjs 17 --apk` (signed with the upload key).
Server side is already live: functions, Firestore + Storage rules, the art catalog
(32 decorations, 10 banners) and the website.

## 1. Install
- **Phone that has the Play Store version installed:** the APK is signed with the
  *upload* key, the Play version with Google's key — uninstall the Play version
  first (or test through Play's internal testing track with the AAB instead).
- Log in with your account. On first launch allow **notifications** and
  **location** when asked.

## 2. Test on the phone (two phones for SOS + push)
**Push (was completely broken before this build)**
- [ ] Settings → Notifications → "Notification delivery" says
      **Active on this device** (if not, tap it to retry).
- [ ] From the other phone send a DM / friend request → a notification arrives.

**SOS** (two accounts that are friends)
- [ ] Settings → Safety → SOS contacts → add the other account → it gets a
      request push → accepts → "Will be alerted" shows.
- [ ] Map tab → red SOS button → hold: let go at ~5 s → nothing is sent.
- [ ] Hold the full 10 s → red "SOS is on" screen; Android shows a
      "Quorum SOS is on" notification.
- [ ] The contact's phone **buzzes** (long pattern, even with Quorum closed) and
      tapping opens the live map; the pin moves as you walk.
- [ ] Lock the sender's screen for a minute → the contact still sees updates.
- [ ] Contact taps "I'm on my way" → the sender gets a push.
- [ ] Sender holds "I'm safe" 2 s → contacts get "is safe"; the notification
      and location sharing stop.

**Looks**
- [ ] Settings → Appearance → each design theme (8-Bit, Pink Dream, Comic Pop,
      Y2K Chrome, Notebook, Art Deco): fonts load, background pattern fills the
      screen, nothing is cut off or unreadable on Home, a plan, a chat, Profile.
- [ ] Customize → Quorum banners → pick one → it animates on your profile.
- [ ] Customize → Decoration → Party tab and a few others: centred on the
      photo on Profile, in chat, and in the plan participants list.
- [ ] A friend with a GIF picture: it animates in chats and the inbox.

**Map**
- [ ] Plan pins show "2/4"-style progress; tap → card → Open plan.
- [ ] Meet in the middle with a friend sharing location → star + places there.
- [ ] Hold the map → dropped pin → Start a quorum here.
- [ ] Layers / satellite / full screen buttons.

**Chat**
- [ ] Tap a reaction → who reacted; your row removes yours.
- [ ] Double-tap a message → heart. "Seen" under your last DM.
- [ ] Scroll up in a long chat → "new" button brings you back.

## 3. Google Play upload
- Upload `Quorum-1.0.2-vc17.aab` (Downloads) to a track.
- Play will ask for the **foreground service declaration** (Android 14+,
  `FOREGROUND_SERVICE_LOCATION`). App content → Foreground service permissions →
  **Location**. Suggested description:

  > Quorum's SOS feature: when a user holds the SOS button for 10 seconds,
  > the app shares their live location with up to three emergency contacts they
  > chose and who accepted, until the user ends the SOS. The location foreground
  > service starts only at that moment, shows an ongoing "Quorum SOS is on"
  > notification, and stops when the user taps "I'm safe". It must keep running
  > while the phone is locked because the person in trouble may not be able to
  > keep the app open.

  Play asks for a short video of the feature in use — record the hold-to-SOS
  flow and the contact's live map.
- The Data safety form should list **precise location** (shared with the
  user's chosen contacts, only during an SOS or when they turn on live
  location) if it doesn't already.

## 4. After testing
- Copy the APK to `quorum-web/public/quorum.apk` and redeploy hosting so the
  website's "Download for Android" serves 1.0.2.
- Merge `feat/art-v2` → `main` (it contains feat/decorations-stickers and
  fix/review-week1). Next build: versionCode 18+.

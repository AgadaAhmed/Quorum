# Handoff — start here: Higgsfield art for decorations & stickers

Written 2026-09-26 at the end of a long session. The next session's job is the
**art** for avatar decorations + chat stickers (plan Task 11), then ship vc15.

## 0. Before anything: connect Higgsfield

The MCP server is configured at user scope in `~/.claude.json`
(`"higgsfield": { "type": "http", "url": "https://mcp.higgsfield.ai/mcp" }`) but
its tools were never loaded — it needs OAuth.

1. Start Claude Code, run `/mcp`, pick **higgsfield** → **Authenticate**, approve in the browser.
2. Confirm `/mcp` shows it **connected**. If it doesn't list at all, restart Claude Code.
3. In the session, `ToolSearch("higgsfield")` should now return its tools.

## 1. The work (plan Task 11)

- Spec: `docs/superpowers/specs/2026-09-26-avatar-decorations-and-stickers-design.md`
- Plan: `docs/superpowers/plans/2026-09-26-avatar-decorations-and-stickers.md` — **Task 11** (art) and **Task 12** (deploy/verify). Tasks 1–10 are DONE on branch `feat/decorations-stickers`.
- Item list + ids + pack/bg: `scripts/decorations/manifest.json` (20 decorations, 30 stickers).
- Pipeline (`scripts/decorations/README.md`):
  1. Generate image → image-to-video (3s seamless loop) with Higgsfield, save as `scripts/decorations/raw/<id>.mp4`.
  2. `node scripts/decorations/process.mjs <id>` → `out/<kind>/<id>.webp` + `-still.webp` (ffmpeg colorkey on #00FF00, or luma key on black for emissive items). ffmpeg is installed (winget Gyan.FFmpeg).
  3. `node scripts/decorations/upload.mjs [id]` → Storage + Firestore catalog. Needs **`gcloud auth application-default login`** first (not done yet).
- Prompt patterns are in the plan (Task 11 Step 1): decorations frame an EMPTY centre circle (middle 60% clear), flat #00FF00 bg (or pure black for emissive); stickers centred with thick white outline on #00FF00.

**Order — do not skip the gate:**
1. Spike ONLY `toy-kitty-ears` (decoration) + `toy-im-in` (sticker). Process both and SHOW the user the WebPs.
2. **User review gate.** If fur edges key badly → switch to anime/pixel treatment or black-bg luma key, tune `colorkey` similarity in `process.mjs`.
3. Then the remaining 48 in pack batches of ~12, reviewing each batch.
4. Publish with `upload.mjs`.

Art may be colourful (the monochrome rule is for app UI only).

## 2. Then ship (Task 12)

- `firebase deploy --only firestore:rules,storage`
- `npx tsc --noEmit && npx jest --maxWorkers=2 && npm run test:rules` (last known: jest 240/240, rules 86/86 on the branch; rules test needs `JAVA_HOME="C:\Program Files\Android\Android Studio\jbr"`).
- Build **vc15** (`eas build -p android --profile production`), device-test, merge `feat/decorations-stickers` → `main`.
- **User rule: do NOT build/ship vc15 until the Higgsfield art is done.** Everything else on the branch (motion pass, tutorial, maps preview, reviews sheet, themes, screen reorg, rating fix…) ships with it.
- Check free disk first (`Get-PSDrive C`) — C: hit 0 GB once; see memory `reference_disk_space.md`.

## 3. Also queued for the app (after/with vc15, user hasn't prioritised)

The **website** got these on 2026-09-26; the **app** doesn't have them yet:
- Live location sharing with friends (`liveLocations/{uid}`, viewers-gated; toggle `users.shareLocation`, audience `users.locationViewers`), friend pins + friend card. Rules already deployed.
- Place search-as-you-type (`placesQuery` callable, deployed) with thumbnails.
- Region tags ("Suburb · City") — places now return `area/city/region` from `placesSearch`.
- Full-screen place view with reviews (app already has `VenueReviewsSheet`).
- App bug: `dateTimestamp` of web-created plans is a Firestore Timestamp but the app does `new Date(plan.dateTimestamp)` (it writes ISO strings) → countdowns/calendar wrong for web plans. One-line normaliser.
- Settings toggles showInSearch/privateProfile are saved but never enforced on mobile.

Places category accuracy (Music/Gaming/Art, no supermarkets) is server-side and already live for the app.

## 4. Web state (for reference)

`Documents/quorum-web`, branch `main`, last commit `7395b93`, deployed to quorums.co.za
(`npm run build && firebase deploy --only hosting`). Headless visual QA scripts
lived in the old session scratchpad; recreate with puppeteer-core + installed
Chrome against `npx vite preview --port 4173` if needed.

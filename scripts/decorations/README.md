# Decoration & sticker pipeline

1. **Generate** each item with Higgsfield and save the clip as `raw/<id>.mp4` (ids from `manifest.json`). Art goes on a flat pure green `#00FF00` background, or pure black for glowing items (`"bg": "black"` in the manifest). Decorations frame an empty centred circle (where the profile photo goes).
2. **Process:** `node scripts/decorations/process.mjs <id>` writes `out/<kind>/<id>.webp` (animated, transparent) and `<id>-still.webp`. Watch for the size warning and look at the result.
3. **Publish:** `node scripts/decorations/upload.mjs <id>` uploads to Storage and upserts the Firestore catalog. Needs Application Default Credentials (`gcloud auth application-default login`).

`raw/` and `out/` are gitignored. To retire an item, set `active: false` on its Firestore doc — users who already chose it keep it; it disappears from the pickers.

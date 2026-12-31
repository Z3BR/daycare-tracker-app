---
description: Build, PWA/APK packaging, and data compatibility invariants for Daycare Tracker.
---

# Daycare Tracker Project Rules

- **Single Release Command:** After any UI, JS, or CSS change, bump `CACHE_NAME` in `public/sw.js` and run `npm run pwa:release` so `dist/`, Capacitor `android/` & `ios/`, `docs/` (GitHub Pages / `zzninety7.com`), and `docs/downloads/Daycare-Tracker-v1.0.0.apk` stay in sync.
- **No APK in `public/` or `dist/`:** Never place `.apk` binaries inside `public/` or `dist/`; `scripts/build-pwa-release.mjs` copies the compiled APK into `docs/downloads/` after `cap sync` so the APK is never bundled inside itself.
- **Relative Paths Only:** Keep all asset, manifest, service worker, and download links relative (`./`) so `docs/` can be deployed directly to `zzninety7.com/daycare/` or GitHub Pages without edits.
- **Preserve Existing Data & Privacy Policy:** Keep `STORAGE_KEY = 'daycare_tracker_v1'` backwards-compatible with existing user data, and preserve `docs/privacy-policy.html` during builds.
- **Centralized Support URL:** Update payment/tip links only via `SUPPORT_URL` in `src/app.js` (currently `https://ko-fi.com/zzninety7`).
- **Native Dialogs & Offline Verification:** Keep modals as native `<dialog class="app-dialog" closedby="any">` elements with the iOS Safari pointer fallback, and verify offline reload via Service Worker before pushing.

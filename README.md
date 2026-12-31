# Daycare Tracker — Native Android & iOS App

A 100% offline, privacy-first mobile app for parents and caregivers to track daycare attendance, custom daily rates, pay periods, daily notes, and payment invoices — built with **Capacitor 7 + Vite** for **Google Play** and the **Apple App Store** ($0.99 paid app).

## Native Mobile Features
- **Durable On-Device Storage** (`@capacitor/preferences`): Saves attendance, notes, rates, cycles, and payment records to native `SharedPreferences` (Android) / `NSUserDefaults` (iOS) with seamless migration from `localStorage`.
- **Tactile Haptics** (`@capacitor/haptics`): Light tap feedback on calendar squares, medium haptic confirmation on touch-and-hold payment logging, and success/warning haptics on saves and deletes.
- **CSV & JSON Export / Restore** (`@capacitor/share` + `@capacitor/filesystem`): Export payment invoices or attendance logs as CSV spreadsheets (ideal for Dependent Care FSA / tax records) or share/restore full JSON backups via the native iOS/Android Share Sheet.
- **Native Polish** (`@capacitor/status-bar`, `@capacitor/splash-screen`, `@capacitor/app`): Theme-synced status bar, dark-slate branded splash screen, adaptive/App Store icons, and Android hardware Back button handling.
- **Zero-Fee Tip / Support Button (Ko-fi)**: Includes a tasteful Ko-fi support button (`https://ko-fi.com/zzninety7`) on the Calendar and Backup & Export modal — customize the URL in one place via `SUPPORT_URL` in `src/app.js`.
- **App Store Compliance**: Includes `ios/App/App/PrivacyInfo.xcprivacy` (Apple Privacy Manifest), `ITSAppUsesNonExemptEncryption = false`, and a ready-to-host Privacy Policy at `docs/privacy-policy.html`.

## Project Structure
- `index.html`, `src/app.js`, `src/styles.css` — App UI, PWA install banner/modal & logic
- `src/native.js` — Capacitor native plugin bridge (with automatic browser fallback)
- `public/` — Web App Manifest (`manifest.webmanifest`), offline Service Worker (`sw.js`), and PWA icons
- `docs/` — **Ready-to-deploy PWA + Android `.apk` bundle** (live on GitHub Pages and drop-in ready for `zzninety7.com/daycare/`):
  - `docs/index.html`, `docs/manifest.webmanifest`, `docs/sw.js`, `docs/assets/`, `docs/icons/`
  - `docs/downloads/Daycare-Tracker-v1.0.0.apk` — Direct native Android `.apk` download
  - `docs/privacy-policy.html` — Privacy Policy page
- `android/` — Native Android Gradle project (`compileSdk 35`, `targetSdk 35`)
- `ios/` — Native iOS Xcode project (`App.xcodeproj`, `Podfile`, `PrivacyInfo.xcprivacy`)
- `assets/` — Master 1024×1024 icon, 512×512 Play Store icon, 1024×500 feature graphic, 2732×2732 splash, and App Store/Google Play screenshots
- `.github/workflows/build-mobile.yml` — Automated Android (APK/AAB) & iOS CI build workflow
- `STORE_PUBLISHING_GUIDE.md` — Optional guide if publishing later to Google Play & Apple App Store

## Quick Commands
```bash
npm install
npm run dev                  # Local browser preview
npm run pwa:release          # Build PWA + Android APK and package into docs/ (ready for zzninety7.com)
npm run cap:sync             # Build web assets & sync to android/ and ios/
npm run android:apk          # Build debug APK for testing on an Android device
npm run android:aab          # Build Play Store App Bundle (.aab)
npx cap open android         # Open in Android Studio
npx cap open ios             # Open in Xcode (macOS)
```

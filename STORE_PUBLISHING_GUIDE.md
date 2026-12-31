# Publishing Daycare Tracker ($0.99 Paid App) to Google Play & Apple App Store

This project wraps **Daycare Tracker** as a native **Android** and **iOS** app using **Capacitor 7** with:
- 100% bundled offline web assets (no remote server required)
- Durable native device storage (`@capacitor/preferences` — `SharedPreferences` on Android, `NSUserDefaults` on iOS)
- Native haptic feedback (`@capacitor/haptics`)
- Dark/Light native status bar sync (`@capacitor/status-bar`)
- Branded launch splash screens & adaptive/App Store icons (`assets/`)
- Native OS Share Sheet exports (`@capacitor/share` + `@capacitor/filesystem`) for **CSV Payment Invoices** (great for tax / Dependent Care FSA claims), **CSV Attendance Logs**, and **JSON Full Backup & Restore**
- Native Android hardware Back button handling (`@capacitor/app`)
- Apple Privacy Manifest (`ios/App/App/PrivacyInfo.xcprivacy`) and Export Compliance (`ITSAppUsesNonExemptEncryption = false`)

---

## Step 0: Verify Your App ID & Privacy Policy URL

1. Your App ID / Bundle ID is pre-configured as **`com.z3br.daycaretracker`** across:
   - `capacitor.config.json` (`appId`)
   - `android/app/build.gradle` (`namespace` and `applicationId`)
   - `ios/App/App.xcodeproj/project.pbxproj` (`PRODUCT_BUNDLE_IDENTIFIER`)
   *(You can change it anytime before your first store upload if you prefer a custom domain.)*
2. Your Privacy Policy page is at `docs/privacy-policy.html` (and hosted via GitHub Pages at `https://z3br.github.io/daycare-tracker-app/privacy-policy.html`). Feel free to add a personal support email in `docs/privacy-policy.html` if desired.

---

## Part 1: Publishing to Google Play Store ($0.99 Paid App)

### Prerequisites
- **Google Play Console** account ($25 one-time registration fee): https://play.google.com/console
- **Google Payments / Merchant Profile** linked in Play Console → *Settings → Payments profile* (required to sell a paid app and receive payouts).

### 1. Create a Permanent Upload Keystore (Keep Safe Forever!)
Run once on your computer (never commit `.jks` or `keystore.properties` to Git):
```bash
keytool -genkey -v \
  -keystore android/daycare-upload-key.jks \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -alias daycare-upload
```
Copy `android/keystore.properties.example` to `android/keystore.properties` and fill in your passwords.

### 2. Build the Signed Play Store Bundle (`.aab`)
```bash
npm run cap:sync:android
./android/gradlew -p android bundleRelease
```
Your upload file will be at:
`android/app/build/outputs/bundle/release/app-release.aab`

*(For direct testing on an Android phone via USB/download, build the APK with `./android/gradlew -p android assembleDebug` → `android/app/build/outputs/apk/debug/app-debug.apk`.)*

### 3. Configure $0.99 Paid Pricing in Google Play Console
> **IMPORTANT:** In Google Play Console, you **MUST** set the app to **Paid ($0.99)** **before** publishing your first release. Google Play does **not** allow switching a free app to a paid app later.

1. Click **Create app** → Name: **Daycare Tracker**, Type: **App**, Pricing: **Paid**.
2. Go to **Monetize with Play → Products → App pricing** → Click **Set price** → Enter **`0.99` USD** (Google auto-converts local prices and taxes per country).
3. Complete the **App content** checklist:
   - **Privacy Policy URL**: your hosted `privacy-policy.html` URL.
   - **Data Safety**: select **No** ("Does your app collect or share any of the required user data types?").
   - **Ads**: **No, my app does not contain ads**.
   - **Target Audience**: Adults / Parents & Caregivers (18+ or 13+, *not* directed at children under 13).
4. Upload Store Listing graphics:
   - App icon (512×512 PNG): ready at `assets/play-store-icon-512.png`
   - Feature graphic (1024×500 PNG) + 2–8 phone screenshots
5. Upload `app-release.aab` under **Testing → Closed testing** (note: personal Play Console accounts created after Nov 2023 must run a 14-day closed test with at least 12 opted-in testers before **Production** unlocks).

---

## Part 2: Publishing to Apple App Store ($0.99 Paid App)

### Prerequisites
- **Apple Developer Program** membership ($99/year): https://developer.apple.com/programs/
- A **Mac with Xcode** (or a cloud Mac CI service like Codemagic / MacStadium / Xcode Cloud) to archive and upload the signed iOS build.

### 1. Complete the Paid Applications Agreement (Required for $0.99 Pricing)
1. Log in to **App Store Connect** (https://appstoreconnect.apple.com).
2. Go to **Business → Agreements** and accept the **Paid Applications Agreement**.
3. Complete your **Banking** and **Tax** forms. Until this is **Active**, paid price tiers cannot be published.

### 2. Create the App & Set $0.99 Price
1. Go to **Apps → "+" → New App**:
   - Platform: **iOS**
   - Name: **Daycare Tracker**
   - Bundle ID: your unique Bundle ID (registered in Apple Developer Portal → Identifiers)
   - SKU: e.g. `daycare-tracker-001`
2. Go to **Monetization → Pricing and Availability** → Click **Add Pricing** → Base Country: **United States** → Select **$0.99** → Apply to all 175 storefronts.
3. Go to **App Privacy**:
   - Paste your Privacy Policy URL.
   - Answer **No, we do not collect data from this app**.

### 3. Open & Archive in Xcode (on a Mac)
```bash
npm install
npm run cap:sync:ios
npx cap open ios
```
Inside Xcode:
1. Select the **App** project → Target **App** → **Signing & Capabilities** → select your Apple Developer **Team** and unique **Bundle Identifier**.
2. Confirm `ios/App/App/PrivacyInfo.xcprivacy` appears in **Build Phases → Copy Bundle Resources** (if not listed, drag `PrivacyInfo.xcprivacy` from the Project Navigator into Copy Bundle Resources).
3. Select **Any iOS Device (arm64)** as the build destination.
4. Click **Product → Archive** → once finished, click **Distribute App → App Store Connect → Upload**.

### 4. Tips to Pass Apple App Store Review (Guideline 4.2) Smoothly
In App Store Connect → **App Review Information → Notes**, include a brief note like:
> "Daycare Tracker is a completely offline utility for parents and caregivers. Tap any calendar date to cycle attendance rates ($0 / $75 / $100, customizable under Rates), tap the corner note icon to record daily notes, or press-and-hold any date to log a payment invoice. Use the Export button in the top bar to generate CSV spreadsheets (for Dependent Care FSA / tax reimbursement) or full JSON backups via the native iOS Share Sheet."

---

## Development Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Preview the app locally in a browser |
| `npm run build` | Build production web assets into `dist/` |
| `npm run cap:sync` | Build & sync web assets + plugins into both `android/` and `ios/` |
| `python3 scripts/generate-assets.py` | Regenerate all Android & iOS icons and splash screens |
| `./android/gradlew -p android assembleDebug` | Build an installable Android test `.apk` |
| `./android/gradlew -p android bundleRelease` | Build a Google Play `.aab` bundle |

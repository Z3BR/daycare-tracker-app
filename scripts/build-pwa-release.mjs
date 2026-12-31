#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const distDir = path.join(root, 'dist');
const docsDir = path.join(root, 'docs');
const apkSrc = path.join(root, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
const apkDestDir = path.join(docsDir, 'downloads');
const apkDest = path.join(apkDestDir, 'Daycare-Tracker-v1.0.0.apk');

// Preserve existing privacy-policy.html in docs/
const privacyPath = path.join(docsDir, 'privacy-policy.html');
const privacyBackup = fs.existsSync(privacyPath) ? fs.readFileSync(privacyPath, 'utf8') : null;

// Clean old generated assets in docs/ while keeping privacy-policy.html
for (const entry of ['assets', 'icons', 'index.html', 'manifest.webmanifest', 'sw.js']) {
  fs.rmSync(path.join(docsDir, entry), { recursive: true, force: true });
}

fs.mkdirSync(docsDir, { recursive: true });
fs.cpSync(distDir, docsDir, { recursive: true });

if (privacyBackup !== null) {
  fs.writeFileSync(privacyPath, privacyBackup, 'utf8');
}

// Collect hashed Vite assets so the Service Worker pre-caches 100% of JS/CSS on first install
const assetsDir = path.join(docsDir, 'assets');
const assetFiles = fs.existsSync(assetsDir)
  ? fs.readdirSync(assetsDir).filter((f) => !f.startsWith('.')).map((f) => `./assets/${f}`)
  : [];

const swPath = path.join(docsDir, 'sw.js');
if (fs.existsSync(swPath)) {
  let swCode = fs.readFileSync(swPath, 'utf8');
  const injectedEntries = assetFiles.map((f) => `  '${f}'`).join(',\n');
  if (injectedEntries) {
    swCode = swCode.replace(
      "  './icons/icon-maskable-512.png'\n];",
      `  './icons/icon-maskable-512.png',\n${injectedEntries}\n];`
    );
    fs.writeFileSync(swPath, swCode, 'utf8');
  }
}

// Copy compiled Android APK into docs/downloads/ (outside dist/ so Capacitor never bundles APK inside APK)
if (fs.existsSync(apkSrc)) {
  fs.mkdirSync(apkDestDir, { recursive: true });
  fs.copyFileSync(apkSrc, apkDest);
  const mb = (fs.statSync(apkDest).size / (1024 * 1024)).toFixed(2);
  console.log(`Copied Android APK (${mb} MB) -> docs/downloads/Daycare-Tracker-v1.0.0.apk`);
} else {
  console.warn('Warning: Android APK not found at', apkSrc);
}

console.log(`Assembled deployable PWA into docs/ (${assetFiles.length} Vite assets pre-cached in sw.js)`);

import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Preferences } from '@capacitor/preferences';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export const isNative = Capacitor.isNativePlatform();
export const platform = Capacitor.getPlatform(); // 'ios' | 'android' | 'web'

const memoryFallback = {};

function readLocalStorage(key) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch (_) {}
  return Object.prototype.hasOwnProperty.call(memoryFallback, key)
    ? memoryFallback[key]
    : null;
}

function writeLocalStorage(key, value) {
  memoryFallback[key] = value;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch (_) {}
}

/**
 * Durable cross-platform storage:
 * Uses native NSUserDefaults (iOS) / SharedPreferences (Android) via Capacitor Preferences
 * so OS WebView storage eviction never wipes user data, while keeping localStorage in sync.
 */
export async function loadPersistedData(key) {
  if (isNative) {
    try {
      const { value } = await Preferences.get({ key });
      if (value) {
        writeLocalStorage(key, value);
        return value;
      }
      // Migrate any existing localStorage data into native Preferences on first launch
      const legacy = readLocalStorage(key);
      if (legacy) {
        await Preferences.set({ key, value: legacy });
        return legacy;
      }
      return null;
    } catch (_) {
      return readLocalStorage(key);
    }
  }
  return readLocalStorage(key);
}

export function savePersistedData(key, value) {
  writeLocalStorage(key, value);
  if (isNative) {
    Preferences.set({ key, value }).catch(() => {});
  }
}

export function hapticTap() {
  if (!isNative) return;
  Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
}

export function hapticHold() {
  if (!isNative) return;
  Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
}

export function hapticSuccess() {
  if (!isNative) return;
  Haptics.notification({ type: NotificationType.Success }).catch(() => {});
}

export function hapticWarning() {
  if (!isNative) return;
  Haptics.notification({ type: NotificationType.Warning }).catch(() => {});
}

export async function syncNativeStatusBar(darkMode) {
  if (!isNative) return;
  try {
    await StatusBar.setStyle({ style: darkMode ? Style.Dark : Style.Light });
    if (platform === 'android') {
      await StatusBar.setBackgroundColor({ color: darkMode ? '#0f172a' : '#ffffff' });
    }
  } catch (_) {}
}

export async function hideNativeSplash() {
  if (!isNative) return;
  try {
    await SplashScreen.hide();
  } catch (_) {}
}

export function registerNativeBackButton(onBack) {
  if (!isNative) return;
  App.addListener('backButton', ({ canGoBack }) => {
    const handled = onBack();
    if (!handled && !canGoBack) {
      App.exitApp().catch(() => {});
    }
  });
}

/**
 * Exports a UTF-8 text file (JSON backup or CSV report):
 * - On iOS/Android: writes to cache and opens the native OS Share Sheet.
 * - On Web: triggers a browser file download.
 */
export async function exportTextFile({ filename, content, mimeType, title, dialogTitle }) {
  if (isNative) {
    const written = await Filesystem.writeFile({
      path: filename,
      data: content,
      directory: Directory.Cache,
      encoding: Encoding.UTF8
    });
    await Share.share({
      title: title || filename,
      url: written.uri,
      dialogTitle: dialogTitle || title || 'Share File'
    });
    return true;
  }

  const blob = new Blob([content], { type: mimeType || 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

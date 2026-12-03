// Bundled into the website and the phone app (not the claude.ai preview).
// window.RANative: phone features (background GPS, voice, vibration, screen on).
// window.RACloud:  the Supabase client factory for accounts and cloud storage.
import { Capacitor, registerPlugin } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";
import { KeepAwake } from "@capacitor-community/keep-awake";
import { TextToSpeech } from "@capacitor-community/text-to-speech";
import { LocalNotifications } from "@capacitor/local-notifications";
import { App } from "@capacitor/app";
import { createClient } from "@supabase/supabase-js";

const BackgroundGeolocation = registerPlugin("BackgroundGeolocation");
const isNative = Capacitor.isNativePlatform();

window.RANative = {
  isNative,
  platform: Capacitor.getPlatform(),
  // Starts GPS that keeps running with the screen locked (Android shows a "Recording your run" notification).
  // Returns a function that stops it.
  watchLocation(onFix, onErr) {
    let id = null, stopped = false;
    (async () => {
      try {
        // Android 13+ needs notification permission for the tracking notification
        if (Capacitor.getPlatform() === "android") {
          try { const p = await LocalNotifications.checkPermissions(); if (p.display !== "granted") await LocalNotifications.requestPermissions(); } catch {}
        }
        id = await BackgroundGeolocation.addWatcher({
          backgroundTitle: "Run Atlas is recording your run",
          backgroundMessage: "Tap to go back to your run.",
          requestPermissions: true, stale: false, distanceFilter: 0
        }, (loc, err) => {
          if (err) { onErr({ code: err.code === "NOT_AUTHORIZED" ? "denied" : "nofix" }); return; }
          if (!loc) return;
          onFix({ lat: loc.latitude, lng: loc.longitude, acc: loc.accuracy, alt: loc.altitude, speed: loc.speed, t: loc.time || Date.now() });
        });
        if (stopped) BackgroundGeolocation.removeWatcher({ id });
      } catch (e) { onErr({ code: "nofix" }); }
    })();
    return () => { stopped = true; if (id) BackgroundGeolocation.removeWatcher({ id }); };
  },
  openLocationSettings() { try { BackgroundGeolocation.openSettings(); } catch {} },
  async keepAwake(on) { try { on ? await KeepAwake.keepAwake() : await KeepAwake.allowSleep(); } catch {} },
  async haptic(kind) {
    try {
      if (kind === "split") await Haptics.notification({ type: NotificationType.Success });
      else if (kind === "long") await Haptics.impact({ style: ImpactStyle.Heavy });
      else await Haptics.impact({ style: ImpactStyle.Light });
    } catch {}
  },
  async speak(text) {
    try { await TextToSpeech.stop(); await TextToSpeech.speak({ text, lang: "en-IN", rate: 1.0, category: "playback" }); } catch {}
  },
  onBack(fn) { if (isNative) App.addListener("backButton", fn); },
  leave() { try { App.minimizeApp(); } catch {} }
};

window.RACloud = { createClient };

import { useEffect, useState, useCallback } from "react";
import { base44 } from "@/api/base44Client";

// VAPID public key (generated for this app — paired with the private key stored as a secret)
const VAPID_PUBLIC_KEY = "BMBpTXGhlZnXx0XZMNaRbOlnRshfzAqIwO0eD5s8ffD9BWE7legurx0YUDkrdQfmX03PDFdx2FmpACu0IArhVdc";
const SW_PATH = "/sw.js";

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const output = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    output[i] = rawData.charCodeAt(i);
  }
  return output;
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

// On iPhone, Web Push works only in the installed Home Screen web app.
function unsupportedMessage() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (ios && !window.matchMedia("(display-mode: standalone)").matches && !navigator.standalone) {
    return "Open EED in Safari, tap Share > Add to Home Screen, and open the EED icon to enable alerts.";
  }
  return "Push notifications are unavailable on this device or browser.";
}

function currentPermission() {
  return typeof Notification !== "undefined" ? Notification.permission : "unsupported";
}

// Layout and Inbox can mount together; share concurrent subscription registration.
let registrationInFlight;
async function syncDevice() {
  if (registrationInFlight) return registrationInFlight;
  registrationInFlight = (async () => {
    if (currentPermission() !== "granted" || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      throw new Error(unsupportedMessage());
    }
    await navigator.serviceWorker.register(SW_PATH, { scope: "/", updateViaCache: "none" });
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
    }
    const {data} = await base44.functions.invoke("subscribeToPush", {
      endpoint: sub.endpoint,
      p256dh: arrayBufferToBase64(sub.getKey("p256dh")),
      auth: arrayBufferToBase64(sub.getKey("auth")),
      user_agent: navigator.userAgent,
    });
    if (!data?.success) throw new Error("Your notification subscription could not be saved. Try again.");
    return sub;
  })();
  try { return await registrationInFlight; }
  finally { registrationInFlight = undefined; }
}

export default function usePushNotifications() {
  const [permission, setPermission] = useState(currentPermission);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);

  const sync = useCallback(async () => {
    setPermission(currentPermission());
    if (currentPermission() !== "granted") { setSubscribed(false); return null; }
    try {
      const sub = await syncDevice();
      setSubscribed(true);
      return sub;
    } catch (_) {
      setSubscribed(false);
      return null;
    }
  }, []);

  useEffect(() => {
    if ("serviceWorker" in navigator && "PushManager" in window && currentPermission() !== "unsupported") {
      // Install the worker even before permission, and refresh the server record on reopen.
      if (currentPermission() === "granted") void sync();
      else navigator.serviceWorker.register(SW_PATH, {scope:"/", updateViaCache:"none"}).catch(() => {});
    }
    const onVisible = () => { if (!document.hidden) void sync(); };
    const onWorkerMessage = event => { if (event.data?.type === "ELITE_PUSH_REFRESH") void sync(); };
    document.addEventListener("visibilitychange", onVisible);
    navigator.serviceWorker?.addEventListener("message", onWorkerMessage);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      navigator.serviceWorker?.removeEventListener("message", onWorkerMessage);
    };
  }, [sync]);

  const enable = useCallback(async () => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || currentPermission() === "unsupported") {
      throw new Error(unsupportedMessage());
    }
    let result = currentPermission();
    if (result === "default") result = await Notification.requestPermission();
    setPermission(result);
    if (result !== "granted") {
      throw new Error("Notifications are blocked. In iPhone Settings > Notifications > EED, turn on Allow Notifications.");
    }
    const sub = await sync();
    if (!sub) throw new Error("Could not register this device for alerts. Reopen the EED app and try again.");
    return sub;
  }, [sync]);

  const requestPermission = useCallback(async () => {
    setBusy(true);
    try { await enable(); return true; }
    finally { setBusy(false); }
  }, [enable]);

  const sendTest = useCallback(async () => {
    setBusy(true);
    try {
      const sub = await enable();
      const {data} = await base44.functions.invoke("sendPushNotification", {endpoint: sub.endpoint});
      if (!data?.configured) throw new Error("Portal push configuration is unavailable.");
      if (!data?.sent) throw new Error("The push service did not accept the test. Reopen EED and try again.");
      return true;
    } finally { setBusy(false); }
  }, [enable]);

  return { permission, subscribed, busy, requestPermission, sendTest };
}

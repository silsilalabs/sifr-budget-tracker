import { useSyncExternalStore } from "react";

/**
 * Registers `/sw.js` in production builds only (never in `vite dev`),
 * and invokes `onUpdateAvailable` when a new service worker is waiting
 * to activate.
 */
export function registerServiceWorker(
  onUpdateAvailable: (applyUpdate: () => void) => void,
): () => void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) {
    return () => {};
  }

  let cancelled = false;
  let reloading = false;
  let registrationRef: ServiceWorkerRegistration | null = null;
  const hadController = Boolean(navigator.serviceWorker.controller);

  const applyUpdate = () => {
    const waiting = registrationRef?.waiting;
    if (waiting) {
      waiting.postMessage({ type: "SKIP_WAITING" });
    }
  };

  const onControllerChange = () => {
    if (!hadController || reloading) return;
    reloading = true;
    window.location.reload();
  };

  navigator.serviceWorker.addEventListener(
    "controllerchange",
    onControllerChange,
  );

  // A tab left open for days would otherwise keep running an old build. Look
  // for a new one hourly while the tab is on screen, and when one is waiting,
  // switch to it while the tab is hidden (nobody is mid-typing then; queued
  // changes are kept on the device and survive the reload).
  let updateWaiting = false;
  const applyIfHidden = () => {
    if (updateWaiting && document.visibilityState === "hidden") applyUpdate();
  };
  const onVisibility = () => {
    if (document.visibilityState === "visible") void registrationRef?.update().catch(() => {});
    applyIfHidden();
  };
  document.addEventListener("visibilitychange", onVisibility);
  const updateTimer = window.setInterval(() => {
    if (document.visibilityState === "visible") void registrationRef?.update().catch(() => {});
  }, 60 * 60_000);
  const announce = () => {
    updateWaiting = true;
    onUpdateAvailable(applyUpdate);
    applyIfHidden();
  };

  navigator.serviceWorker
    .register("/sw.js", { scope: "/" })
    .then((registration) => {
      if (cancelled) return;
      registrationRef = registration;

      if (registration.waiting && navigator.serviceWorker.controller) {
        announce();
      }

      registration.addEventListener("updatefound", () => {
        const next = registration.installing;
        if (!next) return;
        next.addEventListener("statechange", () => {
          if (
            next.state === "installed" &&
            navigator.serviceWorker.controller &&
            !cancelled
          ) {
            announce();
          }
        });
      });
    })
    .catch(() => {
      // Service worker registration failure should never break the app.
    });

  return () => {
    cancelled = true;
    document.removeEventListener("visibilitychange", onVisibility);
    window.clearInterval(updateTimer);
    navigator.serviceWorker.removeEventListener(
      "controllerchange",
      onControllerChange,
    );
  };
}

function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnlineSnapshot() {
  return typeof navigator === "undefined" ? true : navigator.onLine;
}

export function useOnlineStatus(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    getOnlineSnapshot,
    () => true,
  );
}

/**
 * The app doesn't offer to install itself. Chrome on Android would otherwise
 * show its own "Add to Home screen" bar, so this quietly declines that offer.
 * Someone who wants the app can still install it from the browser's menu.
 */
export function suppressInstallPrompt(): () => void {
  const onPrompt = (e: Event) => e.preventDefault();
  window.addEventListener("beforeinstallprompt", onPrompt);
  return () => window.removeEventListener("beforeinstallprompt", onPrompt);
}

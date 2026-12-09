/* global MessageType, sendMessage, getSettings, YtAdSkipper, YtNextSuggester, YtPlaybackApplier */

const SOURCE = "yt-ext-playback";

/** @type {chrome.runtime.Port | null} */
let keepAlivePort = null;

/** @type {number | null} */
let keepAliveTimer = null;

/**
 * Marks the document so styles and future features can detect the extension.
 * @returns {void}
 */
function markPage() {
  document.documentElement.dataset.ytExtension = "ready";
}

/**
 * Applies feature toggles to all content modules / MAIN bridge.
 * @param {{
 *   autoSkipAd: boolean,
 *   autoNextSuggestion: boolean,
 *   autoPlaybackPrefs: boolean,
 *   preferredQuality: string,
 *   preferredSpeed: number
 * }} settings - Current settings.
 * @returns {void}
 */
function applySettings(settings) {
  if (globalThis.YtAdSkipper) {
    globalThis.YtAdSkipper.setEnabled(Boolean(settings.autoSkipAd));
  }
  if (globalThis.YtNextSuggester) {
    globalThis.YtNextSuggester.setEnabled(Boolean(settings.autoNextSuggestion));
  }
  if (globalThis.YtPlaybackApplier) {
    globalThis.YtPlaybackApplier.configure({
      enabled: Boolean(settings.autoPlaybackPrefs),
      preferredQuality: settings.preferredQuality,
      preferredSpeed: settings.preferredSpeed,
      autoSkipAd: Boolean(settings.autoSkipAd),
    });
  }
}

/**
 * Runs one ad-skip + next-suggestion pass and nudges the MAIN bridge.
 * @returns {void}
 */
function runFeatureTick() {
  if (globalThis.YtAdSkipper && typeof globalThis.YtAdSkipper.tick === "function") {
    globalThis.YtAdSkipper.tick();
  } else if (globalThis.YtAdSkipper) {
    globalThis.YtAdSkipper.tryClickSkip();
  }
  if (globalThis.YtNextSuggester && typeof globalThis.YtNextSuggester.tick === "function") {
    globalThis.YtNextSuggester.tick();
  } else if (globalThis.YtNextSuggester) {
    globalThis.YtNextSuggester.tryClickNextSuggestion();
  }
  window.postMessage({ source: SOURCE, type: "tick" }, "*");
}

/**
 * Listens for settings changes from the popup or other contexts.
 * @returns {void}
 */
function watchSettingsChanges() {
  const api = globalThis.extApi || (typeof browser !== "undefined" ? browser : chrome);
  api.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "sync") {
      return;
    }
    const keys = [
      "autoSkipAd",
      "autoNextSuggestion",
      "autoPlaybackPrefs",
      "preferredQuality",
      "preferredSpeed",
      "enabled",
    ];
    if (!keys.some((key) => Boolean(changes[key]))) {
      return;
    }
    const prefsTouched = ["autoPlaybackPrefs", "preferredQuality", "preferredSpeed"].some(
      (key) => Boolean(changes[key])
    );
    void getSettings().then((settings) => {
      applySettings(settings);
      if (
        prefsTouched &&
        settings.autoPlaybackPrefs &&
        globalThis.YtPlaybackApplier &&
        typeof globalThis.YtPlaybackApplier.applyOnce === "function"
      ) {
        globalThis.YtPlaybackApplier.applyOnce();
      }
    });
  });
}

/**
 * Handles runtime messages from the service worker (alarm ticks).
 * @returns {void}
 */
function watchRuntimeMessages() {
  const api = globalThis.extApi || (typeof browser !== "undefined" ? browser : chrome);
  api.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== MessageType.CONTENT_TICK) {
      return;
    }
    runFeatureTick();
    sendResponse({ ok: true });
  });
}

/**
 * Opens (or re-opens) a keepalive port so the SW stays warm while watching.
 * @returns {void}
 */
function connectKeepAlive() {
  const api = globalThis.extApi || (typeof browser !== "undefined" ? browser : chrome);
  try {
    if (keepAlivePort) {
      try {
        keepAlivePort.disconnect();
      } catch {
        // ignore
      }
      keepAlivePort = null;
    }
    keepAlivePort = api.runtime.connect({ name: "yt-ext-keepalive" });
    keepAlivePort.onDisconnect.addListener(() => {
      keepAlivePort = null;
      // Reconnect after SW restart.
      window.setTimeout(connectKeepAlive, 2000);
    });
  } catch {
    keepAlivePort = null;
  }
}

/**
 * Sends a lightweight ping on the keepalive port.
 * @returns {void}
 */
function pingKeepAlive() {
  if (!keepAlivePort) {
    connectKeepAlive();
    return;
  }
  try {
    keepAlivePort.postMessage({ type: "ping", at: Date.now(), hidden: document.hidden });
  } catch {
    connectKeepAlive();
  }
}

/**
 * Starts keepalive + registers this tab with the service worker.
 * @returns {Promise<void>}
 */
async function startBackgroundSupport() {
  connectKeepAlive();
  if (keepAliveTimer !== null) {
    window.clearInterval(keepAliveTimer);
  }
  // Page timers throttle in background; still useful while audible / recently audible.
  keepAliveTimer = window.setInterval(pingKeepAlive, document.hidden ? 20000 : 15000);

  document.addEventListener(
    "visibilitychange",
    () => {
      pingKeepAlive();
      if (keepAliveTimer !== null) {
        window.clearInterval(keepAliveTimer);
      }
      keepAliveTimer = window.setInterval(pingKeepAlive, document.hidden ? 20000 : 15000);
      if (!document.hidden) {
        runFeatureTick();
      }
    },
    true
  );

  try {
    await sendMessage({ type: MessageType.WATCH_TAB });
  } catch {
    // SW asleep; port connect + alarms still help once it wakes.
  }
}

/**
 * Bootstraps the content script on YouTube pages.
 * @returns {Promise<void>}
 */
async function init() {
  const settings = await getSettings();
  markPage();
  watchSettingsChanges();
  watchRuntimeMessages();
  applySettings(settings);

  // Always push saved quality/speed onto this page (new tab / fresh link).
  if (
    settings.autoPlaybackPrefs &&
    globalThis.YtPlaybackApplier &&
    typeof globalThis.YtPlaybackApplier.applyOnce === "function"
  ) {
    globalThis.YtPlaybackApplier.applyOnce();
    window.setTimeout(() => {
      globalThis.YtPlaybackApplier.applyOnce();
    }, 2000);
  }

  await startBackgroundSupport();

  try {
    await sendMessage({ type: MessageType.PING });
  } catch {
    // Service worker may be asleep; features can retry later.
  }

  runFeatureTick();
}

void init();

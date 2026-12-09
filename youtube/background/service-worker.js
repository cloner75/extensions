/* global MessageType, onMessage, getSettings, setSettings */

importScripts(
  "../shared/browser-api.js",
  "../shared/messaging.js",
  "../shared/storage.js"
);

/** Alarm name for coarse background ticks to YouTube tabs. */
const TICK_ALARM = "yt-ext-content-tick";

/** @type {Set<number>} */
const watchedTabIds = new Set();

/**
 * Returns the extension API object.
 * @returns {typeof chrome}
 */
function api() {
  return globalThis.extApi || chrome;
}

/**
 * Ensures the repeating tick alarm exists (1 minute is Chrome's reliable minimum).
 * @returns {void}
 */
function ensureTickAlarm() {
  const alarms = api().alarms;
  if (!alarms) {
    return;
  }
  void alarms.create(TICK_ALARM, { periodInMinutes: 1 });
}

/**
 * Asks a tab's content scripts to run one ad/next tick.
 * @param {number} tabId - Target tab id.
 * @returns {Promise<void>}
 */
async function tickTab(tabId) {
  try {
    await api().tabs.sendMessage(tabId, { type: MessageType.CONTENT_TICK });
  } catch {
    watchedTabIds.delete(tabId);
  }
}

/**
 * Ticks all known YouTube watch tabs (alarm-driven; survives page timer throttle).
 * @returns {Promise<void>}
 */
async function tickWatchedTabs() {
  const ids = [...watchedTabIds];
  for (const tabId of ids) {
    await tickTab(tabId);
  }

  // Also discover open YouTube watch tabs in case content did not register yet.
  try {
    const tabs = await api().tabs.query({
      url: ["*://www.youtube.com/watch*", "*://youtube.com/watch*"],
    });
    for (const tab of tabs) {
      if (typeof tab.id === "number") {
        watchedTabIds.add(tab.id);
        await tickTab(tab.id);
      }
    }
  } catch {
    // tabs permission may be missing on older builds; watched set still works.
  }
}

/**
 * Handles runtime messages from the popup and content scripts.
 * @param {{ type: string, payload?: unknown }} message - Incoming message.
 * @param {chrome.runtime.MessageSender} sender - Message sender.
 * @returns {Promise<unknown>}
 */
async function handleMessage(message, sender) {
  switch (message.type) {
    case MessageType.PING:
      return { pong: true, at: Date.now() };
    case MessageType.GET_SETTINGS:
      return getSettings();
    case MessageType.SET_SETTINGS:
      return setSettings(
        /** @type {Partial<{
          autoSkipAd: boolean,
          autoNextSuggestion: boolean,
          autoPlaybackPrefs: boolean,
          preferredQuality: string,
          preferredSpeed: number
        }>} */ (message.payload || {})
      );
    case MessageType.WATCH_TAB: {
      if (sender.tab && typeof sender.tab.id === "number") {
        watchedTabIds.add(sender.tab.id);
        ensureTickAlarm();
      }
      return { watching: true };
    }
    default:
      throw new Error(`Unknown message type: ${message.type}`);
  }
}

/**
 * Runs one-time setup when the extension is installed or updated.
 * @param {chrome.runtime.InstalledDetails} details - Install event details.
 * @returns {Promise<void>}
 */
async function onInstalled(details) {
  if (details.reason === "install") {
    await setSettings({
      autoSkipAd: true,
      autoNextSuggestion: true,
      autoPlaybackPrefs: true,
      preferredQuality: "auto",
      preferredSpeed: 1,
    });
  }
  ensureTickAlarm();
}

onMessage(handleMessage);

const ext = api();
ext.runtime.onInstalled.addListener((details) => {
  void onInstalled(details);
});

if (ext.alarms) {
  ext.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === TICK_ALARM) {
      void tickWatchedTabs();
    }
  });
  ensureTickAlarm();
}

/**
 * Keeps the service worker alive while a YouTube tab holds a port open.
 * Ports reset the SW idle timer when messages flow or the port stays connected.
 */
ext.runtime.onConnect.addListener((port) => {
  if (port.name !== "yt-ext-keepalive") {
    return;
  }
  if (port.sender && port.sender.tab && typeof port.sender.tab.id === "number") {
    watchedTabIds.add(port.sender.tab.id);
  }
  ensureTickAlarm();

  /**
   * Handles keepalive heartbeats from content scripts.
   * @param {{ type?: string }} message - Port message.
   * @returns {void}
   */
  function onPortMessage(message) {
    if (message && message.type === "ping") {
      port.postMessage({ type: "pong", at: Date.now() });
    }
  }

  port.onMessage.addListener(onPortMessage);
  port.onDisconnect.addListener(() => {
    if (port.sender && port.sender.tab && typeof port.sender.tab.id === "number") {
      // Keep tab id for alarms; removal happens on failed sendMessage.
    }
  });
});

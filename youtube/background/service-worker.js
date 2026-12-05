/* global MessageType, onMessage, getSettings, setSettings */

importScripts(
  "../shared/browser-api.js",
  "../shared/messaging.js",
  "../shared/storage.js"
);

/**
 * Handles runtime messages from the popup and content scripts.
 * @param {{ type: string, payload?: unknown }} message - Incoming message.
 * @returns {Promise<unknown>}
 */
async function handleMessage(message) {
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
}

onMessage(handleMessage);

const api = globalThis.extApi || chrome;
api.runtime.onInstalled.addListener((details) => {
  void onInstalled(details);
});

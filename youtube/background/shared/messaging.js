/**
 * Message type constants used across the extension.
 * @readonly
 * @enum {string}
 */
const MessageType = Object.freeze({
  PING: "PING",
  GET_SETTINGS: "GET_SETTINGS",
  SET_SETTINGS: "SET_SETTINGS",
  /** Service worker → content: run one feature tick (alarms / keepalive). */
  CONTENT_TICK: "CONTENT_TICK",
  /** Content → service worker: register YouTube tab for background ticks. */
  WATCH_TAB: "WATCH_TAB",
});

/**
 * Sends a runtime message and returns the response.
 * @param {{ type: string, payload?: unknown }} message - Message envelope.
 * @returns {Promise<unknown>}
 */
async function sendMessage(message) {
  const api = globalThis.extApi || (typeof browser !== "undefined" ? browser : chrome);
  return api.runtime.sendMessage(message);
}

/**
 * Registers a runtime message listener with async handler support.
 * @param {(message: { type: string, payload?: unknown }, sender: chrome.runtime.MessageSender) => Promise<unknown> | unknown} handler
 * @returns {void}
 */
function onMessage(handler) {
  const api = globalThis.extApi || (typeof browser !== "undefined" ? browser : chrome);
  api.runtime.onMessage.addListener((message, sender, sendResponse) => {
    Promise.resolve(handler(message, sender))
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) =>
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        })
      );
    return true;
  });
}

globalThis.MessageType = MessageType;
globalThis.sendMessage = sendMessage;
globalThis.onMessage = onMessage;

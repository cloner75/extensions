/**
 * SW copy of ../shared/browser-api.js (MV3 importScripts cannot reliably use `../` or getURL).
 * Keep in sync with youtube/shared/browser-api.js.
 * @type {typeof chrome}
 */
const ext = typeof browser !== "undefined" ? browser : chrome;

/**
 * Exposes the unified extension API on `globalThis` for shared modules.
 * @returns {typeof chrome}
 */
function getExtApi() {
  return ext;
}

globalThis.extApi = getExtApi();

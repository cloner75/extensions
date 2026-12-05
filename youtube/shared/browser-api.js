/**
 * Cross-browser extension API shim (`browser` preferred, `chrome` fallback).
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

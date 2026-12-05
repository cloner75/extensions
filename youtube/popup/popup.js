/* global MessageType, sendMessage, getSettings, setSettings */

/**
 * Updates the status line in the popup.
 * @param {string} text - Status text to show.
 * @returns {void}
 */
function setStatus(text) {
  const el = document.getElementById("status");
  if (el) {
    el.textContent = text;
  }
}

/**
 * Syncs the enabled checkbox with stored settings.
 * @returns {Promise<void>}
 */
async function loadUi() {
  const settings = await getSettings();
  const toggle = /** @type {HTMLInputElement | null} */ (document.getElementById("enabled"));
  if (toggle) {
    toggle.checked = Boolean(settings.enabled);
  }
  setStatus(settings.enabled ? "Active on YouTube" : "Paused");
}

/**
 * Persists the enabled toggle and refreshes status text.
 * @param {Event} event - Change event from the checkbox.
 * @returns {Promise<void>}
 */
async function onEnabledChange(event) {
  const target = /** @type {HTMLInputElement} */ (event.target);
  await setSettings({ enabled: target.checked });
  await sendMessage({
    type: MessageType.SET_SETTINGS,
    payload: { enabled: target.checked },
  }).catch(() => undefined);
  setStatus(target.checked ? "Active on YouTube" : "Paused");
}

/**
 * Initializes popup UI and event handlers.
 * @returns {Promise<void>}
 */
async function initPopup() {
  await loadUi();
  const toggle = document.getElementById("enabled");
  if (toggle) {
    toggle.addEventListener("change", (event) => {
      void onEnabledChange(event);
    });
  }
}

void initPopup();

/* global MessageType, sendMessage, getSettings, YtAdSkipper, YtNextSuggester, YtPlaybackApplier */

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
    void getSettings().then((settings) => {
      applySettings(settings);
    });
  });
}

/**
 * Bootstraps the content script on YouTube pages.
 * @returns {Promise<void>}
 */
async function init() {
  const settings = await getSettings();
  markPage();
  watchSettingsChanges();
  applySettings(settings);

  try {
    await sendMessage({ type: MessageType.PING });
  } catch {
    // Service worker may be asleep; features can retry later.
  }
}

void init();

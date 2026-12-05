/* global MessageType, sendMessage, getSettings */

/**
 * Marks the document so styles and future features can detect the extension.
 * @returns {void}
 */
function markPage() {
  document.documentElement.dataset.ytExtension = "ready";
}

/**
 * Bootstraps the content script on YouTube pages.
 * @returns {Promise<void>}
 */
async function init() {
  const settings = await getSettings();
  markPage();

  if (!settings.enabled) {
    return;
  }

  try {
    await sendMessage({ type: MessageType.PING });
  } catch {
    // Service worker may be asleep; features can retry later.
  }
}

void init();

/**
 * Default extension settings persisted in `storage.sync`.
 * @type {Readonly<{ enabled: boolean }>}
 */
const DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
});

/**
 * Reads settings from sync storage, merging with defaults.
 * @returns {Promise<{ enabled: boolean }>}
 */
async function getSettings() {
  const api = globalThis.extApi || (typeof browser !== "undefined" ? browser : chrome);
  const stored = await api.storage.sync.get(DEFAULT_SETTINGS);
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
  };
}

/**
 * Writes a partial settings update to sync storage.
 * @param {Partial<{ enabled: boolean }>} partial - Fields to update.
 * @returns {Promise<{ enabled: boolean }>}
 */
async function setSettings(partial) {
  const api = globalThis.extApi || (typeof browser !== "undefined" ? browser : chrome);
  const next = {
    ...(await getSettings()),
    ...partial,
  };
  await api.storage.sync.set(next);
  return next;
}

globalThis.DEFAULT_SETTINGS = DEFAULT_SETTINGS;
globalThis.getSettings = getSettings;
globalThis.setSettings = setSettings;

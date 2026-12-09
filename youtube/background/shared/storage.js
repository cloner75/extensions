/**
 * Allowed YouTube quality ids used by the player API.
 * @type {ReadonlyArray<string>}
 */
const QUALITY_OPTIONS = Object.freeze([
  "auto",
  "tiny",
  "small",
  "medium",
  "large",
  "hd720",
  "hd1080",
  "hd1440",
  "hd2160",
]);

/**
 * Allowed playback speed multipliers.
 * @type {ReadonlyArray<number>}
 */
const SPEED_OPTIONS = Object.freeze([0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]);

/**
 * Allowed UI locales.
 * @type {ReadonlyArray<"fa" | "en">}
 */
const LOCALE_OPTIONS = Object.freeze(["fa", "en"]);

/**
 * Default extension settings persisted in `storage.sync`.
 * @type {Readonly<{
 *   autoSkipAd: boolean,
 *   autoNextSuggestion: boolean,
 *   autoPlaybackPrefs: boolean,
 *   preferredQuality: string,
 *   preferredSpeed: number,
 *   locale: "fa" | "en"
 * }>}
 */
const DEFAULT_SETTINGS = Object.freeze({
  autoSkipAd: true,
  autoNextSuggestion: true,
  autoPlaybackPrefs: true,
  preferredQuality: "auto",
  preferredSpeed: 1,
  locale: "fa",
});

/**
 * Coerces a quality value to a known option.
 * @param {unknown} value - Raw quality value.
 * @returns {string}
 */
function normalizeQuality(value) {
  return QUALITY_OPTIONS.includes(/** @type {string} */ (value))
    ? /** @type {string} */ (value)
    : DEFAULT_SETTINGS.preferredQuality;
}

/**
 * Coerces a speed value to a known option.
 * @param {unknown} value - Raw speed value.
 * @returns {number}
 */
function normalizeSpeed(value) {
  const num = Number(value);
  return SPEED_OPTIONS.includes(num) ? num : DEFAULT_SETTINGS.preferredSpeed;
}

/**
 * Coerces a locale value to `fa` or `en`.
 * @param {unknown} value - Raw locale value.
 * @returns {"fa" | "en"}
 */
function normalizeLocale(value) {
  return LOCALE_OPTIONS.includes(/** @type {"fa" | "en"} */ (value))
    ? /** @type {"fa" | "en"} */ (value)
    : DEFAULT_SETTINGS.locale;
}

/**
 * Normalizes raw storage values, including legacy `enabled` migration.
 * @param {Record<string, unknown>} stored - Raw values from sync storage.
 * @returns {{
 *   autoSkipAd: boolean,
 *   autoNextSuggestion: boolean,
 *   autoPlaybackPrefs: boolean,
 *   preferredQuality: string,
 *   preferredSpeed: number,
 *   locale: "fa" | "en"
 * }}
 */
function normalizeSettings(stored) {
  const legacyEnabled =
    typeof stored.enabled === "boolean" ? stored.enabled : undefined;

  return {
    autoSkipAd:
      typeof stored.autoSkipAd === "boolean"
        ? stored.autoSkipAd
        : legacyEnabled !== undefined
          ? legacyEnabled
          : DEFAULT_SETTINGS.autoSkipAd,
    autoNextSuggestion:
      typeof stored.autoNextSuggestion === "boolean"
        ? stored.autoNextSuggestion
        : DEFAULT_SETTINGS.autoNextSuggestion,
    autoPlaybackPrefs:
      typeof stored.autoPlaybackPrefs === "boolean"
        ? stored.autoPlaybackPrefs
        : DEFAULT_SETTINGS.autoPlaybackPrefs,
    preferredQuality: normalizeQuality(stored.preferredQuality),
    preferredSpeed: normalizeSpeed(stored.preferredSpeed),
    locale: normalizeLocale(stored.locale),
  };
}

/**
 * Reads settings from sync storage, merging with defaults.
 * @returns {Promise<{
 *   autoSkipAd: boolean,
 *   autoNextSuggestion: boolean,
 *   autoPlaybackPrefs: boolean,
 *   preferredQuality: string,
 *   preferredSpeed: number,
 *   locale: "fa" | "en"
 * }>}
 */
async function getSettings() {
  const api = globalThis.extApi || (typeof browser !== "undefined" ? browser : chrome);
  const stored = await api.storage.sync.get({
    ...DEFAULT_SETTINGS,
    enabled: undefined,
  });
  return normalizeSettings(stored);
}

/**
 * Writes a partial settings update to sync storage.
 * @param {Partial<{
 *   autoSkipAd: boolean,
 *   autoNextSuggestion: boolean,
 *   autoPlaybackPrefs: boolean,
 *   preferredQuality: string,
 *   preferredSpeed: number,
 *   locale: "fa" | "en"
 * }>} partial - Fields to update.
 * @returns {Promise<{
 *   autoSkipAd: boolean,
 *   autoNextSuggestion: boolean,
 *   autoPlaybackPrefs: boolean,
 *   preferredQuality: string,
 *   preferredSpeed: number,
 *   locale: "fa" | "en"
 * }>}
 */
async function setSettings(partial) {
  const api = globalThis.extApi || (typeof browser !== "undefined" ? browser : chrome);
  const next = {
    ...(await getSettings()),
    ...partial,
  };
  next.preferredQuality = normalizeQuality(next.preferredQuality);
  next.preferredSpeed = normalizeSpeed(next.preferredSpeed);
  next.locale = normalizeLocale(next.locale);
  await api.storage.sync.set(next);
  return next;
}

globalThis.QUALITY_OPTIONS = QUALITY_OPTIONS;
globalThis.SPEED_OPTIONS = SPEED_OPTIONS;
globalThis.LOCALE_OPTIONS = LOCALE_OPTIONS;
globalThis.DEFAULT_SETTINGS = DEFAULT_SETTINGS;
globalThis.getSettings = getSettings;
globalThis.setSettings = setSettings;

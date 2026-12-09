/* global MessageType, sendMessage, getSettings, setSettings, t */

/** @type {"fa" | "en"} */
let currentLocale = "fa";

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
 * Human-readable quality label for status text.
 * @param {string} quality - Stored quality id.
 * @returns {string}
 */
function qualityLabel(quality) {
  const map = {
    auto: "Auto",
    tiny: "144p",
    small: "240p",
    medium: "360p",
    large: "480p",
    hd720: "720p",
    hd1080: "1080p",
    hd1440: "1440p",
    hd2160: "4K",
  };
  return map[quality] || quality;
}

/**
 * Builds a short status summary from current settings.
 * @param {{
 *   autoSkipAd: boolean,
 *   autoNextSuggestion: boolean,
 *   autoPlaybackPrefs: boolean,
 *   preferredQuality: string,
 *   preferredSpeed: number
 * }} settings - Current settings.
 * @returns {string}
 */
function statusFromSettings(settings) {
  const strings = t(currentLocale);
  const parts = [];
  if (settings.autoSkipAd) {
    parts.push(strings.statusSkip);
  }
  if (settings.autoNextSuggestion) {
    parts.push(strings.statusNext);
  }
  if (settings.autoPlaybackPrefs) {
    parts.push(`${qualityLabel(settings.preferredQuality)} / ${settings.preferredSpeed}x`);
  }
  return parts.length ? `${strings.activePrefix}: ${parts.join(" · ")}` : strings.allOff;
}

/**
 * Applies locale to document direction and all `data-i18n` nodes.
 * @param {"fa" | "en"} locale - UI locale.
 * @returns {void}
 */
function applyLocale(locale) {
  currentLocale = locale;
  const strings = t(locale);
  const root = document.documentElement;
  root.lang = locale;
  root.dir = locale === "fa" ? "rtl" : "ltr";

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (key && strings[key]) {
      el.textContent = strings[key];
    }
  });

  document.querySelectorAll("[data-i18n-option]").forEach((el) => {
    const key = el.getAttribute("data-i18n-option");
    if (key && strings[key]) {
      el.textContent = strings[key];
    }
  });

  const faBtn = document.getElementById("langFa");
  const enBtn = document.getElementById("langEn");
  if (faBtn) {
    faBtn.textContent = strings.langFa;
    faBtn.classList.toggle("is-active", locale === "fa");
  }
  if (enBtn) {
    enBtn.textContent = strings.langEn;
    enBtn.classList.toggle("is-active", locale === "en");
  }
}

/**
 * Syncs form controls with stored settings.
 * @returns {Promise<void>}
 */
async function loadUi() {
  const settings = await getSettings();
  applyLocale(settings.locale);

  /** @type {Array<[string, boolean]>} */
  const toggles = [
    ["autoSkipAd", settings.autoSkipAd],
    ["autoNextSuggestion", settings.autoNextSuggestion],
    ["autoPlaybackPrefs", settings.autoPlaybackPrefs],
  ];
  for (const [id, value] of toggles) {
    const el = /** @type {HTMLInputElement | null} */ (document.getElementById(id));
    if (el) {
      el.checked = Boolean(value);
    }
  }

  const quality = /** @type {HTMLSelectElement | null} */ (
    document.getElementById("preferredQuality")
  );
  const speed = /** @type {HTMLSelectElement | null} */ (document.getElementById("preferredSpeed"));
  if (quality) {
    quality.value = settings.preferredQuality;
  }
  if (speed) {
    speed.value = String(settings.preferredSpeed);
  }

  setStatus(statusFromSettings(settings));
}

/**
 * Persists a partial settings update and refreshes status/locale.
 * @param {Record<string, unknown>} partial - Fields to update.
 * @returns {Promise<void>}
 */
async function savePartial(partial) {
  const settings = await setSettings(partial);
  if (partial.locale) {
    applyLocale(settings.locale);
  }
  await sendMessage({
    type: MessageType.SET_SETTINGS,
    payload: partial,
  }).catch(() => undefined);
  setStatus(statusFromSettings(settings));
}

/**
 * Binds a checkbox to a boolean settings key.
 * @param {string} elementId - Checkbox element id.
 * @param {string} key - Setting key.
 * @returns {void}
 */
function bindToggle(elementId, key) {
  const el = document.getElementById(elementId);
  if (!el) {
    return;
  }
  el.addEventListener("change", (event) => {
    const target = /** @type {HTMLInputElement} */ (event.target);
    void savePartial({ [key]: target.checked });
  });
}

/**
 * Binds a select to a settings key.
 * @param {string} elementId - Select element id.
 * @param {string} key - Setting key.
 * @param {"string" | "number"} valueType - How to coerce the select value.
 * @returns {void}
 */
function bindSelect(elementId, key, valueType) {
  const el = document.getElementById(elementId);
  if (!el) {
    return;
  }
  el.addEventListener("change", (event) => {
    const target = /** @type {HTMLSelectElement} */ (event.target);
    const value = valueType === "number" ? Number(target.value) : target.value;
    const prefsToggle = /** @type {HTMLInputElement | null} */ (
      document.getElementById("autoPlaybackPrefs")
    );
    if (prefsToggle) {
      prefsToggle.checked = true;
    }
    // Changing quality/speed should always turn the feature on and apply now.
    void savePartial({ [key]: value, autoPlaybackPrefs: true });
  });
}

/**
 * Binds FA/EN language buttons.
 * @returns {void}
 */
function bindLocaleSwitch() {
  document.querySelectorAll(".lang-switch__btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const locale = /** @type {"fa" | "en"} */ (btn.getAttribute("data-locale") || "fa");
      void savePartial({ locale });
    });
  });
}

/**
 * Initializes popup UI and event handlers.
 * @returns {Promise<void>}
 */
async function initPopup() {
  await loadUi();
  bindToggle("autoSkipAd", "autoSkipAd");
  bindToggle("autoNextSuggestion", "autoNextSuggestion");
  bindToggle("autoPlaybackPrefs", "autoPlaybackPrefs");
  bindSelect("preferredQuality", "preferredQuality", "string");
  bindSelect("preferredSpeed", "preferredSpeed", "number");
  bindLocaleSwitch();
}

void initPopup();

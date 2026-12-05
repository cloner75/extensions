/**
 * Lightweight FA/EN dictionary for the popup UI.
 * @type {Readonly<Record<"fa" | "en", Record<string, string>>>}
 */
const I18N = Object.freeze({
  fa: {
    title: "ابزار یوتیوب",
    loading: "در حال بارگذاری…",
    activePrefix: "فعال",
    allOff: "همه خاموش",
    skipTitle: "رد کردن تبلیغ",
    skipHint: "کلیک خودکار روی Skip Ad",
    nextTitle: "پیشنهاد بعدی",
    nextHint: "رفتن خودکار به ویدیوی بعدی",
    prefsTitle: "کیفیت و سرعت",
    prefsHint: "اعمال روی هر ویدیو",
    quality: "کیفیت",
    speed: "سرعت",
    qualityAuto: "نرمال (Auto)",
    speedNormal: "نرمال (1x)",
    langFa: "فا",
    langEn: "EN",
    statusSkip: "رد تبلیغ",
    statusNext: "پیشنهاد بعدی",
  },
  en: {
    title: "YouTube Tools",
    loading: "Loading…",
    activePrefix: "On",
    allOff: "All off",
    skipTitle: "Skip ads",
    skipHint: "Auto-click Skip Ad",
    nextTitle: "Next suggestion",
    nextHint: "Jump to Up next automatically",
    prefsTitle: "Quality & speed",
    prefsHint: "Apply on every video",
    quality: "Quality",
    speed: "Speed",
    qualityAuto: "Normal (Auto)",
    speedNormal: "Normal (1x)",
    langFa: "FA",
    langEn: "EN",
    statusSkip: "Skip Ad",
    statusNext: "Next",
  },
});

/**
 * Returns translated strings for a locale.
 * @param {"fa" | "en"} locale - UI locale.
 * @returns {Record<string, string>}
 */
function t(locale) {
  return I18N[locale] || I18N.en;
}

globalThis.I18N = I18N;
globalThis.t = t;

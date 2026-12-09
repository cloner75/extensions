/**
 * Pushes playback preferences into the MAIN-world bridge only when they change.
 */
(function playbackApplierModule() {
  const SOURCE = "yt-ext-playback";

  /** @type {{
   *   enabled: boolean,
   *   preferredQuality: string,
   *   preferredSpeed: number,
   *   autoSkipAd: boolean
   * }} */
  let state = {
    enabled: false,
    preferredQuality: "auto",
    preferredSpeed: 1,
    autoSkipAd: true,
  };

  /** @type {string} */
  let lastSentSignature = "";

  /**
   * Builds a compact signature for the current prefs payload.
   * @returns {string}
   */
  function signature() {
    return [
      state.autoSkipAd ? 1 : 0,
      state.enabled ? 1 : 0,
      state.preferredQuality,
      state.preferredSpeed,
    ].join("|");
  }

  /**
   * Sends the latest config snapshot to MAIN world when needed.
   * @param {boolean} force - Send even if unchanged.
   * @returns {void}
   */
  function pushConfig(force) {
    const nextSignature = signature();
    if (!force && nextSignature === lastSentSignature) {
      return;
    }
    lastSentSignature = nextSignature;

    window.postMessage(
      {
        source: SOURCE,
        type: "set-config",
        config: {
          autoSkipAd: state.autoSkipAd,
          autoPlaybackPrefs: state.enabled,
          preferredQuality: state.preferredQuality,
          preferredSpeed: state.preferredSpeed,
        },
      },
      "*"
    );
  }

  /**
   * Updates local state and pushes it to the bridge.
   * @param {{
   *   enabled?: boolean,
   *   preferredQuality?: string,
   *   preferredSpeed?: number,
   *   autoSkipAd?: boolean
   * }} config - Partial config from content bootstrap.
   * @returns {void}
   */
  function configure(config) {
    state = {
      enabled: config.enabled !== undefined ? Boolean(config.enabled) : state.enabled,
      preferredQuality: config.preferredQuality || state.preferredQuality,
      preferredSpeed:
        config.preferredSpeed !== undefined
          ? Number(config.preferredSpeed) || 1
          : state.preferredSpeed,
      autoSkipAd:
        config.autoSkipAd !== undefined ? Boolean(config.autoSkipAd) : state.autoSkipAd,
    };
    pushConfig(true);
  }

  /**
   * Forces one immediate preference sync.
   * @returns {void}
   */
  function applyOnce() {
    pushConfig(true);
    window.postMessage({ source: SOURCE, type: "apply-prefs-now" }, "*");
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || !event.data || event.data.source !== SOURCE) {
      return;
    }
    if (event.data.type === "bridge-ready") {
      pushConfig(true);
      // Bridge boots at document_start; re-apply saved prefs for this link.
      if (state.enabled) {
        window.postMessage({ source: SOURCE, type: "apply-prefs-now" }, "*");
      }
    }
  });

  globalThis.YtPlaybackApplier = {
    configure,
    applyOnce,
  };
})();

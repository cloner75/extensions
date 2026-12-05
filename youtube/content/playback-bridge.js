/**
 * MAIN-world engine: fast ad skip + one-shot quality/speed apply per video.
 */
(function playbackBridge() {
  const SOURCE = "yt-ext-playback";

  /** @type {{
   *   autoSkipAd: boolean,
   *   autoPlaybackPrefs: boolean,
   *   preferredQuality: string,
   *   preferredSpeed: number
   * }} */
  let config = {
    autoSkipAd: true,
    autoPlaybackPrefs: true,
    preferredQuality: "auto",
    preferredSpeed: 1,
  };

  /** Video id / key that already received quality+speed prefs. */
  let appliedVideoKey = "";

  /** @type {string} */
  let retryVideoKey = "";

  /** @type {number} */
  let retryCount = 0;

  /** @type {boolean} */
  let qualityMenuBusy = false;

  /** @type {number | null} */
  let applyTimer = null;

  /**
   * Returns the YouTube player element/API when present.
   * @returns {(HTMLElement & Record<string, Function>) | null}
   */
  function getPlayer() {
    const el =
      document.getElementById("movie_player") ||
      document.querySelector(".html5-video-player");
    return /** @type {(HTMLElement & Record<string, Function>) | null} */ (el);
  }

  /**
   * Returns whether an ad is currently playing.
   * @returns {boolean}
   */
  function isAdPlaying() {
    const player = getPlayer();
    if (!player) {
      return false;
    }
    return (
      player.classList.contains("ad-showing") ||
      player.classList.contains("ad-interrupting")
    );
  }

  /**
   * Stable key for the current watch page video.
   * @returns {string}
   */
  function getVideoKey() {
    try {
      const url = new URL(location.href);
      const id = url.searchParams.get("v");
      if (id) {
        return id;
      }
      return `${url.pathname}${url.search}`;
    } catch {
      return location.href;
    }
  }

  /**
   * Returns the active video element.
   * @returns {HTMLVideoElement | null}
   */
  function getVideo() {
    const player = getPlayer();
    if (player) {
      const nested = player.querySelector("video");
      if (nested instanceof HTMLVideoElement) {
        return nested;
      }
    }
    const video = document.querySelector("video.html5-main-video, video");
    return video instanceof HTMLVideoElement ? video : null;
  }

  /**
   * Clicks every visible skip / close-ad control.
   * @returns {boolean}
   */
  function clickSkipButtons() {
    const selectors = [
      ".ytp-skip-ad-button",
      ".ytp-ad-skip-button-modern",
      ".ytp-ad-skip-button",
      ".ytp-ad-skip-button-container button",
      ".ytp-ad-skip-button-container",
      ".ytp-ad-overlay-close-button",
      'button[aria-label*="Skip" i]',
      'button[aria-label*="رد" i]',
    ];

    let clicked = false;
    for (const selector of selectors) {
      for (const node of document.querySelectorAll(selector)) {
        if (!(node instanceof HTMLElement)) {
          continue;
        }
        if (node.getAttribute("aria-hidden") === "true") {
          continue;
        }
        if (node.getAttribute("aria-disabled") === "true" || node.hasAttribute("disabled")) {
          continue;
        }
        const style = getComputedStyle(node);
        if (style.display === "none" || style.visibility === "hidden") {
          continue;
        }
        const rect = node.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) {
          continue;
        }
        node.click();
        clicked = true;
      }
    }
    return clicked;
  }

  /**
   * Mutes / speeds / seeks through the current ad as aggressively as possible.
   * @returns {void}
   */
  function crushAd() {
    if (!config.autoSkipAd || !isAdPlaying()) {
      return;
    }

    clickSkipButtons();

    const video = getVideo();
    if (!video) {
      return;
    }

    try {
      video.muted = true;
    } catch {
      // ignore
    }

    try {
      if (video.playbackRate < 16) {
        video.playbackRate = 16;
      }
    } catch {
      // ignore
    }

    try {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        if (video.currentTime < video.duration - 0.15) {
          video.currentTime = Math.max(0, video.duration - 0.05);
        }
      }
    } catch {
      // Some creatives block seeking until skip unlocks.
    }
  }

  /**
   * Applies preferred playback speed once.
   * @returns {void}
   */
  function applySpeed() {
    const video = getVideo();
    if (!video) {
      return;
    }
    const speed = Number(config.preferredSpeed) || 1;
    video.playbackRate = speed;
    const player = getPlayer();
    if (player && typeof player.setPlaybackRate === "function") {
      try {
        player.setPlaybackRate(speed);
      } catch {
        // ignore
      }
    }
  }

  /**
   * Tries the player API quality setters.
   * @param {string} quality - YouTube quality id.
   * @returns {boolean}
   */
  function applyQualityApi(quality) {
    const player = getPlayer();
    if (!player) {
      return false;
    }

    try {
      if (quality === "auto") {
        if (typeof player.setPlaybackQualityRange === "function") {
          player.setPlaybackQualityRange("tiny", "highres");
          return true;
        }
        return false;
      }
      if (typeof player.setPlaybackQualityRange === "function") {
        player.setPlaybackQualityRange(quality, quality);
      }
      if (typeof player.setPlaybackQuality === "function") {
        player.setPlaybackQuality(quality);
      }
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Returns whether an element is interactable on screen.
   * @param {Element | null} el - Candidate.
   * @returns {el is HTMLElement}
   */
  function isVisible(el) {
    if (!(el instanceof HTMLElement)) {
      return false;
    }
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  /**
   * Clicks a menu row whose text includes one of the labels.
   * @param {string[]} labels - Label fragments.
   * @returns {boolean}
   */
  function clickMenuLabel(labels) {
    const items = document.querySelectorAll(
      ".ytp-settings-menu .ytp-menuitem, .ytp-panel-menu .ytp-menuitem, .ytp-menuitem"
    );
    for (const item of items) {
      if (!isVisible(item)) {
        continue;
      }
      const text = (item.textContent || "").replace(/\s+/g, " ").trim();
      if (labels.some((label) => text.toLowerCase().includes(label.toLowerCase()))) {
        item.click();
        return true;
      }
    }
    return false;
  }

  /**
   * Promise-based delay helper.
   * @param {number} ms - Milliseconds to wait.
   * @returns {Promise<void>}
   */
  function wait(ms) {
    return new Promise((resolve) => {
      window.setTimeout(resolve, ms);
    });
  }

  /**
   * Opens the gear menu once and selects the preferred quality label.
   * @returns {Promise<boolean>}
   */
  async function applyQualityViaMenu() {
    if (config.preferredQuality === "auto" || qualityMenuBusy) {
      return false;
    }

    const settingsBtn = document.querySelector(".ytp-settings-button");
    if (!isVisible(settingsBtn)) {
      return false;
    }

    qualityMenuBusy = true;

    /** @type {Record<string, string[]>} */
    const labelsByQuality = {
      tiny: ["144p"],
      small: ["240p"],
      medium: ["360p"],
      large: ["480p"],
      hd720: ["720p"],
      hd1080: ["1080p"],
      hd1440: ["1440p", "1440"],
      hd2160: ["2160p", "4k", "4K"],
    };

    try {
      /** @type {HTMLElement} */ (settingsBtn).click();
      await wait(180);
      if (!clickMenuLabel(["Quality", "کیفیت"])) {
        if (isVisible(settingsBtn)) {
          /** @type {HTMLElement} */ (settingsBtn).click();
        }
        return false;
      }
      await wait(220);
      const labels = labelsByQuality[config.preferredQuality] || [];
      const picked = clickMenuLabel(labels);
      await wait(180);
      const menu = document.querySelector(".ytp-settings-menu");
      if (isVisible(menu) && isVisible(settingsBtn)) {
        /** @type {HTMLElement} */ (settingsBtn).click();
      }
      return picked;
    } finally {
      qualityMenuBusy = false;
    }
  }

  /**
   * Applies quality + speed exactly once for the current video.
   * @returns {Promise<void>}
   */
  async function applyPrefsForCurrentVideo() {
    if (!config.autoPlaybackPrefs) {
      return;
    }
    if (!location.pathname.startsWith("/watch")) {
      return;
    }
    if (isAdPlaying()) {
      return;
    }

    const videoKey = getVideoKey();
    if (!videoKey || appliedVideoKey === videoKey) {
      return;
    }

    // Reserve this video immediately so concurrent ticks don't re-open menus.
    appliedVideoKey = videoKey;

    applySpeed();
    applyQualityApi(config.preferredQuality || "auto");

    if (config.preferredQuality !== "auto") {
      const ok = await applyQualityViaMenu();
      if (!ok) {
        if (retryVideoKey !== videoKey) {
          retryVideoKey = videoKey;
          retryCount = 0;
        }
        retryCount += 1;
        if (retryCount <= 2) {
          // Player UI may not be ready yet — retry a couple of times only.
          appliedVideoKey = "";
          scheduleApply(1200);
        }
      }
    }
  }

  /**
   * Schedules a single delayed prefs apply (debounced).
   * @param {number} delayMs - Delay before attempting apply.
   * @returns {void}
   */
  function scheduleApply(delayMs) {
    if (applyTimer !== null) {
      window.clearTimeout(applyTimer);
    }
    applyTimer = window.setTimeout(() => {
      applyTimer = null;
      void applyPrefsForCurrentVideo();
    }, delayMs);
  }

  /**
   * Clears the per-video applied marker so prefs can run again.
   * @returns {void}
   */
  /**
   * Clears the per-video applied marker so prefs can run again.
   * @returns {void}
   */
  function resetAppliedMarker() {
    appliedVideoKey = "";
    retryVideoKey = "";
    retryCount = 0;
  }

  /**
   * One tick of the ad loop; also catches video changes without yt-navigate.
   * @returns {void}
   */
  function tick() {
    if (config.autoSkipAd) {
      crushAd();
    }

    if (!config.autoPlaybackPrefs) {
      return;
    }

    const videoKey = getVideoKey();
    if (videoKey && videoKey !== appliedVideoKey && !isAdPlaying()) {
      scheduleApply(400);
    }
  }

  /**
   * Handles config + command messages from the isolated content script.
   * @param {MessageEvent} event - Incoming message.
   * @returns {void}
   */
  function onMessage(event) {
    if (event.source !== window || !event.data || event.data.source !== SOURCE) {
      return;
    }

    if (event.data.type === "set-config") {
      const next = event.data.config || {};
      const prev = { ...config };
      config = {
        autoSkipAd: Boolean(next.autoSkipAd),
        autoPlaybackPrefs: Boolean(next.autoPlaybackPrefs),
        preferredQuality: String(next.preferredQuality || "auto"),
        preferredSpeed: Number(next.preferredSpeed) || 1,
      };

      const prefsChanged =
        prev.autoPlaybackPrefs !== config.autoPlaybackPrefs ||
        prev.preferredQuality !== config.preferredQuality ||
        prev.preferredSpeed !== config.preferredSpeed;

      // Only re-apply when the user actually changed prefs — not on heartbeats.
      if (prefsChanged && config.autoPlaybackPrefs) {
        resetAppliedMarker();
        scheduleApply(300);
      }
      return;
    }

    if (event.data.type === "skip-ad") {
      crushAd();
      return;
    }

    if (event.data.type === "apply-prefs-now") {
      resetAppliedMarker();
      scheduleApply(200);
    }
  }

  window.addEventListener("message", onMessage);

  // Ads need a tight loop; prefs are one-shot elsewhere.
  window.setInterval(tick, 100);

  document.addEventListener(
    "yt-navigate-finish",
    () => {
      resetAppliedMarker();
      scheduleApply(500);
    },
    true
  );

  window.postMessage({ source: SOURCE, type: "bridge-ready" }, "*");
})();

/**
 * MAIN-world engine: fast ad skip + one-shot quality/speed apply per video.
 * Prefer media events / MutationObserver over timers (background tabs throttle intervals).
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

  /** Video id that already got a successful (or final) quality apply. */
  let qualityAppliedKey = "";

  /** @type {string} */
  let qualityRetryKey = "";

  /** @type {number} */
  let qualityRetryCount = 0;

  /** @type {boolean} */
  let qualityMenuBusy = false;

  /** Tracks ad→content transition so we restore speed after skip crush. */
  let wasAdPlaying = false;

  /** Last video key observed — used to detect SPA / new-link navigation. */
  let lastSeenVideoKey = "";

  /** @type {number | null} */
  let applyTimer = null;

  /** @type {number | null} */
  let pollTimer = null;

  /** @type {MutationObserver | null} */
  let playerObserver = null;

  /** @type {HTMLVideoElement | null} */
  let boundVideo = null;

  /** @type {number} */
  let lastCrushAt = 0;

  /** @type {number | null} */
  let adBurstTimer = null;

  /** @type {boolean} */
  let cancelApiUsedThisAd = false;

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
   * Returns whether an ad is currently playing (class and/or player ad state).
   * @returns {boolean}
   */
  function isAdPlaying() {
    const player = getPlayer();
    if (!player) {
      return false;
    }
    if (
      player.classList.contains("ad-showing") ||
      player.classList.contains("ad-interrupting")
    ) {
      return true;
    }
    try {
      if (typeof player.getAdState === "function") {
        const adState = player.getAdState();
        // YouTube uses -1 for "no ad".
        if (typeof adState === "number" && adState !== -1) {
          return true;
        }
      }
    } catch {
      // ignore
    }
    return false;
  }

  /**
   * Whether the current URL is a playback page (watch / shorts / live).
   * @returns {boolean}
   */
  function isPlaybackPage() {
    const path = location.pathname || "";
    return (
      path.startsWith("/watch") ||
      path.startsWith("/shorts/") ||
      path.startsWith("/live/")
    );
  }

  /**
   * Stable key for the current playback page video.
   * @returns {string}
   */
  function getVideoKey() {
    try {
      const url = new URL(location.href);
      const id = url.searchParams.get("v");
      if (id) {
        return id;
      }
      const shortMatch = url.pathname.match(/^\/shorts\/([^/]+)/);
      if (shortMatch) {
        return shortMatch[1];
      }
      const liveMatch = url.pathname.match(/^\/live\/([^/]+)/);
      if (liveMatch) {
        return liveMatch[1];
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
   * Tries player-native ad cancel once per ad (cancelPlayback + resume content).
   * @returns {boolean}
   */
  function cancelAdViaPlayerApi() {
    if (cancelApiUsedThisAd) {
      return false;
    }
    const player = getPlayer();
    if (!player || !isAdPlaying()) {
      return false;
    }

    let acted = false;
    try {
      if (typeof player.cancelPlayback === "function") {
        player.cancelPlayback();
        acted = true;
      }
    } catch {
      // ignore
    }

    try {
      if (typeof player.playVideo === "function") {
        player.playVideo();
        acted = true;
      }
    } catch {
      // ignore
    }

    if (acted) {
      cancelApiUsedThisAd = true;
    }
    return acted;
  }

  /**
   * Mutes / speeds / seeks through the current ad as aggressively as possible.
   * @returns {void}
   */
  function crushAd() {
    if (!config.autoSkipAd || !isAdPlaying()) {
      cancelApiUsedThisAd = false;
      stopAdBurst();
      return;
    }

    lastCrushAt = Date.now();
    clickSkipButtons();
    cancelAdViaPlayerApi();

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
      // First ads often lack a finite duration until metadata loads — retry via burst.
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
   * Crushes the ad and starts a short burst while it remains active.
   * @returns {void}
   */
  function crushAdAndBurst() {
    if (!config.autoSkipAd || !isAdPlaying()) {
      cancelApiUsedThisAd = false;
      stopAdBurst();
      return;
    }
    crushAd();
    ensureAdBurst();
  }

  /**
   * Schedules a short burst of crush attempts while an ad is active.
   * Chained timeouts still help under background timer throttling when media events fire.
   * @returns {void}
   */
  function ensureAdBurst() {
    if (!config.autoSkipAd || adBurstTimer !== null) {
      return;
    }
    let remaining = 24;
    /**
     * Runs one burst tick then schedules the next while the ad continues.
     * @returns {void}
     */
    function burstTick() {
      adBurstTimer = null;
      if (!config.autoSkipAd || !isAdPlaying()) {
        cancelApiUsedThisAd = false;
        return;
      }
      crushAd();
      remaining -= 1;
      if (remaining > 0 && isAdPlaying()) {
        adBurstTimer = window.setTimeout(burstTick, document.hidden ? 250 : 80);
      }
    }
    adBurstTimer = window.setTimeout(burstTick, 40);
  }

  /**
   * Clears the ad burst scheduler.
   * @returns {void}
   */
  function stopAdBurst() {
    if (adBurstTimer !== null) {
      window.clearTimeout(adBurstTimer);
      adBurstTimer = null;
    }
  }

  /**
   * Advances to the next video via player API when possible.
   * @returns {boolean}
   */
  function playNextViaApi() {
    const player = getPlayer();
    if (!player) {
      return false;
    }
    try {
      if (typeof player.nextVideo === "function") {
        player.nextVideo();
        return true;
      }
    } catch {
      // ignore
    }
    return false;
  }

  /**
   * Preferred playback rate from config.
   * @returns {number}
   */
  function preferredSpeed() {
    const speed = Number(config.preferredSpeed);
    return Number.isFinite(speed) && speed > 0 ? speed : 1;
  }

  /**
   * Forces preferred playback speed onto the media element + player API.
   * Safe to call often; no-ops while an ad is crushing the rate.
   * @returns {boolean}
   */
  function enforceSpeed() {
    if (!config.autoPlaybackPrefs || isAdPlaying()) {
      return false;
    }
    const video = getVideo();
    if (!video) {
      return false;
    }
    const speed = preferredSpeed();
    let changed = false;
    try {
      if (Math.abs(video.playbackRate - speed) > 0.01) {
        video.playbackRate = speed;
        changed = true;
      }
    } catch {
      // ignore
    }
    const player = getPlayer();
    if (player && typeof player.setPlaybackRate === "function") {
      try {
        player.setPlaybackRate(speed);
        changed = true;
      } catch {
        // ignore
      }
    }
    return changed;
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

      let available = [];
      try {
        if (typeof player.getAvailableQualityLevels === "function") {
          available = player.getAvailableQualityLevels() || [];
        }
      } catch {
        available = [];
      }

      const target =
        available.includes(quality) || available.length === 0
          ? quality
          : available.includes("hd1080") && quality === "hd2160"
            ? "hd1080"
            : available[0];

      if (typeof player.setPlaybackQualityRange === "function") {
        player.setPlaybackQualityRange(target, target);
      }
      if (typeof player.setPlaybackQuality === "function") {
        player.setPlaybackQuality(target);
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
   * Readable label for a settings menu row.
   * @param {Element} item - Menu item node.
   * @returns {string}
   */
  function menuItemText(item) {
    const label = item.querySelector(".ytp-menuitem-label");
    const raw = (label && label.textContent) || item.textContent || "";
    return raw.replace(/\s+/g, " ").trim();
  }

  /**
   * Clicks a menu row matching any of the labels (exact / prefix preferred).
   * @param {string[]} labels - Label fragments.
   * @returns {boolean}
   */
  function clickMenuLabel(labels) {
    const items = [
      ...document.querySelectorAll(
        ".ytp-settings-menu .ytp-menuitem, .ytp-panel-menu .ytp-menuitem, .ytp-menuitem"
      ),
    ].filter((item) => isVisible(item));

    const normalizedLabels = labels.map((label) => label.toLowerCase());

    /** @type {(text: string, label: string) => boolean} */
    const matchers = [
      (text, label) => text === label,
      (text, label) => text.startsWith(label),
      (text, label) => text.includes(label),
    ];

    for (const matcher of matchers) {
      for (const label of normalizedLabels) {
        for (const item of items) {
          const text = menuItemText(item).toLowerCase();
          if (!text) {
            continue;
          }
          if (matcher(text, label)) {
            /** @type {HTMLElement} */ (item).click();
            return true;
          }
        }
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
   * Closes the player settings menu if it is open.
   * @returns {void}
   */
  function closeSettingsMenu() {
    const settingsBtn = document.querySelector(".ytp-settings-button");
    const menu = document.querySelector(".ytp-settings-menu");
    if (isVisible(menu) && isVisible(settingsBtn)) {
      /** @type {HTMLElement} */ (settingsBtn).click();
    }
  }

  /**
   * Opens the gear menu once and selects the preferred quality label.
   * @returns {Promise<boolean>}
   */
  async function applyQualityViaMenu() {
    if (config.preferredQuality === "auto" || qualityMenuBusy) {
      return config.preferredQuality === "auto";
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
      closeSettingsMenu();
      await wait(120);
      /** @type {HTMLElement} */ (settingsBtn).click();
      await wait(250);
      if (!clickMenuLabel(["Quality", "کیفیت"])) {
        closeSettingsMenu();
        return false;
      }
      await wait(280);
      const labels = labelsByQuality[config.preferredQuality] || [];
      const picked = clickMenuLabel(labels);
      await wait(200);
      closeSettingsMenu();
      return picked;
    } finally {
      qualityMenuBusy = false;
    }
  }

  /**
   * Applies quality (once per video) and always restores speed when safe.
   * @param {{ forceQuality?: boolean }} [options] - Force quality even if already applied.
   * @returns {Promise<void>}
   */
  async function applyPrefsForCurrentVideo(options) {
    const forceQuality = Boolean(options && options.forceQuality);
    if (!config.autoPlaybackPrefs) {
      return;
    }
    if (!isPlaybackPage()) {
      return;
    }

    const videoKey = getVideoKey();
    if (!videoKey) {
      return;
    }

    // Player / ads often not ready when a fresh link opens — retry shortly.
    if (isAdPlaying() || !getPlayer() || !getVideo()) {
      scheduleApply(600, options);
      return;
    }

    enforceSpeed();

    const quality = config.preferredQuality || "auto";
    if (!forceQuality && qualityAppliedKey === videoKey) {
      return;
    }

    applyQualityApi(quality);

    if (quality === "auto") {
      qualityAppliedKey = videoKey;
      return;
    }

    // Reserve while the menu runs so ticks don't open parallel menus.
    qualityAppliedKey = videoKey;
    const ok = await applyQualityViaMenu();
    // Menu can leave rate alone; pin speed again after UI work.
    enforceSpeed();

    if (!ok) {
      if (qualityRetryKey !== videoKey) {
        qualityRetryKey = videoKey;
        qualityRetryCount = 0;
      }
      qualityRetryCount += 1;
      if (qualityRetryCount <= 8) {
        qualityAppliedKey = "";
        scheduleApply(700 + qualityRetryCount * 350, options);
      }
    }
  }

  /**
   * Resets markers and schedules staggered applies for a newly opened video link.
   * @returns {void}
   */
  function onNewVideoNavigation() {
    resetAppliedMarker();
    boundVideo = null;
    if (playerObserver) {
      playerObserver.disconnect();
      playerObserver = null;
    }
    ensureVideoBindings();
    ensurePlayerObserver();
    if (!config.autoPlaybackPrefs) {
      tick();
      return;
    }
    enforceSpeed();
    // Staggered passes: player UI is often late after opening a link.
    scheduleApply(300, { forceQuality: true });
    window.setTimeout(() => {
      if (config.autoPlaybackPrefs && qualityAppliedKey !== getVideoKey()) {
        scheduleApply(0, { forceQuality: true });
      } else {
        enforceSpeed();
      }
    }, 1600);
    window.setTimeout(() => {
      if (config.autoPlaybackPrefs) {
        enforceSpeed();
        if (qualityAppliedKey !== getVideoKey()) {
          scheduleApply(0, { forceQuality: true });
        }
      }
    }, 3500);
    tick();
  }

  /**
   * Detects video-id changes even when yt-navigate events are missed.
   * @returns {void}
   */
  function watchVideoKeyChange() {
    if (!isPlaybackPage()) {
      lastSeenVideoKey = "";
      return;
    }
    const videoKey = getVideoKey();
    if (!videoKey) {
      return;
    }
    if (videoKey !== lastSeenVideoKey) {
      lastSeenVideoKey = videoKey;
      onNewVideoNavigation();
    }
  }

  /**
   * Schedules a single delayed prefs apply (debounced).
   * @param {number} delayMs - Delay before attempting apply.
   * @param {{ forceQuality?: boolean }} [options] - Passed to apply.
   * @returns {void}
   */
  function scheduleApply(delayMs, options) {
    if (applyTimer !== null) {
      window.clearTimeout(applyTimer);
    }
    applyTimer = window.setTimeout(() => {
      applyTimer = null;
      void applyPrefsForCurrentVideo(options);
    }, delayMs);
  }

  /**
   * Clears quality markers so prefs can run again on this / next video.
   * @returns {void}
   */
  function resetAppliedMarker() {
    qualityAppliedKey = "";
    qualityRetryKey = "";
    qualityRetryCount = 0;
  }

  /**
   * Handles ad start/end transitions for speed restore + quality apply.
   * @returns {void}
   */
  function onAdStateMaybeChanged() {
    const adNow = isAdPlaying();
    if (wasAdPlaying && !adNow) {
      // Ad crush sets rate to 16 — restore preferred speed immediately.
      enforceSpeed();
      scheduleApply(350);
    }
    wasAdPlaying = adNow;
  }

  /**
   * One tick of the ad loop; also catches video changes without yt-navigate.
   * @returns {void}
   */
  function tick() {
    ensureVideoBindings();
    ensurePlayerObserver();
    watchVideoKeyChange();

    if (config.autoSkipAd) {
      crushAdAndBurst();
    }

    onAdStateMaybeChanged();

    if (!config.autoPlaybackPrefs) {
      return;
    }

    if (isAdPlaying()) {
      return;
    }

    // Keep speed pinned even after ads / YouTube resets.
    enforceSpeed();

    const videoKey = getVideoKey();
    if (videoKey && videoKey !== qualityAppliedKey) {
      scheduleApply(400);
    }
  }

  /**
   * Handles media events that signal ad start / duration ready (works in background).
   * @returns {void}
   */
  function onVideoSignal() {
    if (config.autoSkipAd && isAdPlaying()) {
      crushAdAndBurst();
    }
  }

  /**
   * Attaches listeners to the current video element (re-binds when YouTube swaps nodes).
   * @returns {void}
   */
  function ensureVideoBindings() {
    const video = getVideo();
    if (!video || video === boundVideo) {
      return;
    }

    if (boundVideo) {
      boundVideo.removeEventListener("loadedmetadata", onVideoSignal);
      boundVideo.removeEventListener("durationchange", onVideoSignal);
      boundVideo.removeEventListener("play", onVideoSignal);
      boundVideo.removeEventListener("playing", onVideoSignal);
      boundVideo.removeEventListener("timeupdate", onVideoTimeUpdate);
      boundVideo.removeEventListener("ratechange", onVideoSignal);
      boundVideo.removeEventListener("seeked", onVideoSignal);
    }

    boundVideo = video;
    video.addEventListener("loadedmetadata", onVideoSignal);
    video.addEventListener("durationchange", onVideoSignal);
    video.addEventListener("play", onVideoSignal);
    video.addEventListener("playing", onVideoSignal);
    video.addEventListener("timeupdate", onVideoTimeUpdate);
    video.addEventListener("ratechange", onVideoSignal);
    video.addEventListener("seeked", onVideoSignal);
  }

  /**
   * timeupdate handler: crush ads and keep rate pinned during ads.
   * @returns {void}
   */
  function onVideoTimeUpdate() {
    if (!config.autoSkipAd || !isAdPlaying()) {
      return;
    }
    // Throttle crush work; timeupdate is frequent even in background tabs with audio.
    if (Date.now() - lastCrushAt < 200) {
      return;
    }
    crushAdAndBurst();
  }

  /**
   * Observes player class/attribute changes for instant ad detection.
   * @returns {void}
   */
  function ensurePlayerObserver() {
    const player = getPlayer();
    if (!player) {
      return;
    }
    if (playerObserver) {
      return;
    }

    playerObserver = new MutationObserver(() => {
      if (config.autoSkipAd && isAdPlaying()) {
        crushAdAndBurst();
      } else if (!isAdPlaying()) {
        cancelApiUsedThisAd = false;
        stopAdBurst();
      }
      onAdStateMaybeChanged();
    });
    playerObserver.observe(player, {
      attributes: true,
      attributeFilter: ["class"],
      childList: true,
      subtree: true,
    });

    try {
      if (typeof player.addEventListener === "function") {
        player.addEventListener("onAdStart", () => {
          if (config.autoSkipAd) {
            cancelApiUsedThisAd = false;
            crushAdAndBurst();
          }
        });
        player.addEventListener("onAdStateChange", () => {
          if (config.autoSkipAd) {
            crushAdAndBurst();
          }
        });
      }
    } catch {
      // ignore
    }
  }

  /**
   * Adjusts polling interval based on document visibility.
   * @returns {void}
   */
  function syncPollInterval() {
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
    // Visible: tight loop. Hidden: coarse safety net only — events/observers do the real work.
    const ms = document.hidden ? 1000 : 100;
    pollTimer = window.setInterval(tick, ms);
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

      if (config.autoPlaybackPrefs) {
        // Saved prefs must apply on every fresh page/config push, not only when values change.
        if (prefsChanged) {
          resetAppliedMarker();
          scheduleApply(200, { forceQuality: true });
        } else if (isPlaybackPage() && qualityAppliedKey !== getVideoKey()) {
          scheduleApply(300);
        }
        enforceSpeed();
      }

      if (config.autoSkipAd) {
        tick();
      } else {
        stopAdBurst();
      }
      return;
    }

    if (event.data.type === "skip-ad") {
      crushAdAndBurst();
      return;
    }

    if (event.data.type === "play-next") {
      playNextViaApi();
      return;
    }

    if (event.data.type === "tick") {
      tick();
      return;
    }

    if (event.data.type === "apply-prefs-now") {
      resetAppliedMarker();
      enforceSpeed();
      scheduleApply(150, { forceQuality: true });
    }
  }

  window.addEventListener("message", onMessage);
  document.addEventListener("visibilitychange", syncPollInterval, true);

  /**
   * Handles YouTube SPA navigations to a new video link.
   * @returns {void}
   */
  function onYtNavigate() {
    onNewVideoNavigation();
    lastSeenVideoKey = getVideoKey();
  }

  document.addEventListener("yt-navigate-start", onYtNavigate, true);
  document.addEventListener("yt-navigate-finish", onYtNavigate, true);
  window.addEventListener("yt-navigate-finish", onYtNavigate, true);
  window.addEventListener("popstate", onYtNavigate, true);

  syncPollInterval();
  ensureVideoBindings();
  ensurePlayerObserver();
  // Initial open of a YouTube link with already-saved prefs.
  if (isPlaybackPage()) {
    lastSeenVideoKey = getVideoKey();
    scheduleApply(400, { forceQuality: true });
    window.setTimeout(() => scheduleApply(0, { forceQuality: true }), 1800);
  }
  tick();

  window.postMessage({ source: SOURCE, type: "bridge-ready" }, "*");
})();

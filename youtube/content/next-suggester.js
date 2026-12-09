/**
 * When a video ends, plays the Up next / end-screen suggestion immediately.
 * Uses ended/near-end media events so it still works in background tabs.
 */
(function nextSuggesterModule() {
  const SOURCE = "yt-ext-playback";

  /** End-screen / Up next containers (safe to watch anytime). */
  const ENDSCREEN_ROOT_SELECTORS = [
    ".ytp-autonav-endscreen-upnext-container",
    ".ytp-upnext",
    ".ytp-endscreen-content",
    ".ytp-player-content.ytp-ep-endscreen",
  ];

  /** Cards that also appear mid-video — only used near/at end. */
  const NEAR_END_ROOT_SELECTORS = [
    ".ytp-ce-element.ytp-ce-video",
    ".ytp-ce-covering-overlay",
  ];

  /** Click targets inside a suggestion UI. */
  const PLAY_SELECTORS = [
    ".ytp-autonav-endscreen-upnext-button",
    "button.ytp-autonav-endscreen-upnext-button",
    ".ytp-upnext-autoplay-icon",
    "a.ytp-upnext-autoplay-icon",
    ".ytp-autonav-endscreen-button",
    ".ytp-upnext-action",
    ".ytp-videowall-still",
    ".ytp-ce-covering-overlay",
    "a.ytp-ce-covering-overlay",
  ];

  const CLICK_COOLDOWN_MS = 1200;
  const POLL_VISIBLE_MS = 400;
  const POLL_HIDDEN_MS = 1000;
  const NEAR_END_SECONDS = 1.5;

  /** @type {boolean} */
  let enabled = true;

  /** @type {number} */
  let lastClickAt = 0;

  /** @type {string} */
  let lastNavigatedVideoKey = "";

  /** @type {number | null} */
  let pollTimer = null;

  /** @type {MutationObserver | null} */
  let observer = null;

  /** @type {HTMLVideoElement | null} */
  let boundVideo = null;

  /**
   * Returns a stable key for the current watch URL.
   * @returns {string}
   */
  function getVideoKey() {
    try {
      const id = new URL(location.href).searchParams.get("v");
      return id || location.pathname + location.search;
    } catch {
      return location.href;
    }
  }

  /**
   * Returns whether the player is in ended mode.
   * @returns {boolean}
   */
  function isPlayerEnded() {
    const player =
      document.querySelector("#movie_player") ||
      document.querySelector(".html5-video-player");
    if (!player) {
      return false;
    }
    if (player.classList.contains("ended-mode")) {
      return true;
    }
    try {
      if (typeof /** @type {any} */ (player).getPlayerState === "function") {
        return /** @type {any} */ (player).getPlayerState() === 0;
      }
    } catch {
      // ignore
    }
    return false;
  }

  /**
   * Loose visibility check — end-screens often animate opacity from 0.
   * @param {Element | null} el - Candidate element.
   * @returns {el is HTMLElement}
   */
  function isActionable(el) {
    if (!(el instanceof HTMLElement)) {
      return false;
    }
    if (el.getAttribute("aria-hidden") === "true" || el.hasAttribute("disabled")) {
      return false;
    }
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") {
      return false;
    }
    // Allow opacity 0 during fade-in; require a layout box when possible.
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      // Still allow known endscreen controls that may be off-screen in background.
      return Boolean(el.closest(".ytp-autonav-endscreen-upnext-container, .ytp-upnext, .ytp-endscreen-content"));
    }
    return true;
  }

  /**
   * Finds a suggestion / end-screen root (prefers actionable, falls back to present).
   * @param {boolean} includeNearEndCards - Include mid-video CE cards.
   * @returns {HTMLElement | null}
   */
  function findSuggestionRoot(includeNearEndCards) {
    const selectors = includeNearEndCards
      ? ENDSCREEN_ROOT_SELECTORS.concat(NEAR_END_ROOT_SELECTORS)
      : ENDSCREEN_ROOT_SELECTORS;
    /** @type {HTMLElement | null} */
    let fallback = null;
    for (const selector of selectors) {
      const nodes = document.querySelectorAll(selector);
      for (const node of nodes) {
        if (!(node instanceof HTMLElement)) {
          continue;
        }
        if (isActionable(node)) {
          return node;
        }
        if (!fallback) {
          fallback = node;
        }
      }
    }
    return fallback;
  }

  /**
   * Finds the play / next control inside a suggestion root.
   * @param {HTMLElement} root - Suggestion container.
   * @returns {HTMLElement | null}
   */
  function findPlayControl(root) {
    for (const selector of PLAY_SELECTORS) {
      const node = root.querySelector(selector);
      if (isActionable(node)) {
        return node;
      }
    }

    const labeled = root.querySelectorAll(
      'button[aria-label*="Play" i], button[aria-label*="Next" i], a[aria-label*="Play" i], button[aria-label*="پخش" i], button[aria-label*="بعدی" i]'
    );
    for (const node of labeled) {
      if (isActionable(node)) {
        return node;
      }
    }

    const link = root.querySelector("a[href*='watch']");
    if (isActionable(link)) {
      return link;
    }

    return null;
  }

  /**
   * Clicks the player Next control when the video has ended.
   * @returns {boolean}
   */
  function clickPlayerNextButton() {
    if (!isPlayerEnded()) {
      return false;
    }
    const btn = document.querySelector(
      ".ytp-next-button, a.ytp-next-button, button.ytp-next-button"
    );
    if (!isActionable(btn)) {
      return false;
    }
    /** @type {HTMLElement} */ (btn).click();
    return true;
  }

  /**
   * Clicks the first Up next thumbnail in the sidebar.
   * @returns {boolean}
   */
  function clickSidebarUpNext() {
    const selectors = [
      "ytd-watch-next-secondary-results-renderer ytd-compact-video-renderer a#thumbnail[href*='watch']",
      "ytd-watch-next-secondary-results-renderer a.yt-simple-endpoint[href*='watch']",
      "#related ytd-compact-video-renderer a#thumbnail[href*='watch']",
      "ytd-player-microformat-renderer + * a[href*='watch']",
    ];
    for (const selector of selectors) {
      const link = document.querySelector(selector);
      if (link instanceof HTMLAnchorElement && link.href && link.href.includes("watch")) {
        link.click();
        return true;
      }
    }
    return false;
  }

  /**
   * Asks MAIN world to call player.nextVideo().
   * @returns {void}
   */
  function requestMainNext() {
    window.postMessage({ source: SOURCE, type: "play-next" }, "*");
  }

  /**
   * Records a successful next attempt and starts cooldown.
   * @returns {void}
   */
  function markClicked() {
    lastClickAt = Date.now();
    lastNavigatedVideoKey = getVideoKey();
  }

  /**
   * Tries every strategy to start the next suggested video.
   * @param {boolean} force - Bypass near-end gate (e.g. ended event).
   * @returns {boolean} True when an action was taken.
   */
  function tryClickNextSuggestion(force) {
    if (!enabled) {
      return false;
    }
    if (!location.pathname.startsWith("/watch")) {
      return false;
    }

    const now = Date.now();
    if (now - lastClickAt < CLICK_COOLDOWN_MS) {
      return false;
    }

    const videoKey = getVideoKey();
    const ended = force || isPlayerEnded() || Boolean(boundVideo && boundVideo.ended);
    const nearEnd = Boolean(
      boundVideo &&
        Number.isFinite(boundVideo.duration) &&
        boundVideo.duration > 0 &&
        boundVideo.duration - boundVideo.currentTime <= NEAR_END_SECONDS
    );
    const allowAggressive = ended || nearEnd || force;

    const root = findSuggestionRoot(allowAggressive);
    if (root) {
      const control = findPlayControl(root);
      if (control) {
        control.click();
        markClicked();
        return true;
      }
    }

    // Without a visible end-screen, only act when the video actually ended / is ending.
    if (!allowAggressive) {
      return false;
    }

    if (clickPlayerNextButton()) {
      markClicked();
      return true;
    }

    if (ended || force) {
      if (clickSidebarUpNext()) {
        markClicked();
        return true;
      }
      // Avoid hammering nextVideo for the same video key after a failed navigate.
      if (lastNavigatedVideoKey !== videoKey || now - lastClickAt > 4000) {
        requestMainNext();
        markClicked();
        return true;
      }
    }

    return false;
  }

  /**
   * Handles video ended — strongest signal for auto-next.
   * @returns {void}
   */
  function onVideoEnded() {
    tryClickNextSuggestion(true);
    // Retry shortly in case the endscreen mounts after the event.
    window.setTimeout(() => {
      tryClickNextSuggestion(true);
    }, 400);
    window.setTimeout(() => {
      tryClickNextSuggestion(true);
    }, 1200);
  }

  /**
   * Near-end timeupdate: prepare to click as soon as UI appears.
   * @returns {void}
   */
  function onTimeUpdate() {
    if (!enabled || !boundVideo) {
      return;
    }
    if (!Number.isFinite(boundVideo.duration) || boundVideo.duration <= 0) {
      return;
    }
    if (boundVideo.duration - boundVideo.currentTime > NEAR_END_SECONDS) {
      return;
    }
    tryClickNextSuggestion(false);
  }

  /**
   * Binds ended/timeupdate listeners to the active video element.
   * @returns {void}
   */
  function ensureVideoBindings() {
    const video = document.querySelector("video.html5-main-video, #movie_player video, video");
    if (!(video instanceof HTMLVideoElement) || video === boundVideo) {
      return;
    }

    if (boundVideo) {
      boundVideo.removeEventListener("ended", onVideoEnded);
      boundVideo.removeEventListener("timeupdate", onTimeUpdate);
    }

    boundVideo = video;
    video.addEventListener("ended", onVideoEnded);
    video.addEventListener("timeupdate", onTimeUpdate);
  }

  /**
   * Chooses poll interval from document visibility.
   * @returns {number}
   */
  function currentPollMs() {
    return document.hidden ? POLL_HIDDEN_MS : POLL_VISIBLE_MS;
  }

  /**
   * (Re)starts the safety-net interval.
   * @returns {void}
   */
  function syncPollTimer() {
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
    if (!enabled) {
      return;
    }
    pollTimer = window.setInterval(() => {
      ensureVideoBindings();
      tryClickNextSuggestion(false);
    }, currentPollMs());
  }

  /**
   * Starts observers that watch for suggestion UI.
   * @returns {void}
   */
  function startWatchers() {
    if (observer) {
      return;
    }

    observer = new MutationObserver(() => {
      ensureVideoBindings();
      tryClickNextSuggestion(false);
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style", "hidden"],
    });

    document.addEventListener("visibilitychange", syncPollTimer, true);
    document.addEventListener(
      "yt-navigate-finish",
      () => {
        lastNavigatedVideoKey = "";
        boundVideo = null;
        ensureVideoBindings();
      },
      true
    );

    ensureVideoBindings();
    syncPollTimer();
    tryClickNextSuggestion(false);
  }

  /**
   * Stops suggestion watchers.
   * @returns {void}
   */
  function stopWatchers() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
    document.removeEventListener("visibilitychange", syncPollTimer, true);
    if (boundVideo) {
      boundVideo.removeEventListener("ended", onVideoEnded);
      boundVideo.removeEventListener("timeupdate", onTimeUpdate);
      boundVideo = null;
    }
  }

  /**
   * Enables or disables auto-next suggestion.
   * @param {boolean} nextEnabled - Whether the feature should run.
   * @returns {void}
   */
  function setEnabled(nextEnabled) {
    enabled = Boolean(nextEnabled);
    if (enabled) {
      startWatchers();
    } else {
      stopWatchers();
    }
  }

  /**
   * Forces one next-suggestion attempt (used by background alarm ticks).
   * @returns {boolean}
   */
  function tick() {
    ensureVideoBindings();
    return tryClickNextSuggestion(false);
  }

  globalThis.YtNextSuggester = {
    setEnabled,
    tryClickNextSuggestion: () => tryClickNextSuggestion(false),
    tick,
  };
})();

/**
 * When YouTube shows an end-screen / Up next suggestion, clicks it immediately.
 * Does not click the normal player Next control during playback.
 */
(function nextSuggesterModule() {
  /** Containers that only appear when YouTube is suggesting the next video. */
  const ROOT_SELECTORS = [
    ".ytp-autonav-endscreen-upnext-container",
    ".ytp-upnext",
    ".ytp-endscreen-content",
    ".ytp-player-content.ytp-ep-endscreen",
  ];

  /** Click targets inside a visible suggestion UI. */
  const PLAY_SELECTORS = [
    ".ytp-autonav-endscreen-upnext-button",
    "button.ytp-autonav-endscreen-upnext-button",
    ".ytp-upnext-autoplay-icon",
    "a.ytp-upnext-autoplay-icon",
    ".ytp-autonav-endscreen-button",
    ".ytp-upnext-action",
    ".ytp-videowall-still",
  ];

  const CLICK_COOLDOWN_MS = 1500;
  const POLL_MS = 500;

  /** @type {boolean} */
  let enabled = true;

  /** @type {number} */
  let lastClickAt = 0;

  /** @type {number | null} */
  let pollTimer = null;

  /** @type {MutationObserver | null} */
  let observer = null;

  /**
   * Returns whether an element is visible enough to interact with.
   * @param {Element | null} el - Candidate element.
   * @returns {el is HTMLElement}
   */
  function isVisible(el) {
    if (!(el instanceof HTMLElement)) {
      return false;
    }
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  /**
   * Finds a visible YouTube suggestion / end-screen root.
   * @returns {HTMLElement | null}
   */
  function findSuggestionRoot() {
    for (const selector of ROOT_SELECTORS) {
      const nodes = document.querySelectorAll(selector);
      for (const node of nodes) {
        if (isVisible(node)) {
          return node;
        }
      }
    }
    return null;
  }

  /**
   * Finds the play / next control inside a suggestion root.
   * @param {HTMLElement} root - Visible suggestion container.
   * @returns {HTMLElement | null}
   */
  function findPlayControl(root) {
    for (const selector of PLAY_SELECTORS) {
      const node = root.querySelector(selector);
      if (isVisible(node)) {
        return node;
      }
    }

    const labeled = root.querySelectorAll(
      'button[aria-label*="Play" i], button[aria-label*="Next" i], a[aria-label*="Play" i], button[aria-label*="پخش" i], button[aria-label*="بعدی" i]'
    );
    for (const node of labeled) {
      if (isVisible(node)) {
        return node;
      }
    }

    const link = root.querySelector("a[href*='watch']");
    if (isVisible(link)) {
      return link;
    }

    return null;
  }

  /**
   * Clicks the suggested next video control if the end-screen is showing.
   * @returns {boolean} True when a click was performed.
   */
  function tryClickNextSuggestion() {
    if (!enabled) {
      return false;
    }

    const now = Date.now();
    if (now - lastClickAt < CLICK_COOLDOWN_MS) {
      return false;
    }

    const root = findSuggestionRoot();
    if (!root) {
      return false;
    }

    const control = findPlayControl(root);
    if (!control) {
      return false;
    }

    control.click();
    lastClickAt = now;
    return true;
  }

  /**
   * Starts observers that watch for suggestion UI.
   * @returns {void}
   */
  function startWatchers() {
    if (observer || pollTimer !== null) {
      return;
    }

    observer = new MutationObserver(() => {
      tryClickNextSuggestion();
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style", "hidden"],
    });

    pollTimer = window.setInterval(() => {
      tryClickNextSuggestion();
    }, POLL_MS);

    tryClickNextSuggestion();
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

  globalThis.YtNextSuggester = {
    setEnabled,
    tryClickNextSuggestion,
  };
})();

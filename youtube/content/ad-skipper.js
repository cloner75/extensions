/**
 * Isolated-world ad watcher: forwards skip pressure to the MAIN bridge and also
 * tries local media seek/speed as a backup.
 */
(function adSkipperModule() {
  const SOURCE = "yt-ext-playback";
  const POLL_MS = 100;

  /** @type {boolean} */
  let enabled = true;

  /** @type {number | null} */
  let pollTimer = null;

  /** @type {MutationObserver | null} */
  let observer = null;

  /**
   * Returns whether an ad is currently playing.
   * @returns {boolean}
   */
  function isAdPlaying() {
    const player =
      document.querySelector("#movie_player") ||
      document.querySelector(".html5-video-player");
    return Boolean(
      player &&
        (player.classList.contains("ad-showing") ||
          player.classList.contains("ad-interrupting"))
    );
  }

  /**
   * Asks MAIN world to crush the ad and also tries local video seek/speed.
   * @returns {boolean}
   */
  function tryClickSkip() {
    if (!enabled) {
      return false;
    }
    if (!isAdPlaying()) {
      return false;
    }

    window.postMessage({ source: SOURCE, type: "skip-ad" }, "*");

    const video = document.querySelector(
      "#movie_player.ad-showing video, #movie_player.ad-interrupting video, .ad-showing video, video"
    );
    if (!(video instanceof HTMLVideoElement)) {
      return true;
    }

    try {
      video.muted = true;
      video.playbackRate = 16;
      if (Number.isFinite(video.duration) && video.duration > 0) {
        video.currentTime = Math.max(0, video.duration - 0.05);
      }
    } catch {
      // ignore
    }
    return true;
  }

  /**
   * Starts observers/polling while the feature is enabled.
   * @returns {void}
   */
  function startWatchers() {
    if (observer || pollTimer !== null) {
      return;
    }

    observer = new MutationObserver(() => {
      tryClickSkip();
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style", "aria-hidden", "disabled"],
    });

    pollTimer = window.setInterval(() => {
      tryClickSkip();
    }, POLL_MS);

    tryClickSkip();
  }

  /**
   * Stops observers/polling.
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
   * Enables or disables auto-skip.
   * @param {boolean} nextEnabled - Desired state.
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

  globalThis.YtAdSkipper = {
    setEnabled,
    tryClickSkip,
  };
})();

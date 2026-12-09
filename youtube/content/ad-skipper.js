/**
 * Isolated-world ad watcher: forwards skip pressure to the MAIN bridge and also
 * tries local media seek/speed as a backup. Prefers media events over timers.
 */
(function adSkipperModule() {
  const SOURCE = "yt-ext-playback";
  const POLL_VISIBLE_MS = 100;
  const POLL_HIDDEN_MS = 1000;

  /** @type {boolean} */
  let enabled = true;

  /** @type {number | null} */
  let pollTimer = null;

  /** @type {MutationObserver | null} */
  let observer = null;

  /** @type {HTMLVideoElement | null} */
  let boundVideo = null;

  /** @type {number} */
  let lastSignalAt = 0;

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

    lastSignalAt = Date.now();
    window.postMessage({ source: SOURCE, type: "skip-ad" }, "*");

    const video = document.querySelector(
      "#movie_player.ad-showing video, #movie_player.ad-interrupting video, .ad-showing video, video.html5-main-video, video"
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
   * Handles video media signals that survive background timer throttling.
   * @returns {void}
   */
  function onVideoSignal() {
    if (!enabled) {
      return;
    }
    if (isAdPlaying()) {
      tryClickSkip();
    }
  }

  /**
   * timeupdate path with light throttling.
   * @returns {void}
   */
  function onTimeUpdate() {
    if (!enabled || !isAdPlaying()) {
      return;
    }
    if (Date.now() - lastSignalAt < 200) {
      return;
    }
    tryClickSkip();
  }

  /**
   * Binds listeners to the current video element when it changes.
   * @returns {void}
   */
  function ensureVideoBindings() {
    const video = document.querySelector("video.html5-main-video, #movie_player video, video");
    if (!(video instanceof HTMLVideoElement) || video === boundVideo) {
      return;
    }

    if (boundVideo) {
      boundVideo.removeEventListener("loadedmetadata", onVideoSignal);
      boundVideo.removeEventListener("durationchange", onVideoSignal);
      boundVideo.removeEventListener("play", onVideoSignal);
      boundVideo.removeEventListener("playing", onVideoSignal);
      boundVideo.removeEventListener("timeupdate", onTimeUpdate);
      boundVideo.removeEventListener("seeked", onVideoSignal);
    }

    boundVideo = video;
    video.addEventListener("loadedmetadata", onVideoSignal);
    video.addEventListener("durationchange", onVideoSignal);
    video.addEventListener("play", onVideoSignal);
    video.addEventListener("playing", onVideoSignal);
    video.addEventListener("timeupdate", onTimeUpdate);
    video.addEventListener("seeked", onVideoSignal);
  }

  /**
   * Chooses poll interval from document visibility.
   * @returns {number}
   */
  function currentPollMs() {
    return document.hidden ? POLL_HIDDEN_MS : POLL_VISIBLE_MS;
  }

  /**
   * (Re)starts the safety-net interval with a visibility-aware period.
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
      tryClickSkip();
    }, currentPollMs());
  }

  /**
   * Starts observers/polling while the feature is enabled.
   * @returns {void}
   */
  function startWatchers() {
    if (observer) {
      return;
    }

    observer = new MutationObserver(() => {
      ensureVideoBindings();
      tryClickSkip();
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style", "aria-hidden", "disabled"],
    });

    document.addEventListener("visibilitychange", syncPollTimer, true);
    ensureVideoBindings();
    syncPollTimer();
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
    document.removeEventListener("visibilitychange", syncPollTimer, true);
    if (boundVideo) {
      boundVideo.removeEventListener("loadedmetadata", onVideoSignal);
      boundVideo.removeEventListener("durationchange", onVideoSignal);
      boundVideo.removeEventListener("play", onVideoSignal);
      boundVideo.removeEventListener("playing", onVideoSignal);
      boundVideo.removeEventListener("timeupdate", onTimeUpdate);
      boundVideo.removeEventListener("seeked", onVideoSignal);
      boundVideo = null;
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

  /**
   * Forces one skip attempt (used by background alarm ticks).
   * @returns {boolean}
   */
  function tick() {
    ensureVideoBindings();
    return tryClickSkip();
  }

  globalThis.YtAdSkipper = {
    setEnabled,
    tryClickSkip,
    tick,
  };
})();

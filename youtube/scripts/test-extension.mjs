/**
 * Launches real Chrome with the unpacked extension and verifies speed/quality hooks.
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extPath = path.resolve(__dirname, "..");
const profileDir = path.resolve(__dirname, "../../.tmp-chrome-ext-profile");

/**
 * Waits for a condition with timeout.
 * @param {() => Promise<boolean>} fn - Predicate.
 * @param {number} timeoutMs - Max wait.
 * @param {number} intervalMs - Poll interval.
 * @returns {Promise<boolean>}
 */
async function waitFor(fn, timeoutMs = 20000, intervalMs = 250) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await fn()) {
      return true;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return false;
}

fs.mkdirSync(profileDir, { recursive: true });

const context = await chromium.launchPersistentContext(profileDir, {
  channel: "chrome",
  headless: false,
  args: [
    `--disable-extensions-except=${extPath}`,
    `--load-extension=${extPath}`,
    "--no-first-run",
    "--no-default-browser-check",
  ],
  viewport: { width: 1280, height: 800 },
});

const page = context.pages()[0] || (await context.newPage());

// Short mute-friendly video; ads vary by region/account.
const watchUrl = "https://www.youtube.com/watch?v=jNQXAC9IVRw";
await page.goto(watchUrl, { waitUntil: "domcontentloaded", timeout: 60000 });

const markerOk = await waitFor(async () => {
  return page.evaluate(() => document.documentElement.dataset.ytExtension === "ready");
}, 15000);

console.log("[test] content marker:", markerOk ? "OK" : "MISSING");

// Push preferred playback config into MAIN bridge directly (simulates popup settings).
await page.evaluate(() => {
  window.postMessage(
    {
      source: "yt-ext-playback",
      type: "set-config",
      config: {
        autoSkipAd: true,
        autoPlaybackPrefs: true,
        preferredQuality: "large",
        preferredSpeed: 2,
      },
    },
    "*"
  );
});

// Try to start playback (autoplay policies may block until gesture).
try {
  await page.click("video, .ytp-play-button, button[aria-label*='Play' i]", {
    timeout: 5000,
  });
} catch {
  console.log("[test] play click skipped/failed (autoplay policy)");
}

await page.waitForTimeout(2500);

const speedOk = await waitFor(async () => {
  return page.evaluate(() => {
    const video = document.querySelector("video");
    return Boolean(video && Math.abs(video.playbackRate - 2) < 0.05);
  });
}, 12000);

const speedValue = await page.evaluate(() => {
  const video = document.querySelector("video");
  return video ? video.playbackRate : null;
});

console.log("[test] playbackRate:", speedValue, speedOk ? "OK(~2x)" : "FAIL");

// Ad crush probe: if an ad is showing, expect muted/fast or near-end seek.
const adProbe = await page.evaluate(() => {
  const player =
    document.getElementById("movie_player") ||
    document.querySelector(".html5-video-player");
  const ad = Boolean(
    player &&
      (player.classList.contains("ad-showing") ||
        player.classList.contains("ad-interrupting"))
  );
  const video = document.querySelector("video");
  return {
    ad,
    muted: video ? video.muted : null,
    rate: video ? video.playbackRate : null,
    currentTime: video ? video.currentTime : null,
    duration: video ? video.duration : null,
    skipVisible: Boolean(
      document.querySelector(
        ".ytp-skip-ad-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button"
      )
    ),
  };
});

console.log("[test] ad probe:", JSON.stringify(adProbe));

// Keep browser open briefly for manual glance, then close.
await page.waitForTimeout(4000);
await context.close();

if (!markerOk) {
  console.error("[test] FAIL: extension content script did not mark the page");
  process.exit(1);
}
if (!speedOk) {
  console.error("[test] FAIL: preferred speed 2x was not applied");
  process.exit(1);
}
console.log("[test] PASS: marker + speed apply");
process.exit(0);

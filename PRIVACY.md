# Privacy Policy

**Last updated:** 2026-12-09

This repository publishes open-source browser extensions. This policy covers the **YouTube Tools** extension in [`youtube/`](./youtube/).

## Summary

- **No accounts.** The extension does not ask you to sign in.
- **No analytics / telemetry.** The extension does not phone home.
- **No remote servers.** Settings stay in your browser via `chrome.storage` / `browser.storage`.
- **No selling data.** There is nothing to sell.

## What runs where

| Surface | What it does with data |
|---------|-------------------------|
| Popup | Reads/writes your toggles (skip ads, auto-next, quality, speed, language) |
| Content scripts | Run only on `youtube.com` pages to control the player UI locally |
| Service worker | Stores settings and sends coarse wake-up ticks to known YouTube tabs |

Nothing in that path uploads browsing history, cookies, form data, or video content to a third party.

## Permissions (and why)

Declared in [`youtube/manifest.json`](./youtube/manifest.json):

| Permission | Purpose |
|------------|---------|
| `storage` | Save your preferences on this device (and sync profile if the browser syncs extension storage) |
| `alarms` | Occasional background tick when Chrome throttles timers on inactive tabs |
| Host access to `youtube.com` | Inject scripts only on YouTube so features can run |

There is **no** request for: browsing history, cookies, downloads, clipboard, camera/mic, geolocation, or `<all_urls>`.

## Network activity

Extension source code must not call external HTTP APIs. Preferences and player control stay on-device. You can verify with the repo’s safety check:

```bash
node scripts/verify-safe.mjs
```

(YouTube itself still loads its own ads, scripts, and media — that is Google’s product, not this extension.)

## Changes

If a future version needs a new permission or any network call, it will be documented here and in the changelog/commit before release.

## Contact

Open a GitHub issue on this repository for privacy questions.

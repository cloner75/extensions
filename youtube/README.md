# YouTube Tools

<p align="center">
  <img src="icons/logo.png" alt="YouTube Tools logo" width="128" height="128" />
</p>

Cross-browser (Chrome + Firefox) Manifest V3 extension for YouTube.

**Privacy / trust:** see the repo root [TRUST.md](../TRUST.md), [PRIVACY.md](../PRIVACY.md), and [SECURITY.md](../SECURITY.md).

## What it does

Each feature has its own on/off toggle in the popup:

- **Auto Skip Ad** — skips/crushes YouTube ads when possible
- **Auto Next Suggestion** — when the video ends / Up next appears, continues to the next item
- **Quality & Speed** — applies preferred quality and playback rate once per video
- **FA / EN** UI language switch

## What it does *not* do

- No accounts, analytics, or telemetry
- No remote config / remote scripts
- No access outside `youtube.com`
- No `tabs` / cookies / history permissions

## Load for development

### Chrome / Chromium / Edge

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Select this `youtube/` folder

### Firefox

1. Open `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on…**
3. Select `youtube/manifest.json`

## Permissions

| Permission | Why |
|------------|-----|
| `storage` | Save toggles and quality/speed prefs |
| `alarms` | Coarse wake-ups when background tabs throttle timers |
| Host: `youtube.com` | Run content scripts only on YouTube |

## Layout

```
youtube/
├── manifest.json
├── background/service-worker.js
├── content/          # page features (skip, next, playback)
├── popup/            # settings UI
├── shared/           # storage, messaging, i18n
└── icons/
```

## Verify locally

From the repository root:

```bash
node scripts/verify-safe.mjs
```

# YouTube Extension

Cross-browser (Chrome + Firefox) Manifest V3 extension for YouTube. Feature work is pending; this directory is the ready scaffolding.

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

## Layout

```
youtube/
├── manifest.json          # MV3 manifest (Chrome + Firefox)
├── background/
│   └── service-worker.js  # Extension service worker
├── content/
│   ├── content.js         # Injected on youtube.com
│   └── content.css
├── popup/
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
├── shared/
│   ├── messaging.js       # Message helpers
│   └── storage.js         # chrome.storage helpers
└── icons/                 # Extension icons
```

## Permissions (current)

- `storage` — persist settings
- Host access to `*://*.youtube.com/*` and `*://youtube.com/*`

Add permissions in `manifest.json` only when a feature needs them.

## Messaging

Content scripts, the popup, and the service worker talk through `shared/messaging.js` (`sendMessage` / message types). Prefer that helper over raw `browser.runtime` / `chrome.runtime` calls.

## Next steps

Describe the features you want (UI, filters, shortcuts, etc.) and they can be implemented on top of this scaffold.

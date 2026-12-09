# Trust & transparency

This document explains how to convince yourself that this repository is **not malware** and that released builds match the source.

## Why you should be skeptical (and how we answer)

| Concern | Our answer |
|---------|------------|
| “Extensions can steal data” | Code is public. No network client in extension JS. Permissions are listed and justified in [PRIVACY.md](./PRIVACY.md). |
| “They could push a bad update” | Watch the git history. Every change is a diff. CI runs `verify-safe.mjs` on PRs/pushes. |
| “Obfuscated code hides intent” | Extension logic is plain `.js` — load unpacked without a compile step. |
| “Permissions look scary” | We avoid `<all_urls>`, history, cookies, debugger, etc. Host access is limited to YouTube. |
| “How do I check?” | Run the safety script; read `manifest.json`; grep for `fetch` / `eval`. |

## Guarantees we make

1. **Open source (MIT)** — [LICENSE](./LICENSE).
2. **No intentional telemetry** — documented in [PRIVACY.md](./PRIVACY.md).
3. **No remote code execution hooks** in extension source — enforced by [scripts/verify-safe.mjs](./scripts/verify-safe.mjs).
4. **Security reports welcome** — [SECURITY.md](./SECURITY.md).

We **cannot** guarantee that YouTube’s own page scripts are safe — only this extension’s code in this repo.

## How to audit in 5 minutes

```bash
# 1) Clone
git clone https://github.com/cloner75/extensions.git && cd extensions

# 2) Automated red-flag scan (must exit 0)
node scripts/verify-safe.mjs

# 3) Manual permission review
cat youtube/manifest.json

# 4) Manual network / eval hunt
rg -n "fetch\\(|XMLHttpRequest|WebSocket|eval\\(|new Function|import\\(" youtube \
  --glob '!scripts/**' --glob '!package*.json'
```

Expected: the scan finds **no** outbound API usage in shipped extension files. The only intentional page interaction is with the YouTube DOM/player on `youtube.com`.

## Install from source (recommended for maximum trust)

1. Clone this repository.
2. Run `node scripts/verify-safe.mjs`.
3. Chrome: `chrome://extensions` → Developer mode → **Load unpacked** → select `youtube/`.
4. Firefox: `about:debugging` → **Load Temporary Add-on** → `youtube/manifest.json`.

## Store builds

If / when published to Chrome Web Store or Firefox Add-ons, the store listing should link to **this** GitHub repository. Prefer that listing over third-party mirrors.

## Supply chain notes

- Root extension runtime does **not** depend on npm packages.
- `youtube/package.json` is metadata / optional local tooling only — not required to run the extension.
- Do not run untrusted `postinstall` scripts from forks; this repo’s package metadata must stay free of install hooks that download code.

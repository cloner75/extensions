# Browser Extensions

<p align="center">
  <img src="brand/logo.png" alt="YouTube Tools logo" width="160" height="160" />
</p>

Open-source Chrome and Firefox extensions. Each extension lives in its own directory.

[![verify-safe](https://github.com/cloner75/extensions/actions/workflows/verify-safe.yml/badge.svg)](https://github.com/cloner75/extensions/actions/workflows/verify-safe.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

## Trust first

Before installing, please read:

| Doc | Purpose |
|-----|---------|
| [TRUST.md](./TRUST.md) | How to verify this repo is not malicious |
| [PRIVACY.md](./PRIVACY.md) | What data is (not) collected |
| [SECURITY.md](./SECURITY.md) | How to report vulnerabilities |

```bash
node scripts/verify-safe.mjs
```

That scanner fails the build if extension code uses `eval` / `fetch` / unexpected permissions.

## Extensions

| Directory | Description | Status |
|-----------|-------------|--------|
| [`youtube/`](./youtube/) | YouTube tools (Skip Ad, auto next, quality/speed) | Active |

## Structure

```
extensions/
├── brand/            # Shared logo / store artwork
├── youtube/          # YouTube extension (Chrome + Firefox, Manifest V3)
├── scripts/          # Repo safety checks (not shipped inside the extension)
├── PRIVACY.md
├── SECURITY.md
├── TRUST.md
└── LICENSE           # MIT
```

## Install from source

1. Clone this repository.
2. Run `node scripts/verify-safe.mjs`.
3. Load `youtube/` as an unpacked extension (see [`youtube/README.md`](./youtube/README.md)).

## License

MIT — see [LICENSE](./LICENSE).

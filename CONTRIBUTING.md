# Contributing

Thanks for helping keep this project safe and useful.

## Rules for changes

1. **No obfuscation** of extension code.
2. **No new host permissions** without updating [PRIVACY.md](./PRIVACY.md) and [TRUST.md](./TRUST.md) in the same PR.
3. **No network calls** from extension runtime code unless there is a clear, documented user-facing reason (default: never).
4. Run `node scripts/verify-safe.mjs` before opening a PR.
5. Prefer small, reviewable diffs. Add JSDoc on new functions.

## Development

See [`youtube/README.md`](./youtube/README.md) for loading the unpacked extension.

## Pull requests

- Target `dev` for ongoing work when that branch is used; otherwise `main`.
- Describe **why**, permission impact, and how you tested (Chrome and/or Firefox).

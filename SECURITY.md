# Security Policy

## Supported versions

Only the latest commit on `main` (and store builds cut from it) is supported for security fixes.

## Threat model (what we try to prevent)

This project is a **browser extension that runs on YouTube pages**. We treat these as out of policy:

- Shipping minified/obfuscated extension logic that reviewers cannot read
- Loading remote scripts or configs that change behavior after install
- Exfiltrating browsing data, cookies, or credentials
- Requesting broad host permissions (`<all_urls>`) without a documented need
- Hidden `eval` / `new Function` / dynamic `import()` of remote URLs

## What “safe” means here

1. **Readable source** — JS in `youtube/` is plain text in git; no build step is required to load the unpacked extension.
2. **Minimal permissions** — only what features need; see [PRIVACY.md](./PRIVACY.md).
3. **Local-only preferences** — `storage` API; no telemetry endpoints.
4. **Automated guardrails** — `scripts/verify-safe.mjs` fails CI if suspicious patterns appear in extension code.

## Reporting a vulnerability

Please **do not** open a public issue for exploitable flaws that could harm users.

1. Email or privately message the repository owner via GitHub security advisories if enabled:  
   **Security → Advisories → Report a vulnerability** on https://github.com/cloner75/extensions
2. If advisories are unavailable, open a private contact through the owner’s GitHub profile and mark it security-sensitive.
3. Include: affected file paths, steps to reproduce, and impact (e.g. data access, privilege escalation).

We aim to acknowledge reports within **7 days** and ship a fix or mitigation as soon as practical.

## Verifying a release yourself

```bash
git clone https://github.com/cloner75/extensions.git
cd extensions
node scripts/verify-safe.mjs
```

Then load `youtube/` as an unpacked extension and compare `manifest.json` permissions with [PRIVACY.md](./PRIVACY.md).

Prefer installing from this GitHub source or official store listings that link back to this repository — not random re-uploads.

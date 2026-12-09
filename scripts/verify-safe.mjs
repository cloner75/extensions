#!/usr/bin/env node
/**
 * Scans shipped extension source for patterns that undermine user trust
 * (remote code, eval, unexpected network clients, dangerous permissions).
 *
 * Exit 0 = clean. Exit 1 = findings.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const youtubeRoot = path.join(root, "youtube");

/** @type {string[]} */
const findings = [];

/**
 * Recursively lists files under a directory with allowed extensions.
 * @param {string} dir - Directory to walk.
 * @param {Set<string>} exts - Allowed extensions including the dot.
 * @returns {string[]}
 */
function walk(dir, exts) {
  /** @type {string[]} */
  const out = [];
  if (!fs.existsSync(dir)) {
    return out;
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git") {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walk(full, exts));
      continue;
    }
    if (exts.has(path.extname(entry.name))) {
      out.push(full);
    }
  }
  return out;
}

/**
 * Records a finding with relative path context.
 * @param {string} file - Absolute file path.
 * @param {string} message - Finding description.
 * @returns {void}
 */
function fail(file, message) {
  findings.push(`${path.relative(root, file)}: ${message}`);
}

/**
 * Scans a text file for disallowed patterns.
 * @param {string} file - Absolute file path.
 * @returns {void}
 */
function scanSourceFile(file) {
  const rel = path.relative(youtubeRoot, file);
  // Local Playwright harness only — not shipped in the extension package.
  if (rel.startsWith(`scripts${path.sep}`)) {
    return;
  }

  const text = fs.readFileSync(file, "utf8");
  const rules = [
    { re: /\beval\s*\(/, msg: "uses eval(" },
    { re: /\bnew\s+Function\s*\(/, msg: "uses new Function(" },
    { re: /\bfetch\s*\(/, msg: "uses fetch(" },
    { re: /\bXMLHttpRequest\b/, msg: "uses XMLHttpRequest" },
    { re: /\bWebSocket\b/, msg: "uses WebSocket" },
    { re: /\bimport\s*\(\s*['"`]https?:/, msg: "dynamic import of remote URL" },
    { re: /\bchrome\.debugger\b/, msg: "uses chrome.debugger" },
    { re: /\bnativeMessaging\b/, msg: "references nativeMessaging" },
  ];

  for (const rule of rules) {
    if (rule.re.test(text)) {
      fail(file, rule.msg);
    }
  }
}

/**
 * Validates manifest permissions against an allowlist.
 * @returns {void}
 */
function scanManifest() {
  const manifestPath = path.join(youtubeRoot, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

  const allowedPermissions = new Set(["storage", "alarms"]);
  for (const perm of manifest.permissions || []) {
    if (!allowedPermissions.has(perm)) {
      fail(manifestPath, `permission not allowlisted: ${perm}`);
    }
  }

  const deniedPermissions = [
    "tabs",
    "cookies",
    "history",
    "webRequest",
    "webRequestBlocking",
    "debugger",
    "proxy",
    "management",
    "nativeMessaging",
    "clipboardRead",
    "clipboardWrite",
  ];
  for (const perm of deniedPermissions) {
    if ((manifest.permissions || []).includes(perm)) {
      fail(manifestPath, `dangerous permission present: ${perm}`);
    }
  }

  for (const host of manifest.host_permissions || []) {
    if (host === "<all_urls>" || host === "*://*/*" || host === "*://*/") {
      fail(manifestPath, `overbroad host_permission: ${host}`);
    }
    if (!/youtube\.com/.test(host)) {
      fail(manifestPath, `host_permission is not YouTube-scoped: ${host}`);
    }
  }

  if (manifest.content_security_policy) {
    const csp = JSON.stringify(manifest.content_security_policy);
    if (/remote|http:|https:\/\/(?!www\.youtube\.com)/i.test(csp)) {
      fail(manifestPath, "CSP looks like it allows remote script sources");
    }
  }
}

/**
 * Ensures package.json has no install hooks that could download code.
 * @returns {void}
 */
function scanPackageJson() {
  const pkgPath = path.join(youtubeRoot, "package.json");
  if (!fs.existsSync(pkgPath)) {
    return;
  }
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  const scripts = pkg.scripts || {};
  for (const hook of ["preinstall", "install", "postinstall", "prepare", "prepublishOnly"]) {
    if (scripts[hook]) {
      fail(pkgPath, `disallowed lifecycle script: ${hook}`);
    }
  }
  if (pkg.dependencies && Object.keys(pkg.dependencies).length) {
    fail(pkgPath, "runtime dependencies are not allowed for the extension package");
  }
}

const sourceFiles = walk(
  youtubeRoot,
  new Set([".js", ".mjs", ".html", ".css", ".json"])
);

for (const file of sourceFiles) {
  if (path.basename(file) === "package-lock.json") {
    continue;
  }
  if (path.extname(file) === ".json" && path.basename(file) !== "manifest.json") {
    // package.json handled separately; skip other json for pattern rules
    if (path.basename(file) === "package.json") {
      continue;
    }
  }
  if (/\.(js|mjs|html)$/.test(file)) {
    scanSourceFile(file);
  }
}

scanManifest();
scanPackageJson();

if (findings.length) {
  console.error("verify-safe: FAILED\n");
  for (const line of findings) {
    console.error(` - ${line}`);
  }
  process.exit(1);
}

console.log("verify-safe: OK — no remote/eval/dangerous-permission red flags in youtube/");
process.exit(0);

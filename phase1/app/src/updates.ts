// The packaged identity must agree with nsh.json (tested and checked by the publisher).
export const VERSION = "0.1.3-preview.1";
export const BUILD = 4;
const repo = "willpine88/prompt-to-print";
const releases = "https://github.com/" + repo + "/releases";
export const RELEASES_API = "https://api.github.com/repos/" + repo + "/releases?per_page=30";

// Deliberately narrow grammar: no leading zeros, metadata, path suffixes or unknown channels.
function parseVersion(s: string) {
  const part = "(0|[1-9][0-9]{0,8})";
  const m = new RegExp("^" + part + "\\." + part + "\\." + part +
    "(?:-(preview|beta|dev|rc)\\." + part + ")?$").exec(s);
  return m && m[0] === s ? { core: [Number(m[1]), Number(m[2]), Number(m[3])], channel: m[4] || "", serial: Number(m[5] ?? 0) } : null;
}

export function newer(candidate: string, current: string, channel = current) {
  const a = parseVersion(candidate), b = parseVersion(current);
  if (!a || !b || (a.channel && a.channel !== parseVersion(channel)?.channel)) return false;
  for (let i = 0; i < 3; i++) {
    if (a.core[i] !== b.core[i]) return a.core[i] > b.core[i];
  }
  return a.channel === b.channel ? a.serial > b.serial : !a.channel;
}

export type Release = {
  version: string;
  page: string;
  archive: string;
  manifest: string | null;
};

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function selectRelease(items: unknown, current: string): Release | null {
  if (!Array.isArray(items) || items.length > 30) throw new Error("Invalid release list");
  let best: Release | null = null;
  for (const item of items) {
    if (!record(item) || item.draft !== false || !Array.isArray(item.assets) ||
        typeof item.tag_name !== "string" || !item.tag_name.startsWith("v")) continue;
    const version = item.tag_name.slice(1);
    if (!newer(version, current) || item.prerelease !== version.includes("-")) continue;
    // Each comparison must use the original channel: a lower stable version in an
    // unordered list must not obscure a higher preview in the same channel as current.
    if (best && !newer(version, best.version, current)) continue;
    const base = releases + "/download/v" + version + "/";
    const page = releases + "/tag/v" + version;
    if (item.html_url !== page) continue;
    const asset = (name: string, max: number) => (item.assets as unknown[]).some(a =>
      record(a) && a.name === name && a.state === "uploaded" &&
      a.browser_download_url === base + name && typeof a.size === "number" &&
      Number.isSafeInteger(a.size) && a.size > 0 && a.size <= max);
    const zip = "Prompt-to-Print-" + version + "-windows-x86_64.zip";
    if (!asset(zip, 512 * 1024 * 1024)) continue;
    const hasManifest = asset("latest.json", 65536) && asset("latest.json.sig", 1024);
    best = { version, page, archive: base + zip, manifest: hasManifest ? base + "latest.json" : null };
  }
  return best;
}

export async function fetchReleases(signal: AbortSignal): Promise<unknown> {
  const response = await fetch(RELEASES_API, {
    method: "GET", redirect: "error", signal,
    headers: { Accept: "application/vnd.github+json", "User-Agent": "Prompt-to-Print" },
  });
  if (response.status !== 200 || response.redirected || !response.body) throw new Error("GitHub unavailable");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let body = "", size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 1024 * 1024) throw new Error("Release list too large");
    body += decoder.decode(chunk, { stream: true });
  }
  return JSON.parse(body + decoder.decode());
}

// NSH refuses runtime-source manifests unless they verify against the key in the
// installed app. Never use a key or a URL supplied by the GitHub API response.
type NativeUpdate = { version: string; url: string; canInstall: boolean };
export type NativeUpdater = {
  checkForUpdate: (options: {url: string}) => Promise<NativeUpdate | null>;
  downloadUpdate: () => Promise<void>;
  installOnQuit: () => Promise<void>;
};

export async function stageRelease(release: Release, native: NativeUpdater,
  onDownload: () => void): Promise<"manual" | "queued"> {
  if (!release.manifest) return "manual";
  const base = releases + "/download/v" + release.version + "/";
  if (!newer(release.version, VERSION) || release.manifest !== base + "latest.json" ||
      release.archive !== base + "Prompt-to-Print-" + release.version + "-windows-x86_64.zip") {
    throw new Error("Untrusted release");
  }
  const update = await native.checkForUpdate({ url: release.manifest });
  if (!update) return "manual"; // development, unsigned build or unsupported platform
  if (update.version !== release.version || update.url !== release.archive) {
    throw new Error("Manifest does not match selected GitHub release");
  }
  if (update.canInstall !== true) return "manual";
  onDownload();
  await native.downloadUpdate(); // native size + SHA-256 check against signed manifest
  await native.installOnQuit();  // no forced restart and no editor/storage writes
  return "queued";
}

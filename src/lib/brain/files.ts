/**
 * Read-only files from the brain repo, shown on the Brain page. Server only:
 * the token comes from `getBrainConfig()` and never reaches the browser. The
 * path always comes from `BRAIN_FILES`, never from a request.
 */

import type { BrainConfig } from "./github";

/** The files the Brain page lists, in order. The one place to add or remove one. */
export const BRAIN_FILES = [
  { path: "vision.md", title: "Vision" },
  { path: "me/values.md", title: "Values" },
  { path: "me/voice.md", title: "Voice" },
  { path: "bets.md", title: "Bets" },
] as const;

export type BrainFilePath = (typeof BRAIN_FILES)[number]["path"];

/** How long a read is reused. */
export const BRAIN_FILE_CACHE_MS = 60_000;

export type BrainFileResult =
  | { state: "ok"; content: string }
  | { state: "missing" }
  | { state: "denied" }
  | { state: "error"; message: string };

const API = "https://api.github.com";
const cache = new Map<string, { at: number; result: BrainFileResult }>();

export function clearBrainFileCache(): void {
  cache.clear();
}

/** One file's text, decoded from GitHub's base64. A 404 is `missing`; anything else wrong is `error`. */
export async function readBrainFile(config: BrainConfig, path: BrainFilePath): Promise<BrainFileResult> {
  const key = `${config.repo}:${path}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < BRAIN_FILE_CACHE_MS) return hit.result;
  let result: BrainFileResult;
  try {
    const res = await fetch(`${API}/repos/${config.repo}/contents/${path}`, {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${config.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
      cache: "no-store",
    });
    if (res.status === 404) {
      result = { state: "missing" };
    } else if (res.status === 401 || res.status === 403) {
      return { state: "denied" };
    } else if (!res.ok) {
      return { state: "error", message: `GitHub answered ${res.status}` };
    } else {
      const json = (await res.json()) as { content?: string; encoding?: string; type?: string };
      result =
        json.type === "file" && json.encoding === "base64" && typeof json.content === "string"
          ? { state: "ok", content: Buffer.from(json.content.replace(/\s/g, ""), "base64").toString("utf8") }
          : { state: "missing" };
    }
  } catch {
    return { state: "error", message: "Couldn't reach GitHub" };
  }
  if (result.state === "ok") cache.set(key, { at: Date.now(), result });
  return result;
}

/** The page on GitHub where a file is edited. */
export function brainEditUrl(repo: string, path: BrainFilePath): string {
  return `https://github.com/${repo}/edit/HEAD/${path}`;
}

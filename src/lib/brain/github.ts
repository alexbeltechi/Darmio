/**
 * The brain's repo on GitHub: reading its open milestones and writing one
 * line of a milestone's description back. Server only; each call takes the
 * repo and a plain token (storing it is `@/lib/db/integrations`' job), so the
 * token never reaches the browser. Reads are cached for a short while, per
 * repo, and a write clears the cache.
 */

import {
  brainMilestones,
  rerank,
  setBrainLine,
  type BrainKey,
  type BrainMilestone,
  type BrainMove,
  type GitHubMilestone,
  type RankChange,
} from "./milestones";

const API = "https://api.github.com";

/** How long a read of the milestones is reused. Short: the owner or an agent may change one on GitHub at any time. */
export const BRAIN_CACHE_MS = 30_000;

export type BrainConfig = { repo: string; token: string };

/** GitHub refused the token (401), or it can't see the repo or do that (403/404). */
export class BrainAuthError extends Error {
  constructor(
    message: string,
    /** True only when the token itself is refused: the brain is then switched off until it's pasted again. */
    readonly revoked: boolean
  ) {
    super(message);
  }
}

const cache = new Map<string, { at: number; list: BrainMilestone[] }>();

/** Forget every cached read: after a write, or when the repo or token changes. */
export function clearBrainCache(): void {
  cache.clear();
}

async function check(res: Response, what: string): Promise<Response> {
  if (res.ok) return res;
  let detail = "";
  try {
    detail = ((await res.json()) as { message?: string }).message ?? "";
  } catch {
    // Not JSON; the status says enough.
  }
  if (res.status === 401) throw new BrainAuthError(`${what}: GitHub rejected the token`, true);
  if (res.status === 403 || res.status === 404) {
    // GitHub answers 404 for a private repo the token can't see; 403 is a missing scope or the rate limit.
    throw new BrainAuthError(`${what}: the token can't ${res.status === 404 ? "see that repo" : "do that"}${detail ? ` (${detail})` : ""}`, false);
  }
  throw new Error(`${what} failed (${res.status})${detail ? `: ${detail}` : ""}`);
}

async function github(config: BrainConfig, path: string, what: string, init: RequestInit = {}): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      ...init,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${config.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
      cache: "no-store",
    });
  } catch (error) {
    throw new Error(`${what}: couldn't reach GitHub${error instanceof Error ? ` (${error.message})` : ""}`);
  }
  return check(res, what);
}

/** Which repo the token opens, and whether it can write milestones. The way a pasted token is checked before it's stored. */
export async function checkBrainRepo(config: BrainConfig): Promise<{ repo: string; canWrite: boolean }> {
  const json = (await (await github(config, `/repos/${config.repo}`, "Opening the repo")).json()) as {
    full_name?: string;
    permissions?: { push?: boolean; triage?: boolean };
  };
  return { repo: json.full_name ?? config.repo, canWrite: Boolean(json.permissions?.push || json.permissions?.triage) };
}

/** The open milestones that carry a top milestone, by Rank. Cached for `BRAIN_CACHE_MS` unless `fresh`. */
export async function readBrainMilestones(config: BrainConfig, { fresh = false } = {}): Promise<BrainMilestone[]> {
  const hit = cache.get(config.repo);
  if (!fresh && hit && Date.now() - hit.at < BRAIN_CACHE_MS) return hit.list;
  const raw = (await (
    await github(config, `/repos/${config.repo}/milestones?state=open&per_page=100`, "Reading the brain's milestones")
  ).json()) as GitHubMilestone[];
  const list = brainMilestones(Array.isArray(raw) ? raw : []);
  cache.set(config.repo, { at: Date.now(), list });
  return list;
}

/**
 * Set one line of a milestone's description, read fresh from GitHub just
 * before, so a change made there since isn't overwritten; every other line
 * stays as it is.
 */
export async function writeBrainLine(config: BrainConfig, number: number, key: BrainKey, value: string): Promise<void> {
  const path = `/repos/${config.repo}/milestones/${number}`;
  const current = (await (await github(config, path, "Reading the milestone")).json()) as GitHubMilestone;
  const description = setBrainLine(current.description, key, value);
  clearBrainCache();
  if (description === (current.description ?? "")) return;
  await github(config, path, "Saving the milestone", { method: "PATCH", body: JSON.stringify({ description }) });
}

/**
 * Move a milestone a place up or down: the Rank lines that change are
 * written one milestone at a time. If a write fails after another went
 * through, the ones written are put back; if that fails too, the error says
 * the order is half-changed and how to finish it by hand.
 */
export async function moveBrainMilestone(config: BrainConfig, number: number, move: BrainMove): Promise<void> {
  const list = await readBrainMilestones(config, { fresh: true });
  const changes = rerank(list, number, move);
  const done: RankChange[] = [];
  for (const change of changes) {
    try {
      await writeBrainLine(config, change.number, "rank", String(change.rank));
      done.push(change);
    } catch (error) {
      if (done.length === 0) throw error;
      const reason = error instanceof Error ? error.message : "GitHub refused a write";
      try {
        // Back to how it was, newest first. A Rank that wasn't there can't be taken out by a line change, so it stays as written.
        for (const written of [...done].reverse()) {
          if (written.was !== null) await writeBrainLine(config, written.number, "rank", String(written.was));
        }
      } catch {
        const titles = new Map(list.map((m) => [m.number, m.title]));
        const left = changes.filter((c) => !done.includes(c)).map((c) => `${titles.get(c.number) ?? c.number} to ${c.rank}`);
        throw new Error(`The order is half-changed: ${reason}. Set Rank of ${left.join(", ")} by hand on GitHub, or move it again.`);
      }
      throw new Error(`${reason}. Nothing moved: the Rank already written was put back.`);
    }
  }
}

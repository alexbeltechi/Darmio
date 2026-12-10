/**
 * The brain's milestones: a maker's brain is a GitHub repo, and each active
 * project there has a milestone whose description carries its top milestone,
 * after its first line, as plain lines:
 *
 *   Rank: 1
 *   Top milestone: 10 paid seats in cohort 3
 *   Now: 0 paid · 1 application
 *   By: 2027-01-10
 *
 * Pure: reading those lines, changing one of them and leaving every other
 * line as it was, and the order Rank gives. Shared by the server, the admin
 * and the tests; nothing here talks to GitHub.
 */

export const BRAIN_KEYS = {
  rank: "Rank",
  top: "Top milestone",
  now: "Now",
  by: "By",
} as const;
export type BrainKey = keyof typeof BRAIN_KEYS;

/** The longest Now a person or an agent may write: it's one line in a description. */
export const BRAIN_NOW_MAX = 200;

/** A brain milestone as the planner shows it. Only milestones with a `Top milestone:` line become one. */
export type BrainMilestone = {
  /** The GitHub milestone's number. */
  number: number;
  /** The project's name: the milestone's title. */
  title: string;
  /** The milestone's page on GitHub. */
  url: string;
  /** 1 is first; null when the line is missing or isn't a whole number, which sorts last. */
  rank: number | null;
  /** The top milestone, as a sentence. */
  top: string;
  /** Where it stands today, as written (often a number, then a note). */
  now: string | null;
  /** The day it's due, `YYYY-MM-DD`: the By line, or the milestone's due date. */
  by: string | null;
};

/** The brain as the admin sees it: which repo, never the token. */
export type BrainStatus = {
  state: "unconfigured" | "connected" | "rejected";
  repo?: string;
  connectedAt?: string;
  /**
   * Whether the token may write milestones: unknown (missing) until the first
   * change, false once GitHub refused one, true once one went through. False
   * makes Now and Rank read-only on Home.
   */
  canWrite?: boolean;
  /** Why the token is rejected, when known. */
  error?: string;
};

/** `owner/name`, as GitHub spells a repo. */
export const BRAIN_REPO_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;

type Fields = { rank: number | null; top: string | null; now: string | null; by: string | null };

const lineOf = (key: BrainKey) => new RegExp(`^(\\s*${BRAIN_KEYS[key]}\\s*:)(.*)$`, "i");

/** The description's lines up to the footer (`---`), which never holds a key. */
function bodyLines(description: string): string[] {
  const lines = description.split(/\r?\n/);
  const end = lines.findIndex((line) => line.trim() === "---");
  return end === -1 ? lines : lines.slice(0, end);
}

/** The four lines, each null when it's missing or empty. The first of a key counts. */
export function parseBrainFields(description: string | null | undefined): Fields {
  const lines = bodyLines(description ?? "");
  const value = (key: BrainKey) => {
    const pattern = lineOf(key);
    for (const line of lines) {
      const match = line.match(pattern);
      if (match) return match[2].trim() || null;
    }
    return null;
  };
  const rankText = value("rank");
  const rank = rankText && /^\d+$/.test(rankText) ? Number(rankText) : null;
  const byText = value("by");
  const by = byText?.match(/\b(\d{4}-\d{2}-\d{2})\b/)?.[1] ?? null;
  return { rank, top: value("top"), now: value("now"), by };
}

/** What GitHub returns for a milestone; only these fields are read. */
export type GitHubMilestone = {
  number: number;
  title: string;
  html_url?: string;
  description?: string | null;
  due_on?: string | null;
};

/** A GitHub milestone as the planner shows it, or null when it has no `Top milestone:` line. */
export function toBrainMilestone(raw: GitHubMilestone): BrainMilestone | null {
  const fields = parseBrainFields(raw.description);
  if (!fields.top) return null;
  return {
    number: raw.number,
    title: raw.title,
    url: raw.html_url ?? "",
    rank: fields.rank,
    top: fields.top,
    now: fields.now,
    by: fields.by ?? (raw.due_on ? raw.due_on.slice(0, 10) : null),
  };
}

/** By Rank, 1 first; no Rank goes last; a tie keeps the title's order. */
export function sortByRank<T extends { rank: number | null; title: string }>(list: T[]): T[] {
  return [...list].sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.title.localeCompare(b.title));
}

/** The planner's list from GitHub's: those with a top milestone, by Rank. */
export function brainMilestones(raw: GitHubMilestone[]): BrainMilestone[] {
  return sortByRank(raw.map(toBrainMilestone).filter((m): m is BrainMilestone => m !== null));
}

/**
 * The description with one line set to a new value and every other line, and
 * its line endings, as they were. A missing line is added after the last of
 * the four that's there, or after the first line. `null` takes the line out
 * (as when a move is put back on a milestone that had no Rank).
 */
export function setBrainLine(description: string | null | undefined, key: BrainKey, value: string | null): string {
  const text = description ?? "";
  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const footer = lines.findIndex((line) => line.trim() === "---");
  const end = footer === -1 ? lines.length : footer;
  const pattern = lineOf(key);
  const at = lines.slice(0, end).findIndex((line) => pattern.test(line));
  if (value === null) {
    if (at === -1) return text;
    lines.splice(at, 1);
    return lines.join(newline);
  }
  if (at !== -1) {
    lines[at] = lines[at].replace(pattern, (_all, label: string) => `${label} ${value}`);
    return lines.join(newline);
  }
  const keys = Object.keys(BRAIN_KEYS) as BrainKey[];
  let after = 0;
  lines.slice(0, end).forEach((line, index) => {
    if (keys.some((k) => lineOf(k).test(line))) after = index;
  });
  if (text === "") return `${BRAIN_KEYS[key]}: ${value}`;
  lines.splice(after + 1, 0, `${BRAIN_KEYS[key]}: ${value}`);
  return lines.join(newline);
}

/** A clean Now from what the admin or an agent sent, or a thrown reason. */
export function parseNow(value: unknown): string {
  const now = typeof value === "string" ? value.trim() : typeof value === "number" && Number.isFinite(value) ? String(value) : "";
  if (!now || now.length > BRAIN_NOW_MAX || /[\r\n]/.test(now)) {
    throw new Error(`Now is one line of text, up to ${BRAIN_NOW_MAX} characters`);
  }
  return now;
}

/**
 * The number a Now starts with ("3 paid · 1 application" → 3), or null: none
 * for a date, and none for a number with separators or decimals ("1,000",
 * "2.5", "1 000" with a thin space), which only Edit Now changes, so a step
 * never turns 1,000 into 2,000.
 */
export function nowCount(now: string | null): number | null {
  // The whole run of digits or nothing: a following digit forbids backtracking into "12.5" or "1,234".
  const match = now?.match(/^\s*(\d+)(?!\d|[,.'’\u2009\u202f]\d)(?!\S*[-/:])/);
  return match ? Number(match[1]) : null;
}

/**
 * The Now with its leading number moved by `by` (never below 0) and the note
 * after it kept, or null when it has no leading number to move: then only
 * typing a new Now makes sense, so nothing is written over the note.
 */
export function stepNow(now: string | null, by: number): string | null {
  const count = nowCount(now);
  if (count === null) return null;
  return (now as string).replace(/^(\s*)\d+/, `$1${Math.max(0, count + by)}`);
}

export const BRAIN_MOVES = ["up", "down"] as const;
export type BrainMove = (typeof BRAIN_MOVES)[number];

/** One Rank line to write, with the value it had, so a half-done move can be put back. */
export type RankChange = { number: number; rank: number; was: number | null };

/**
 * The Rank changes that move one milestone a place up or down. Normally the
 * two neighbours swap their Rank values and nothing else is written. Only
 * when a swap can't give that order (the same Rank, one has none, or a third
 * shares one of their Ranks) is the list numbered
 * 1, 2, 3… in its new order, writing just the Ranks that change. Moving the
 * first up or the last down changes nothing.
 */
export function rerank(list: BrainMilestone[], number: number, move: BrainMove): RankChange[] {
  const ordered = sortByRank(list);
  const at = ordered.findIndex((m) => m.number === number);
  if (at === -1) throw new Error(`Milestone ${number} isn't in the brain's planner`);
  const to = move === "up" ? at - 1 : at + 1;
  if (to < 0 || to >= ordered.length) return [];
  const [mine, theirs] = [ordered[at], ordered[to]];
  const intended = [...ordered];
  [intended[at], intended[to]] = [theirs, mine];
  if (mine.rank !== null && theirs.rank !== null && mine.rank !== theirs.rank) {
    const swap = [
      { number: mine.number, rank: theirs.rank, was: mine.rank },
      { number: theirs.number, rank: mine.rank, was: theirs.rank },
    ];
    // A third milestone sharing one of the two Ranks can sort between them after a swap; then number the list instead.
    const after = sortByRank(ordered.map((m) => ({ ...m, rank: swap.find((c) => c.number === m.number)?.rank ?? m.rank })));
    if (after.every((m, index) => m.number === intended[index].number)) return swap;
  }
  ordered.splice(0, ordered.length, ...intended);
  return ordered.map((m, index) => ({ number: m.number, rank: index + 1, was: m.rank })).filter((m) => m.rank !== m.was);
}

/** A name as two spellings of it compare: no case, accents or punctuation ("Café Noël" = "cafe noel"). */
export function matchName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

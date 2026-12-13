/**
 * Projects: one install, many projects (a portfolio, a club…),
 * each with its own database. Pure: the names
 * and rules the middleware, the admin and the server share.
 */
import type { ProjectPlan } from "@/lib/cms/planner";
import { slugify } from "@/lib/slug";

/** The admin's current project, remembered per browser. */
export const PROJECT_COOKIE = "darmio-project";
/** The project a request is for: set by the middleware from the cookie, or sent by an agent. */
export const PROJECT_HEADER = "x-darmio-project";

export const PROJECT_NAME_MAX = 60;
export const PROJECTS_MAX = 20;

/** Whether the site shows a project. A new project is private; one made before this existed counts as public. */
export const VISIBILITIES = ["public", "private"] as const;
export type Visibility = (typeof VISIBILITIES)[number];
export const VISIBILITY_LABELS: Record<Visibility, string> = { public: "Public", private: "Private" };

/** A clean visibility, or a thrown reason. */
export function parseVisibility(value: unknown): Visibility {
  if (typeof value === "string" && (VISIBILITIES as readonly string[]).includes(value)) return value as Visibility;
  throw new Error(`A project's visibility is one of: ${VISIBILITIES.join(", ")}`);
}

/** What the site does with a project that has no visibility saved: it shows it, as it always did. */
export const visibilityOf = (project: { visibility?: Visibility }): Visibility => project.visibility ?? "public";

/**
 * A post's own say on the site: "project" (the default) follows its project,
 * "public" shows it even when the project is private, "private" hides it even
 * when the project is public. Stored on the entry as `siteVisibility`, and only
 * when it isn't "project" (the older `visibility` field on every entry says
 * nothing: it was always "public").
 */
export const POST_VISIBILITIES = ["project", "public", "private"] as const;
export type PostVisibility = (typeof POST_VISIBILITIES)[number];
export const POST_VISIBILITY_LABELS: Record<PostVisibility, string> = { project: "Same as project", public: "Public", private: "Private" };

/** A clean post visibility, or a thrown reason. */
export function parsePostVisibility(value: unknown): PostVisibility {
  if (typeof value === "string" && (POST_VISIBILITIES as readonly string[]).includes(value)) return value as PostVisibility;
  throw new Error(`A post's visibility is one of: ${POST_VISIBILITIES.join(", ")}`);
}

/** What a post's choice comes to: its own, else its project's. */
export function effectivePostVisibility(post: { siteVisibility?: PostVisibility }, project: Visibility): Visibility {
  return post.siteVisibility && post.siteVisibility !== "project" ? post.siteVisibility : project;
}

/** The result in words, for the editor's properties: "Public", "Private", "Public, project is private". */
export function postVisibilityInWords(post: { siteVisibility?: PostVisibility }, project: Visibility): string {
  const result = effectivePostVisibility(post, project);
  const label = VISIBILITY_LABELS[result];
  return result === project ? label : `${label}, project is ${project}`;
}

/** A project as the admin sees it. */
export type ProjectSummary = {
  slug: string;
  name: string;
  /** A folder or link with what an agent should know first: who it's for, its voice, what's decided. */
  brain?: string;
  /** Public: the site shows it. Private: only the admin sees it. */
  visibility: Visibility;
  /** Its status, priority, date and milestone, for Home (lib/cms/planner.ts). */
  plan?: ProjectPlan;
  /** When anything in it last changed (ISO), for Home's cards. Only in the project list. */
  lastChange?: string;
};

/** A clean project name, or a thrown reason. */
export function parseProjectName(value: unknown): string {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name || name.length > PROJECT_NAME_MAX) throw new Error(`A project name needs 1–${PROJECT_NAME_MAX} characters`);
  if (!slugify(name)) throw new Error(`"${name}" needs at least one letter or number`);
  return name;
}

/** A clean brain location (folder or link), empty for none. */
export function parseBrain(value: unknown): string | undefined {
  const brain = typeof value === "string" ? value.trim() : "";
  if (brain.length > 500) throw new Error("A brain's location can be at most 500 characters");
  return brain || undefined;
}

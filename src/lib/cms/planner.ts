/**
 * The planner: what Home shows about each project beside its name (a status,
 * a priority, a date, and one milestone counted against a target), and how
 * Home lays the projects out (groups, their order, cards or a list). Pure:
 * the names and rules the admin, the API and agents share.
 */

export const PLAN_STATUSES = ["planned", "in-progress", "paused", "done"] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];
export const PLAN_STATUS_LABELS: Record<PlanStatus, string> = {
  planned: "Planned",
  "in-progress": "In progress",
  paused: "Paused",
  done: "Done",
};

export const PLAN_PRIORITIES = ["none", "low", "medium", "high", "urgent"] as const;
export type PlanPriority = (typeof PLAN_PRIORITIES)[number];
export const PLAN_PRIORITY_LABELS: Record<PlanPriority, string> = {
  none: "No priority",
  low: "Low",
  medium: "Medium",
  high: "High",
  urgent: "Urgent",
};

export const PLAN_MILESTONE_MAX = 120;

/**
 * Where a milestone's number can come from instead of a hand. One so far:
 * the Kit subscriber count, the whole list or the people with one tag.
 */
export const PLAN_SOURCES = ["kit"] as const;
export type PlanSourceKind = (typeof PLAN_SOURCES)[number];
export const PLAN_SOURCE_LABELS: Record<PlanSourceKind, string> = { kit: "Kit" };
export type PlanSource = { from: PlanSourceKind; tag?: { id: number; name: string } };

/** The number last read from a plan's source, and when. Written by the server, never sent by the admin. */
export type PlanReading = {
  value: number;
  readAt: string;
  /** The source it was read from (`sourceKey`). */
  key: string;
  /** Which connection read it (the project's own Kit key), so another connection's number is never reused. */
  connection?: string;
};

/** Which reading a source gives: a reading taken for another source (the tag changed) doesn't count. */
export function sourceKey(source: PlanSource): string {
  return source.tag ? `${source.from}:tag:${source.tag.id}` : source.from;
}

/** The reading that stands for this plan's number, or null when the hand number does. */
export function planReading(plan: ProjectPlan | undefined): PlanReading | null {
  if (!plan?.source || !plan.reading || plan.reading.key !== sourceKey(plan.source)) return null;
  return plan.reading;
}

/** Where the milestone's number stands: read from its source when there's a reading, else typed by hand. */
export function planCurrent(plan: ProjectPlan | undefined): number {
  return planReading(plan)?.value ?? plan?.current ?? 0;
}

function parseSource(value: unknown): PlanSource {
  const input = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  const from = oneOf(input.from, PLAN_SOURCES, "number source");
  if (input.tag === undefined || input.tag === null) return { from };
  const tag = input.tag as Record<string, unknown>;
  if (typeof tag !== "object" || !Number.isInteger(tag.id) || typeof tag.name !== "string" || !tag.name.trim()) {
    throw new Error("A source's tag is { id, name }");
  }
  return { from, tag: { id: tag.id as number, name: tag.name.trim() } };
}

/** A project's plan. Every part is optional: a project with none is only a name. */
export type ProjectPlan = {
  status?: PlanStatus;
  priority?: PlanPriority;
  /** The day it's due, `YYYY-MM-DD`. */
  date?: string;
  /** The milestone as a sentence: "10 paid seats". */
  milestone?: string;
  /** Where the milestone's number stands, typed by hand or by an agent. With a source, the fallback. */
  current?: number;
  target?: number;
  /** Where the number is read from instead, when it isn't typed. */
  source?: PlanSource;
  /** The source's last reading (server only; a saved plan drops it, and the next open reads again). */
  reading?: PlanReading;
  /** When the plan last changed (ISO). */
  updatedAt?: string;
};

function oneOf<T extends string>(value: unknown, allowed: readonly T[], what: string): T {
  if (typeof value === "string" && (allowed as readonly string[]).includes(value)) return value as T;
  throw new Error(`The ${what} is one of: ${allowed.join(", ")}`);
}

function count(value: unknown, what: string): number {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  throw new Error(`The ${what} is a number, 0 or more`);
}

/**
 * A clean plan from what the admin or an agent sent. A part that's missing,
 * null or empty is left out, so sending a plan replaces the whole of it.
 */
export function parsePlan(value: unknown): ProjectPlan {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("A plan is an object");
  const input = value as Record<string, unknown>;
  const given = (key: string) => input[key] !== undefined && input[key] !== null && input[key] !== "";
  const plan: ProjectPlan = {};
  if (given("status")) plan.status = oneOf(input.status, PLAN_STATUSES, "status");
  if (given("priority")) plan.priority = oneOf(input.priority, PLAN_PRIORITIES, "priority");
  if (given("date")) {
    if (typeof input.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input.date) || Number.isNaN(Date.parse(input.date))) {
      throw new Error("A plan's date is a day, as YYYY-MM-DD");
    }
    plan.date = input.date;
  }
  if (given("milestone")) {
    const milestone = typeof input.milestone === "string" ? input.milestone.trim() : "";
    if (!milestone || milestone.length > PLAN_MILESTONE_MAX) {
      throw new Error(`A plan's milestone is text, up to ${PLAN_MILESTONE_MAX} characters`);
    }
    plan.milestone = milestone;
  }
  if (given("current")) plan.current = count(input.current, "current number");
  if (given("target")) plan.target = count(input.target, "target");
  if (given("source")) plan.source = parseSource(input.source);
  return plan;
}

/** How far a plan's milestone is, when it has a target to count against. */
export function planProgress(plan: ProjectPlan | undefined): { value: number; max: number } | null {
  if (!plan?.target) return null;
  return { value: Math.min(planCurrent(plan), plan.target), max: plan.target };
}

export const PLANNER_VIEWS = ["cards", "list"] as const;
export type PlannerView = (typeof PLANNER_VIEWS)[number];
export const PLANNER_GROUPS_MAX = 20;
export const PLANNER_GROUP_NAME_MAX = 60;

export type PlannerGroup = { id: string; name: string; collapsed?: boolean };

/** How Home lays the projects out. Kept apart from the project list, whose own order says which project the site shows. */
export type PlannerLayout = {
  groups: PlannerGroup[];
  /** Project slugs in the order Home shows them; one that's missing goes last. */
  order: string[];
  /** Which group each project sits in, by slug; one that's missing sits above the groups. */
  placement: Record<string, string>;
  view: PlannerView;
};

export const EMPTY_PLANNER: PlannerLayout = { groups: [], order: [], placement: {}, view: "cards" };

/** A clean layout from what the admin or an agent sent, or a thrown reason. */
export function parsePlanner(value: unknown): PlannerLayout {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("A layout is an object");
  const input = value as Record<string, unknown>;
  const rawGroups = Array.isArray(input.groups) ? input.groups : [];
  if (rawGroups.length > PLANNER_GROUPS_MAX) throw new Error(`Home holds at most ${PLANNER_GROUPS_MAX} groups`);
  const seen = new Set<string>();
  const groups = rawGroups.map((raw): PlannerGroup => {
    const group = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
    const id = typeof group.id === "string" ? group.id : "";
    const name = typeof group.name === "string" ? group.name.trim() : "";
    if (!id || seen.has(id)) throw new Error("Every group needs an id of its own");
    if (!name || name.length > PLANNER_GROUP_NAME_MAX) {
      throw new Error(`A group's name needs 1–${PLANNER_GROUP_NAME_MAX} characters`);
    }
    seen.add(id);
    return { id, name, ...(group.collapsed === true ? { collapsed: true } : {}) };
  });
  const order = (Array.isArray(input.order) ? input.order : []).filter((slug): slug is string => typeof slug === "string");
  const rawPlacement = (typeof input.placement === "object" && input.placement !== null ? input.placement : {}) as Record<string, unknown>;
  const placement: Record<string, string> = {};
  for (const [slug, id] of Object.entries(rawPlacement)) {
    // A project placed in a group that's gone goes back above the groups.
    if (typeof id === "string" && seen.has(id)) placement[slug] = id;
  }
  const view = input.view === undefined ? "cards" : oneOf(input.view, PLANNER_VIEWS, "view");
  return { groups, order: [...new Set(order)], placement, view };
}

export type PlannerSection<T> = { group: PlannerGroup | null; items: T[] };

/**
 * The projects as Home draws them: those in no group first, then each group
 * in order with its own, every list in the layout's order (a project the
 * layout hasn't seen yet goes last).
 */
export function arrangeProjects<T extends { slug: string }>(layout: PlannerLayout, projects: T[]): PlannerSection<T>[] {
  const place = new Map(layout.order.map((slug, index) => [slug, index]));
  const sorted = projects
    .map((project, index) => ({ project, at: place.get(project.slug) ?? layout.order.length + index }))
    .sort((a, b) => a.at - b.at)
    .map(({ project }) => project);
  const ids = new Set(layout.groups.map((group) => group.id));
  const groupOf = (slug: string) => (ids.has(layout.placement[slug]) ? layout.placement[slug] : null);
  return [
    { group: null, items: sorted.filter((project) => groupOf(project.slug) === null) },
    ...layout.groups.map((group) => ({ group, items: sorted.filter((project) => groupOf(project.slug) === group.id) })),
  ];
}

/** The layout after a project is dropped into a group (null: above the groups), before another project or last. */
export function moveProject(layout: PlannerLayout, slugs: string[], slug: string, groupId: string | null, before: string | null): PlannerLayout {
  // Start from every project, so one the layout hasn't seen keeps its place.
  const known = [...layout.order.filter((s) => slugs.includes(s)), ...slugs.filter((s) => !layout.order.includes(s))];
  const order = known.filter((s) => s !== slug);
  const at = before && before !== slug ? order.indexOf(before) : -1;
  order.splice(at === -1 ? order.length : at, 0, slug);
  const { [slug]: _was, ...placement } = layout.placement;
  return { ...layout, order, placement: groupId ? { ...placement, [slug]: groupId } : placement };
}

/** The layout after a group is dropped before another (null: last). */
export function moveGroup(layout: PlannerLayout, id: string, before: string | null): PlannerLayout {
  const group = layout.groups.find((g) => g.id === id);
  if (!group || before === id) return layout;
  const groups = layout.groups.filter((g) => g.id !== id);
  const at = before ? groups.findIndex((g) => g.id === before) : -1;
  groups.splice(at === -1 ? groups.length : at, 0, group);
  return { ...layout, groups };
}

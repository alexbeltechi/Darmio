/**
 * Whether a change to an entry must refresh the public site's cached pages.
 * Staged edits to a published entry stay off the site, so they don't, except
 * a visibility change: it is never staged, it goes live at once, so the feeds
 * and the post page must forget the post (or learn of it) at once too.
 */
export function needsSiteRevalidation(change: { stage?: boolean; status?: unknown; siteVisibility?: unknown; entryStatus?: string }): boolean {
  if (change.siteVisibility !== undefined) return true;
  if (change.stage) return false;
  return change.entryStatus === "published" || Boolean(change.status);
}

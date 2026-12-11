/**
 * A save carries the `updatedAt` of the entry it was loaded from. If the stored
 * entry has moved on since (another tab or an agent saved), the save is stale
 * and must not overwrite it. A save that carries no version isn't checked
 * (agents and older clients keep working).
 */
export function isStaleSave(loadedUpdatedAt: unknown, currentUpdatedAt: string | undefined): boolean {
  if (typeof loadedUpdatedAt !== "string" || !loadedUpdatedAt) return false;
  if (!currentUpdatedAt) return false;
  return loadedUpdatedAt !== currentUpdatedAt;
}

export const STALE_SAVE_MESSAGE = "Changed elsewhere. Reload to see it.";

/**
 * Which project's library holds the pictures of a post the site shows from a
 * project it doesn't otherwise show (a post set to Public there). Filled as
 * those posts are read, and used by `getMediaByIds`, so a visitor's request
 * only ever looks up the media such posts reference, in their own project's
 * library, and never searches the other projects' libraries at large.
 */
const globalWithForeign = global as typeof globalThis & {
  _darmioForeignMedia?: Map<string, string>;
  _darmioForeignCarousels?: Map<string, string>;
};
const MAX_REMEMBERED = 5000;

export function rememberForeignMedia(mediaIds: string[], dbName: string) {
  const map = (globalWithForeign._darmioForeignMedia ??= new Map());
  if (map.size > MAX_REMEMBERED) map.clear();
  for (const id of mediaIds) map.set(id, dbName);
}

/** The same for the carousels such a post embeds: they are read from their own project, never searched for. */
export function rememberForeignCarousels(carouselIds: string[], dbName: string) {
  const map = (globalWithForeign._darmioForeignCarousels ??= new Map());
  if (map.size > MAX_REMEMBERED) map.clear();
  for (const id of carouselIds) map.set(id, dbName);
}

/** The carousel ids given, grouped by the database that holds them; ids never remembered are left out. */
export function foreignCarouselsByDb(carouselIds: string[]): Map<string, string[]> {
  const byDb = new Map<string, string[]>();
  const map = globalWithForeign._darmioForeignCarousels;
  if (!map) return byDb;
  for (const id of carouselIds) {
    const dbName = map.get(id);
    if (dbName) byDb.set(dbName, [...(byDb.get(dbName) ?? []), id]);
  }
  return byDb;
}

/** The ids given, grouped by the database that holds them; ids never remembered are left out. */
export function foreignMediaByDb(mediaIds: string[]): Map<string, string[]> {
  const map = globalWithForeign._darmioForeignMedia;
  const byDb = new Map<string, string[]>();
  if (!map) return byDb;
  for (const id of mediaIds) {
    const dbName = map.get(id);
    if (dbName) byDb.set(dbName, [...(byDb.get(dbName) ?? []), id]);
  }
  return byDb;
}

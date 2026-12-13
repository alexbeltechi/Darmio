import type { Db } from "mongodb";

/**
 * Every index Darmio needs on a site's content database, created in one place.
 * `getDb` runs this once per database per server instance, so a new install and
 * an old one both end up with the same indexes. Creating an index that exists
 * is a no-op, and building one changes no stored data.
 *
 * Add a new index here, not in the module that uses it.
 */
export async function ensureIndexes(db: Db): Promise<void> {
  // Listing a collection's entries by status and date, newest first (`entrySort`
  // adds `_id` as the tie-break): the list is read in index order, never sorted in memory.
  await db.collection("entries").createIndex(
    { collection: 1, status: 1, "data.date": -1, _id: -1 },
    { name: "entries_list_by_date" },
  );
  // The same list with no status filter, which is how the admin's Posts workspace reads it.
  await db.collection("entries").createIndex(
    { collection: 1, "data.date": -1, _id: -1 },
    { name: "entries_all_by_date" },
  );
}

/**
 * MongoDB Storage Implementation
 * 
 * Replaces file-based storage with MongoDB for content entries
 */

import { getEntryMediaIds } from "@/lib/cms/entry-media";
import { entryWriteFilter, STALE_SAVE_MESSAGE } from "@/lib/cms/stale-save";
import { foreignCarouselsByDb, rememberForeignCarousels, rememberForeignMedia } from "@/lib/db/foreign-media";
import { getDb, getMongoClient, getSiteView, Collections, withoutId } from "@/lib/db/mongodb";
import { parsePostVisibility, type PostVisibility } from "@/lib/cms/projects";
import type { ContentSource, Entry, EntryStatus } from "@/lib/cms/types";
import { getCollection, validateEntryData } from "@/lib/cms/schema";
import { withSchemaVersion } from "@/lib/cms/schema-version";
import { slugify } from "@/lib/slug";
import { CAROUSEL_NOT_APPROVED, carouselIdsOf, carouselMayGoLive } from "@/lib/cms/carousel";

/**
 * An entry as the public may see it: without `pendingData`, the edits to a
 * published entry that haven't been published yet, and without a carousel's
 * `reviewNote`, the owner's private answer to an agent. Every public read
 * (site pages, the public API) goes through this, so unpublished work and
 * review notes never ship in HTML or JSON.
 */
export function withoutPending<T extends Entry>(entry: T): T {
  const hasNote = Boolean(entry.data) && "reviewNote" in entry.data;
  if (!("pendingData" in entry) && !hasNote) return entry;
  const rest = { ...entry };
  delete rest.pendingData;
  if (hasNote) {
    const data = { ...entry.data };
    delete data.reviewNote;
    rest.data = data;
  }
  return rest;
}

/**
 * Write an entry back, dropping `pendingData` from the document when it's
 * gone. Its `schemaVersion` stays as stored: an edit doesn't migrate it.
 */
async function saveDoc(collection: string, slug: string, entry: Entry, loadedUpdatedAt?: string): Promise<boolean> {
  const db = await getDb();
  const { pendingData, schemaVersion, siteVisibility, ...rest } = entry;
  // Absent means the same as the project: a post set back to that loses the field.
  const unset: Record<string, ""> = {};
  if (!pendingData) unset.pendingData = "";
  if (!siteVisibility) unset.siteVisibility = "";
  const result = await db.collection(Collections.ENTRIES).updateOne(
    entryWriteFilter(collection, slug, loadedUpdatedAt),
    {
      $set: { ...rest, ...(pendingData ? { pendingData } : {}), ...(siteVisibility ? { siteVisibility } : {}) },
      ...(Object.keys(unset).length ? { $unset: unset } : {}),
    }
  );
  return result.matchedCount > 0;
}

/** Fields an entry stores at its top level; any other sort field (the schema's `date`) lives in `data`. */
// Every key of EntryBase but the two data bags: the record type fails to compile when a field is added and missed here.
const ENTRY_OWN_KEYS: Record<Exclude<keyof Entry, "data" | "pendingData">, true> = {
  id: true, schemaVersion: true, collection: true, slug: true, previousSlugs: true, status: true, visibility: true,
  createdAt: true, updatedAt: true, publishedAt: true, scheduledAt: true, authorId: true, contributors: true,
  seo: true, source: true, metadata: true, external: true, siteVisibility: true,
};
const ENTRY_OWN_FIELDS = new Set<string>(Object.keys(ENTRY_OWN_KEYS));

/**
 * A stable sort for paging: the field where the entry really keeps it, then `_id`,
 * so rows that tie (or lack the field) never repeat or vanish between pages.
 */
export function entrySort(field: string | undefined, direction: "asc" | "desc" | undefined): { [key: string]: 1 | -1 } {
  const dir = direction === "asc" ? 1 : -1;
  const name = field || "createdAt";
  const path = ENTRY_OWN_FIELDS.has(name) || name.startsWith("data.") ? name : `data.${name}`;
  return { [path]: dir, _id: dir };
}

/**
 * The query for a list of a collection's entries. `review` keeps carousels in that review state, as the
 * owner sees them: the unpublished changes when there are some, else the live data.
 */
export function entriesFilter(collection: string, options: { status?: EntryStatus; review?: string } = {}): Record<string, unknown> {
  const filter: Record<string, unknown> = { collection };
  if (options.status) filter.status = options.status;
  if (options.review) {
    filter.$or = [
      { "pendingData.kind": "carousel", "pendingData.review": options.review },
      { pendingData: { $exists: false }, "data.kind": "carousel", "data.review": options.review },
    ];
  }
  return filter;
}

const globalWithIndexes = global as typeof globalThis & { _darmioSiteIndexes?: Set<string> };

/** The index the public site's post reads use, made once per database, and never in a way that fails a read. */
async function ensureSiteIndex(db: Awaited<ReturnType<typeof getDb>>) {
  const done = (globalWithIndexes._darmioSiteIndexes ??= new Set());
  if (done.has(db.databaseName)) return;
  done.add(db.databaseName);
  try {
    await db.collection(Collections.ENTRIES).createIndex({ collection: 1, status: 1, siteVisibility: 1 });
  } catch (error) {
    done.delete(db.databaseName);
    console.error("Couldn't make the site's index:", error);
  }
}

export async function listEntries(
  collection: string,
  options: {
    status?: EntryStatus;
    review?: string;
    limit?: number;
    offset?: number;
    sortField?: string;
    sortDirection?: "asc" | "desc";
    /** For the public site: leave out posts set to Private. */
    onSite?: boolean;
  } = {}
): Promise<{ entries: Entry[]; total: number }> {
  const db = await getDb();
  const entriesCollection = db.collection(Collections.ENTRIES);

  const filter = entriesFilter(collection, options);
  if (options.onSite && collection === "posts") {
    filter.siteVisibility = { $ne: "private" };
    await ensureSiteIndex(db);
  }

  const total = await entriesCollection.countDocuments(filter);

  const sort = entrySort(options.sortField, options.sortDirection);

  const limit = options.limit || 1000;
  const offset = options.offset || 0;

  const cursor = entriesCollection
    .find(filter)
    .sort(sort)
    .skip(offset)
    .limit(limit);

  const rawEntries = await cursor.toArray();
  
  const entries = rawEntries.map((doc) => {
    return withoutId<Entry>(doc);
  });

  return { entries, total };
}

/** Every entry in every collection, for work across the whole site (Remove examples). */
export async function listAllEntries(): Promise<Entry[]> {
  const db = await getDb();
  const docs = await db.collection(Collections.ENTRIES).find({}).toArray();
  return docs.map((doc) => withoutId<Entry>(doc));
}

/** How many entries in each collection are marked as an example site's (`metadata.example`). */
export async function countExampleEntries(): Promise<Record<string, number>> {
  const db = await getDb();
  const rows = await db
    .collection(Collections.ENTRIES)
    .aggregate<{ _id: string; count: number }>([{ $match: { "metadata.example": true } }, { $group: { _id: "$collection", count: { $sum: 1 } } }])
    .toArray();
  return Object.fromEntries(rows.map((row) => [row._id, row.count]));
}

export async function getEntry(
  collection: string,
  slug: string
): Promise<Entry | null> {
  const db = await getDb();
  const entriesCollection = db.collection(Collections.ENTRIES);

  const doc = await entriesCollection.findOne({ collection, slug });
  if (!doc) return null;
  
  return withoutId<Entry>(doc);
}

/** Several entries of a collection by id, in no particular order; ids not found are left out. */
export async function getEntriesByIds(collection: string, ids: string[]): Promise<Entry[]> {
  if (!ids.length) return [];
  const db = await getDb();
  const docs = await db.collection(Collections.ENTRIES).find({ collection, id: { $in: ids } }).toArray();
  return docs.map((doc) => withoutId<Entry>(doc));
}

/**
 * The embedded carousels of a post shown from another project (set to
 * Public there), for a visitor: only ids `publicPostsElsewhere` remembered,
 * read from their own project, and only a published one set to Public there.
 * Their pictures are remembered, so `getMediaByIds` finds them too.
 */
export async function getForeignCarouselsByIds(ids: string[]): Promise<Entry[]> {
  if (!ids.length || !(await getSiteView())) return [];
  const byDb = foreignCarouselsByDb(ids);
  if (byDb.size === 0) return [];
  const client = await getMongoClient();
  const lists = await Promise.all(
    [...byDb].map(async ([dbName, dbIds]) => {
      const docs = await client
        .db(dbName)
        .collection(Collections.ENTRIES)
        .find({ collection: "posts", id: { $in: dbIds }, status: "published", siteVisibility: "public" })
        .toArray();
      const entries = docs.map((doc) => withoutPending(withoutId<Entry>(doc)));
      for (const entry of entries) rememberForeignMedia(getEntryMediaIds(entry), dbName);
      return entries;
    })
  );
  return lists.flat();
}

export async function createEntry(
  collection: string,
  data: {
    title?: string;
    slug?: string;
    status?: EntryStatus;
    data: Record<string, unknown>;
    publishedAt?: string | null;
    metadata?: Record<string, unknown>;
    source?: ContentSource;
    /** A post's own say on the public site; "project" (or none) follows its project. */
    siteVisibility?: unknown;
  }
): Promise<{ entry?: Entry; error?: string }> {
  const db = await getDb();
  const entriesCollection = db.collection(Collections.ENTRIES);

  let siteVisibility: PostVisibility | undefined;
  try {
    siteVisibility = collection === "posts" && data.siteVisibility !== undefined ? parsePostVisibility(data.siteVisibility) : undefined;
  } catch (error) {
    return { error: (error as Error).message };
  }

  const schema = await getCollection(collection);
  if (!schema) {
    return { error: `Collection "${collection}" not found` };
  }

  // Validate data against schema (required fields only enforced when publishing)
  const status = data.status || "draft";
  if (status === "published" && !carouselMayGoLive(data.data)) return { error: CAROUSEL_NOT_APPROVED };
  const validation = validateEntryData(schema, data.data, status);
  if (!validation.valid) {
    return { error: validation.errors.join(", ") };
  }

  const titleField = schema.admin.titleField;
  const title = (data.data[titleField] as string) || data.title || "untitled";
  let slug = data.slug || slugify(title);

  const existing = await getEntry(collection, slug);
  if (existing) {
    slug = `${slug}-${Date.now()}`;
  }

  const now = new Date().toISOString();

  const entry: Entry = withSchemaVersion({
    id: crypto.randomUUID(),
    collection,
    slug,
    status: data.status || "draft",
    visibility: "public",
    ...(siteVisibility && siteVisibility !== "project" ? { siteVisibility } : {}),
    createdAt: now,
    updatedAt: now,
    // An explicit publishedAt lets archive imports sort by their real date
    // rather than their upload time (the public feed sorts on this field).
    publishedAt:
      data.publishedAt !== undefined
        ? data.publishedAt
        : data.status === "published"
          ? now
          : null,
    authorId: null,
    data: data.data as Entry["data"],
    metadata: data.metadata,
    source: data.source || { origin: "web", ingestedAt: now },
  });

  await entriesCollection.insertOne(entry as unknown as Record<string, unknown>);

  return { entry };
}

export async function updateEntry(
  collection: string,
  slug: string,
  updates: {
    slug?: string;
    status?: EntryStatus;
    data?: Record<string, unknown>;
    publishedAt?: string | null;
    metadata?: Record<string, unknown>;
    source?: ContentSource;
    /** A post's own say on the public site; "project" takes it back to following its project. Live at once, not staged. */
    siteVisibility?: unknown;
    /**
     * Save `data` as the editor's working copy rather than the live one. On a
     * published entry it goes to `pendingData` and the site doesn't change
     * until `publishEntry`; on a draft (nothing live) it's written to `data`.
     */
    stage?: boolean;
    /**
     * `null` discards the unpublished changes. An object merges into them,
     * only when there are some: for background writes (cross-post results,
     * media swaps) that must survive the next publish.
     */
    pendingData?: Record<string, unknown> | null;
    /** The `updatedAt` this save was made from: the write only lands while the stored entry still has it. */
    loadedUpdatedAt?: string;
  }
): Promise<{ entry?: Entry; error?: string; conflict?: boolean }> {
  const existing = await getEntry(collection, slug);
  if (!existing) {
    return { error: `Entry "${slug}" not found in "${collection}"` };
  }

  const schema = await getCollection(collection);
  if (!schema) {
    return { error: `Collection "${collection}" not found` };
  }

  const { stage, pendingData: pendingUpdate, loadedUpdatedAt, siteVisibility: siteVisibilityUpdate, ...rawFields } = updates;
  let siteVisibility = existing.siteVisibility;
  if (collection === "posts" && siteVisibilityUpdate !== undefined) {
    try {
      const next = parsePostVisibility(siteVisibilityUpdate);
      siteVisibility = next === "project" ? undefined : next;
    } catch (error) {
      return { error: (error as Error).message };
    }
  }
  // A field left out must keep the entry's own value: spreading an explicit
  // `undefined` over it would be saved as null (autosave sends no status).
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([, value]) => value !== undefined)) as typeof rawFields;
  const status = fields.status || existing.status;
  const staging = Boolean(stage && fields.data && existing.status === "published" && status === "published");

  // Live data: untouched while staging a published entry. A published entry
  // going back to draft takes its unpublished changes with it, as there's no
  // longer a live version to keep them apart from.
  let mergedData = existing.data as Record<string, unknown>;
  let pendingData = existing.pendingData as Record<string, unknown> | undefined;
  if (staging) {
    // A cleared review note stays as `reviewNote: null` in the staged data: it's the marker that
    // deletes the note from live data when the changes are merged (mergeStaged, publishEntry).
    pendingData = { ...existing.data, ...pendingData, ...fields.data };
    // Edited back to exactly what's live: nothing left to publish.
    if (JSON.stringify(mergeStaged(existing.data, pendingData)) === JSON.stringify(existing.data)) pendingData = undefined;
  } else {
    if (status !== "published" && pendingData) {
      mergedData = mergeStaged(mergedData, pendingData);
      pendingData = undefined;
    }
    if (fields.data) mergedData = { ...mergedData, ...fields.data };
  }
  // The owner clears a carousel's review note with null: the key goes, it isn't stored as null.
  mergedData = withoutNullNote(mergedData);
  // A note cleared on the live data must not come back from older staged data.
  if (!staging && pendingData && fields.data && "reviewNote" in fields.data && fields.data.reviewNote === null) {
    pendingData = { ...pendingData };
    delete pendingData.reviewNote;
  }
  if (pendingUpdate === null) pendingData = undefined;
  else if (pendingUpdate && pendingData) pendingData = { ...pendingData, ...pendingUpdate };

  // Validate what will be live. Staged edits are checked when they're published.
  // A carousel is live only as the owner approved it (publish, bulk publish, a schedule). Unpublished changes
  // staged beside a live one don't count until they're published.
  if (status === "published" && !carouselMayGoLive(mergedData)) return { error: CAROUSEL_NOT_APPROVED };
  const validation = validateEntryData(schema, mergedData, status);
  if (!validation.valid) {
    return { error: validation.errors.join(", ") };
  }

  const now = new Date().toISOString();

  // Handle slug change - track previous slugs for redirect mapping on migration
  let newSlug = slug;
  let previousSlugs = existing.previousSlugs || [];
  if (updates.slug && updates.slug !== slug) {
    const slugExists = await getEntry(collection, updates.slug);
    if (slugExists) {
      return { error: `Slug "${updates.slug}" is already in use` };
    }
    // Track the old slug for redirect mapping (deduplicate)
    if (!previousSlugs.includes(slug)) {
      previousSlugs = [...previousSlugs, slug];
    }
    newSlug = updates.slug;
  }

  const updated = {
    ...existing,
    ...fields,
    slug: newSlug,
    previousSlugs,
    siteVisibility,
    data: mergedData as Entry["data"],
    pendingData: pendingData as Entry["pendingData"],
    metadata: updates.metadata ?? existing.metadata,
    source: updates.source ?? existing.source,
    updatedAt: now,
    publishedAt:
      fields.publishedAt !== undefined
        ? fields.publishedAt
        : fields.status === "published" && !existing.publishedAt
          ? now
          : existing.publishedAt,
  } as Entry;

  // Written against the version it was loaded from; also the version it read just now, when none was sent.
  const landed = await saveDoc(collection, slug, updated, loadedUpdatedAt);
  if (!landed) return { error: STALE_SAVE_MESSAGE, conflict: true };
  return { entry: updated };
}

/**
 * Publish an entry: its unpublished changes become the live version, or a
 * draft goes live. A draft that's never been published takes its slug from
 * its title here (drafts keep their placeholder slug while being written, so
 * autosave never moves the page under you).
 */
export async function publishEntry(collection: string, slug: string): Promise<{ entry?: Entry; error?: string }> {
  const existing = await getEntry(collection, slug);
  if (!existing) return { error: `Entry "${slug}" not found` };

  const data = { ...existing.data, ...existing.pendingData } as Record<string, unknown>;

  let newSlug: string | undefined;
  // A post's first publish takes its slug from the final title; a page keeps
  // the URL it was given.
  if (collection !== "pages" && !existing.publishedAt && typeof data.title === "string" && data.title.trim()) {
    const fromTitle = slugify(data.title);
    if (fromTitle && fromTitle !== slug && !(await getEntry(collection, fromTitle))) newSlug = fromTitle;
  }

  return updateEntry(collection, slug, { status: "published", data, pendingData: null, slug: newSlug });
}

export async function deleteEntry(
  collection: string,
  slug: string
): Promise<{ success: boolean; error?: string }> {
  const db = await getDb();
  const entriesCollection = db.collection(Collections.ENTRIES);

  const result = await entriesCollection.deleteOne({ collection, slug });
  
  if (result.deletedCount === 0) {
    return { success: false, error: `Entry "${slug}" not found` };
  }

  return { success: true };
}

/**
 * Get all published entries (for public site)
 */
export async function getPublishedEntries(
  collection?: string
): Promise<Entry[]> {
  const db = await getDb();
  const entriesCollection = db.collection(Collections.ENTRIES);

  // A carousel live without the owner's yes (published before that was checked) stays off the site.
  const filter: Record<string, unknown> = { status: "published", $or: [{ "data.kind": { $ne: "carousel" } }, { "data.review": "approved" }] };
  if (collection) {
    filter.collection = collection;
  }
  // A post set to Private stays off the site, whatever its project is.
  if (collection === "posts") {
    filter.siteVisibility = { $ne: "private" };
    await ensureSiteIndex(db);
  }

  const rawEntries = await entriesCollection
    .find(filter)
    .sort({ publishedAt: -1, createdAt: -1 })
    .toArray();

  // Entries here go into the public site's pages, and from them to the browser:
  // only what the site shows (no provenance, notes or migration references).
  const own = rawEntries.map((doc) => publicEntry(withoutId<Entry>(doc)) as Entry);
  if (collection !== "posts") return own;

  // A visitor also gets the posts set to Public in projects the site doesn't
  // show, in the same list, with nothing to say where they come from.
  const elsewhere = await publicPostsElsewhere(undefined, new Set(own.map((post) => post.slug)));
  if (elsewhere.length === 0) return own;
  const byDate = (entry: Entry) => entry.publishedAt || entry.createdAt;
  return [...own, ...elsewhere].sort((a, b) => byDate(b).localeCompare(byDate(a)));
}

/**
 * The published posts set to Public in the projects the site doesn't show,
 * for a visitor (none for anyone but a visitor). Their categories belong to
 * their own project and are simply not known here, so such a post sits in no
 * category. Their pictures are found in their own project's library only
 * (`rememberForeignMedia`). A slug the shown project, or an earlier project,
 * already uses is left out, so every card opens its own post.
 */
async function publicPostsElsewhere(slug?: string, taken: ReadonlySet<string> = new Set()): Promise<Entry[]> {
  const view = await getSiteView();
  if (!view || view.others.length === 0) return [];
  const client = await getMongoClient();
  const lists = await Promise.all(
    view.others.map(async (project) => {
      const docs = await client
        .db(project.dbName)
        .collection(Collections.ENTRIES)
        .find({ collection: "posts", status: "published", siteVisibility: "public", ...(slug ? { slug } : {}) })
        .toArray();
      const posts = docs.map((doc) => publicEntry(withoutId<Entry>(doc)) as Entry);
      for (const post of posts) {
        rememberForeignMedia(getEntryMediaIds(post), project.dbName);
        rememberForeignCarousels(carouselIdsOf(post.data?.content), project.dbName);
      }
      return posts;
    })
  );
  return firstOfEachSlug(lists, taken);
}

/** Posts from several projects in one list: a slug already in `taken`, or in an earlier list, is dropped. */
export function firstOfEachSlug<T extends { slug: string }>(lists: T[][], taken: ReadonlySet<string> = new Set()): T[] {
  const seen = new Set(taken);
  const out: T[] = [];
  for (const post of lists.flat()) {
    if (seen.has(post.slug)) continue;
    seen.add(post.slug);
    out.push(post);
  }
  return out;
}

/**
 * An entry as a visitor may read it in JSON: only what the site itself shows.
 * Where it came from (`source`), the maker's notes (`metadata`), migration
 * references (`external`), old slugs and unpublished edits stay out.
 */
export function publicEntry<T extends Entry>(entry: T): Omit<T, "source" | "metadata" | "external" | "previousSlugs" | "pendingData"> {
  const rest = { ...withoutPending(entry) } as Record<string, unknown>;
  for (const key of ["source", "metadata", "external", "previousSlugs", "pendingData"]) delete rest[key];
  return rest as Omit<T, "source" | "metadata" | "external" | "previousSlugs" | "pendingData">;
}

/**
 * A post for the public post page: the shown project's own, unless it is
 * Private, else one set to Public in another project. Null when none is
 * there to read. For anyone but a visitor it is the post in their project.
 */
export async function getSitePost(slug: string): Promise<Entry | null> {
  const own = await getEntry("posts", slug);
  if (own && own.status === "published" && own.siteVisibility !== "private") return publicEntry(own) as Entry;
  return (await publicPostsElsewhere(slug))[0] ?? null;
}


/**
 * Live data with its staged changes merged in. A staged `reviewNote: null`
 * (the owner cleared the note) removes the note instead of being stored.
 */
export function mergeStaged(live: Record<string, unknown>, staged?: Record<string, unknown>): Record<string, unknown> {
  return withoutNullNote({ ...live, ...staged });
}

function withoutNullNote(d: Record<string, unknown>): Record<string, unknown> {
  if (!("reviewNote" in d) || d.reviewNote !== null) return d;
  const rest = { ...d };
  delete rest.reviewNote;
  return rest;
}

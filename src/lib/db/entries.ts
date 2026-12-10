/**
 * MongoDB Storage Implementation
 * 
 * Replaces file-based storage with MongoDB for content entries
 */

import { getEntryMediaIds } from "@/lib/cms/entry-media";
import { rememberForeignMedia } from "@/lib/db/foreign-media";
import { getDb, getMongoClient, getSiteView, Collections, withoutId } from "@/lib/db/mongodb";
import { parsePostVisibility, type PostVisibility } from "@/lib/cms/projects";
import type { ContentSource, Entry, EntryStatus } from "@/lib/cms/types";
import { getCollection, validateEntryData } from "@/lib/cms/schema";
import { withSchemaVersion } from "@/lib/cms/schema-version";
import { slugify } from "@/lib/slug";

/**
 * An entry as the public may see it: without `pendingData`, the edits to a
 * published entry that haven't been published yet. Every public read (site
 * pages, the public API) goes through this, so unpublished work never ships
 * in HTML or JSON.
 */
export function withoutPending<T extends Entry>(entry: T): T {
  if (!("pendingData" in entry)) return entry;
  const rest = { ...entry };
  delete rest.pendingData;
  return rest;
}

/**
 * Write an entry back, dropping `pendingData` from the document when it's
 * gone. Its `schemaVersion` stays as stored: an edit doesn't migrate it.
 */
async function saveDoc(collection: string, slug: string, entry: Entry) {
  const db = await getDb();
  const { pendingData, schemaVersion, siteVisibility, ...rest } = entry;
  // Absent means the same as the project: a post set back to that loses the field.
  const unset: Record<string, ""> = {};
  if (!pendingData) unset.pendingData = "";
  if (!siteVisibility) unset.siteVisibility = "";
  await db.collection(Collections.ENTRIES).updateOne(
    { collection, slug },
    {
      $set: { ...rest, ...(pendingData ? { pendingData } : {}), ...(siteVisibility ? { siteVisibility } : {}) },
      ...(Object.keys(unset).length ? { $unset: unset } : {}),
    }
  );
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

  const filter: Record<string, unknown> = { collection };
  if (options.status) {
    filter.status = options.status;
  }
  if (options.onSite && collection === "posts") {
    filter.siteVisibility = { $ne: "private" };
    await ensureSiteIndex(db);
  }

  const total = await entriesCollection.countDocuments(filter);

  const sortField = options.sortField || "createdAt";
  const sortDir = options.sortDirection === "asc" ? 1 : -1;
  const sort: { [key: string]: 1 | -1 } = { [sortField]: sortDir as 1 | -1 };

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
  }
): Promise<{ entry?: Entry; error?: string }> {
  const existing = await getEntry(collection, slug);
  if (!existing) {
    return { error: `Entry "${slug}" not found in "${collection}"` };
  }

  const schema = await getCollection(collection);
  if (!schema) {
    return { error: `Collection "${collection}" not found` };
  }

  const { stage, pendingData: pendingUpdate, siteVisibility: siteVisibilityUpdate, ...rawFields } = updates;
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
    pendingData = { ...existing.data, ...pendingData, ...fields.data };
    // Edited back to exactly what's live: nothing left to publish.
    if (JSON.stringify({ ...existing.data, ...pendingData }) === JSON.stringify(existing.data)) pendingData = undefined;
  } else {
    if (status !== "published" && pendingData) {
      mergedData = { ...mergedData, ...pendingData };
      pendingData = undefined;
    }
    if (fields.data) mergedData = { ...mergedData, ...fields.data };
  }
  if (pendingUpdate === null) pendingData = undefined;
  else if (pendingUpdate && pendingData) pendingData = { ...pendingData, ...pendingUpdate };

  // Validate what will be live. Staged edits are checked when they're published.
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

  await saveDoc(collection, slug, updated);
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

  const filter: Record<string, unknown> = { status: "published" };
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
      for (const post of posts) rememberForeignMedia(getEntryMediaIds(post), project.dbName);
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
  const rest = { ...entry } as Record<string, unknown>;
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


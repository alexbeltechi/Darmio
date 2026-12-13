/**
 * MongoDB Connection
 * 
 * Singleton connection pattern for Next.js
 * Handles connection pooling and reuse in serverless environment
 */

import type { ProjectPlan } from "@/lib/cms/planner";
import { MongoClient, Db, type Document } from "mongodb";
import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { PROJECT_HEADER, visibilityOf, type Visibility } from "@/lib/cms/projects";
import { ensureIndexes } from "@/lib/db/indexes";
import { verifyActor } from "@/lib/api/request-proof";

const options = {
  serverSelectionTimeoutMS: 5000, // Timeout after 5s instead of hanging
  socketTimeoutMS: 45000, // Close sockets after 45s of inactivity
  maxPoolSize: 10, // Limit connection pool size
  minPoolSize: 1, // Keep at least 1 connection alive
  maxIdleTimeMS: 10000, // Close idle connections after 10s
  retryWrites: true, // Retry failed writes
  retryReads: true, // Retry failed reads
};

let client: MongoClient | null = null;
let clientPromise: Promise<MongoClient> | null = null;

// Global variable to preserve connection across HMR in development
const globalWithMongo = global as typeof globalThis & {
  _mongoClientPromise?: Promise<MongoClient> | null;
};

function getMongoURI(): string {
  if (!process.env.MONGODB_URI) {
    // Worded so isDatabaseError and handleDatabaseError recognise it (lib/api/error-handler.ts).
    throw new Error("MONGODB_URI is required: this install has no database yet");
  }
  return process.env.MONGODB_URI;
}

export async function getMongoClient(): Promise<MongoClient> {
  const uri = getMongoURI();

  // In development, use global variable to preserve connection across HMR
  if (process.env.NODE_ENV === "development") {
    if (!globalWithMongo._mongoClientPromise) {
      client = new MongoClient(uri, options);
      globalWithMongo._mongoClientPromise = client.connect();
    }
    return globalWithMongo._mongoClientPromise;
  }

  // In production, create a new client for each request
  if (!clientPromise) {
    client = new MongoClient(uri, options);
    clientPromise = client.connect();
  }
  return clientPromise;
}

/**
 * The hub's database name: MONGODB_DB when set (a hosting integration's
 * connection string often names none, and is managed by the integration),
 * else the one in the connection string.
 */
export function hubDbName(): string | undefined {
  return process.env.MONGODB_DB?.trim() || undefined;
}

/**
 * The hub: the database named by MONGODB_DB or the connection string. It
 * holds the account (users) and the list of projects; with one project, that
 * project's content too. See lib/db/projects.ts.
 */
export async function getHubDb(): Promise<Db> {
  const client = await getMongoClient();
  return client.db(hubDbName());
}

/** A project as the hub stores it; `dbName` is where its content lives. */
export type ProjectRow = { id: string; slug: string; name: string; dbName: string; brain?: string; plan?: ProjectPlan; visibility?: Visibility; createdAt: string };

// Short, because each server instance (and, in dev, each route) keeps its own copy:
// a project added through one is seen by the others within seconds.
const PROJECTS_TTL_MS = 5_000;
// Kept on `globalThis`, as the connection is, so every route's copy of this module in one
// server shares it, and a change made through one is forgotten by all of them at once.
const globalWithProjects = global as typeof globalThis & { _darmioProjects?: { at: number; rows: ProjectRow[] } | null };

/** Forget the cached project list, after one is added or changed. */
export function forgetProjects() {
  globalWithProjects._darmioProjects = null;
}

/**
 * Every project, oldest first (the first is the default). Empty for an
 * install from before projects. `fresh` skips the cache, for anything that
 * lists, switches or changes projects.
 */
export async function hubProjects({ fresh = false }: { fresh?: boolean } = {}): Promise<ProjectRow[]> {
  const cached = globalWithProjects._darmioProjects;
  if (!fresh && cached && Date.now() - cached.at < PROJECTS_TTL_MS) return cached.rows;
  const db = await getHubDb();
  const docs = await db.collection(Collections.PROJECTS).find({}).sort({ createdAt: 1 }).toArray();
  const rows = docs.map((doc) => withoutId<ProjectRow>(doc));
  globalWithProjects._darmioProjects = { at: Date.now(), rows };
  return rows;
}

/**
 * Who is asking, if this is a request at all (scripts and builds aren't): the
 * admin or an agent (the middleware says so), with the project they picked,
 * or a visitor of the site, who never picks one.
 */
async function requester(): Promise<{ admin: boolean; slug: string | null } | null> {
  try {
    // Only a request the middleware signed is the admin's or an agent's; a header a visitor sends proves nothing.
    const who = await verifyActor(await headers());
    return { admin: who !== null, slug: who?.project ?? null };
  } catch (error) {
    unstable_rethrow(error);
    return null;
  }
}

/**
 * The project this request is for. The admin or an agent gets the one they
 * picked, else the first. The site gets the first public project, and no
 * project (null) when every one is private. Only an install with several
 * projects, or a private one, reads the request, so a single public site
 * keeps its static pages. Null before projects.
 */
export async function getCurrentProject(): Promise<ProjectRow | null> {
  const projects = await hubProjects();
  if (projects.length === 0) return null;
  if (projects.length === 1 && visibilityOf(projects[0]) === "public") return projects[0];
  const who = await requester();
  // Not a request (a script): the first project, as ever.
  if (!who) return projects[0];
  if (who.admin) return projects.find((p) => p.slug === who.slug) ?? projects[0];
  return projects.find((p) => visibilityOf(p) === "public") ?? null;
}

/**
 * What a visitor of the site may read: the project the site shows (the first
 * public one, none when every project is private), and the others, from which
 * only the posts their owner set to Public may come, one by one, with no sign
 * of which project they are in. Null for anyone but a visitor (the admin, an
 * agent, a script), who reads their own project as ever. Like
 * `getCurrentProject`, a single public project never reads the request.
 */
export type SiteView = { shown: ProjectRow | null; others: ProjectRow[] };

export async function getSiteView(): Promise<SiteView | null> {
  const projects = await hubProjects();
  if (projects.length === 0) return null;
  if (projects.length === 1 && visibilityOf(projects[0]) === "public") return { shown: projects[0], others: [] };
  const who = await requester();
  if (!who || who.admin) return null;
  const shown = projects.find((p) => visibilityOf(p) === "public") ?? null;
  return { shown, others: projects.filter((p) => p !== shown) };
}

/**
 * Where a visitor reads when every project is private: a database no project
 * can have (project databases are named with a hyphen and their slug, never
 * with underscores), so it is always empty.
 */
const NO_PUBLIC_SITE_DB = "darmio_no_public_site";

/** True when the site has nothing to show: projects exist, and every one is private. */
async function siteIsHidden(): Promise<boolean> {
  const projects = await hubProjects();
  return projects.length > 0 && projects.every((p) => visibilityOf(p) === "private");
}

/**
 * The current project's database: everything but the account and the
 * project list lives here (posts, media, categories, settings, keys…).
 */
export async function getDb(): Promise<Db> {
  const client = await getMongoClient();
  const project = await getCurrentProject();
  if (project) {
    const db = client.db(project.dbName);
    await indexOnce(db);
    return db;
  }
  // Every project is private and a visitor asked: an empty database, never one of theirs.
  if (await siteIsHidden()) return client.db(NO_PUBLIC_SITE_DB);
  const db = client.db(hubDbName());
  await indexOnce(db);
  return db;
}

// Databases whose indexes this server instance has already ensured (lib/db/indexes.ts).
const indexed = new Map<string, Promise<void>>();

/** Ensure a database's indexes once per server instance; a failure is logged, not fatal, and tried again next time. */
function indexOnce(db: Db): Promise<void> {
  let pending = indexed.get(db.databaseName);
  if (!pending) {
    pending = ensureIndexes(db).catch((error) => {
      indexed.delete(db.databaseName);
      console.error("Couldn't create the database indexes", error);
    });
    indexed.set(db.databaseName, pending);
  }
  return pending;
}

/**
 * Collection names
 */
export const Collections = {
  ENTRIES: "entries",
  MEDIA: "media",
  CATEGORIES: "categories",
  USERS: "users",
  SETTINGS: "settings",
  INTEGRATIONS: "integrations",
  ACTIVITY: "activity",
  DOCS: "docs",
  WIREFRAMES: "wireframes",
  /** In the hub only. */
  PROJECTS: "projects",
  /** In the hub only: how Home lays the projects out. */
  PLANNER: "planner",
  /** In the hub only: the brain the planner reads (repo and encrypted token), the whole install's. */
  BRAIN: "brain",
} as const;

/**
 * A stored document as the app's type, without Mongo's `_id` (the app uses its
 * own `id`, and `_id` doesn't serialise to client components). Every read in
 * lib/db goes through this.
 */
export function withoutId<T>(doc: Document): T;
export function withoutId<T>(doc: Document | null): T | null;
export function withoutId<T>(doc: Document | null): T | null {
  if (!doc) return null;
  const { _id, ...rest } = doc;
  return rest as T;
}

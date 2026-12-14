/**
 * Milestones whose number comes from a source (lib/cms/planner.ts): read when
 * the planner opens, kept for a while with the time it was read, so opening
 * Home again doesn't ask Kit each time. Read only against every source. When
 * a source can't be read (not connected, refused, down), the reading is
 * dropped and the hand number shows. Server only; what it reads with and
 * where it keeps readings come in, so it runs without a database in tests.
 */

import { planReading, sourceKey, type PlanReading, type ProjectPlan } from "@/lib/cms/planner";

export type KitConnection = { apiKey: string; connection: string };

/**
 * A project's own Kit connection, found by its slug, whichever project is
 * open in the admin: what counts its milestone and lists the tags to count.
 * Null for a project that isn't there or has no Kit.
 */
export async function projectKitKey(
  projects: { slug: string; dbName: string }[],
  slug: string,
  keyIn: (dbName: string) => Promise<KitConnection | null>
): Promise<KitConnection | null> {
  const dbName = projects.find((p) => p.slug === slug)?.dbName;
  return dbName ? keyIn(dbName) : null;
}

/** How long a reading stands before the next open reads again. */
export const READING_TTL_MS = 15 * 60 * 1000;

export type SourceReader = {
  /** The Kit key of the project being counted, with what names that connection; null when it has no Kit connected. */
  kitKey: (slug: string) => Promise<KitConnection | null>;
  kitCount: (apiKey: string, tagId?: number) => Promise<number>;
  /** Keeps a project's reading (null: drops it). */
  save: (slug: string, reading: PlanReading | null) => Promise<void>;
  /** Told when a project's source refused, to mark it (its Kit key rejected). */
  failed?: (slug: string, error: unknown) => Promise<void>;
  now?: () => Date;
};

/**
 * The projects with every sourced milestone's reading brought up to date.
 * Each project is counted with its own connection, checked on every open: a
 * project whose Kit is gone shows its hand number at once. A fresh reading
 * from the same connection is kept; an old, missing or other connection's one
 * is read again (once per connection and source, however many projects share
 * it); a failed one is dropped.
 */
export async function withReadings<T extends { slug: string; plan?: ProjectPlan }>(projects: T[], reader: SourceReader): Promise<T[]> {
  const now = (reader.now ?? (() => new Date()))();
  const reads = new Map<string, Promise<number | null>>();
  return Promise.all(
    projects.map(async (project) => {
      const plan = project.plan;
      if (!plan?.source) return project;
      const source = plan.source;
      const key = sourceKey(source);
      const connected = await reader.kitKey(project.slug).catch((error) => {
        console.error(`Couldn't read the ${source.from} connection of "${project.slug}":`, error);
        return null;
      });
      const standing = planReading(plan);
      if (
        connected &&
        standing &&
        standing.connection === connected.connection &&
        now.getTime() - Date.parse(standing.readAt) < READING_TTL_MS
      ) {
        return project;
      }
      let value: number | null = null;
      if (connected) {
        const readKey = `${connected.connection}|${key}`;
        if (!reads.has(readKey)) {
          reads.set(
            readKey,
            reader.kitCount(connected.apiKey, source.tag?.id).catch(async (error) => {
              await reader.failed?.(project.slug, error).catch(() => {});
              console.error(`Couldn't read the milestone number from ${source.from}:`, error);
              return null;
            })
          );
        }
        value = (await reads.get(readKey)) ?? null;
      }
      const reading = connected && value !== null ? { value, readAt: now.toISOString(), key, connection: connected.connection } : null;
      // Keeping it is a nicety: Home still shows this open's number if the write fails.
      if (reading || plan.reading) await reader.save(project.slug, reading).catch(() => {});
      const { reading: _old, ...rest } = plan;
      return { ...project, plan: reading ? { ...rest, reading } : rest };
    })
  );
}

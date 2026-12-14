/**
 * Milestones whose number comes from a source (lib/cms/planner.ts): read when
 * the planner opens, kept for a while with the time it was read, so opening
 * Home again doesn't ask Kit each time. Read only against every source. When
 * a source can't be read (not connected, refused, down), the reading is
 * dropped and the hand number shows. Server only; what it reads with and
 * where it keeps readings come in, so it runs without a database in tests.
 */

import { planReading, sourceKey, type PlanReading, type PlanSource, type ProjectPlan } from "@/lib/cms/planner";

/** How long a reading stands before the next open reads again. */
export const READING_TTL_MS = 15 * 60 * 1000;

export type SourceReader = {
  /** Kit's key, or null when Kit isn't connected. */
  kitKey: () => Promise<string | null>;
  kitCount: (apiKey: string, tagId?: number) => Promise<number>;
  /** Keeps a project's reading (null: drops it). */
  save: (slug: string, reading: PlanReading | null) => Promise<void>;
  /** Told when a source refused, to mark it (Kit's key rejected). */
  failed?: (error: unknown) => Promise<void>;
  now?: () => Date;
};

async function readSource(source: PlanSource, reader: SourceReader): Promise<number | null> {
  if (source.from === "kit") {
    const key = await reader.kitKey();
    if (!key) return null;
    return reader.kitCount(key, source.tag?.id);
  }
  return null;
}

/**
 * The projects with every sourced milestone's reading brought up to date:
 * a fresh one kept, an old or missing one read again (one read per source,
 * however many projects share it), a failed one dropped.
 */
export async function withReadings<T extends { slug: string; plan?: ProjectPlan }>(projects: T[], reader: SourceReader): Promise<T[]> {
  const now = (reader.now ?? (() => new Date()))();
  const reads = new Map<string, Promise<number | null>>();
  return Promise.all(
    projects.map(async (project) => {
      const plan = project.plan;
      if (!plan?.source) return project;
      const standing = planReading(plan);
      if (standing && now.getTime() - Date.parse(standing.readAt) < READING_TTL_MS) return project;
      const key = sourceKey(plan.source);
      if (!reads.has(key)) {
        const source = plan.source;
        reads.set(
          key,
          readSource(source, reader).catch(async (error) => {
            await reader.failed?.(error).catch(() => {});
            console.error(`Couldn't read the milestone number from ${source.from}:`, error);
            return null;
          })
        );
      }
      const value = (await reads.get(key)) ?? null;
      const reading = value === null ? null : { value, readAt: now.toISOString(), key };
      // Keeping it is a nicety: Home still shows this open's number if the write fails.
      if (reading || plan.reading) await reader.save(project.slug, reading).catch(() => {});
      const { reading: _old, ...rest } = plan;
      return { ...project, plan: reading ? { ...rest, reading } : rest };
    })
  );
}

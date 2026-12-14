import { NextRequest, NextResponse } from "next/server";
import { handleDatabaseError, isDatabaseError } from "@/lib/api/error-handler";
import { getCurrentProject, hubProjects, type ProjectRow } from "@/lib/db/mongodb";
import { getKitKeyIn, markKitRejected } from "@/lib/db/integrations";
import { createProject, ensureFirstProject, lastChangeOf, savePlanReading, toSummary } from "@/lib/db/projects";
import { KitAuthError, kitSubscriberCount } from "@/lib/newsletter/kit";
import { withReadings, type SourceReader } from "@/lib/planner/sources";

/** What milestone numbers are read with: each project's own Kit key, read only. */
function readerFor(projects: ProjectRow[]): SourceReader {
  const dbOf = (slug: string) => projects.find((p) => p.slug === slug)?.dbName;
  return {
    kitKey: async (slug) => {
      const dbName = dbOf(slug);
      return dbName ? getKitKeyIn(dbName) : null;
    },
    kitCount: kitSubscriberCount,
    save: savePlanReading,
    failed: async (slug, error) => {
      const dbName = dbOf(slug);
      if (dbName && error instanceof KitAuthError) await markKitRejected(error.message, dbName);
    },
  };
}

/** Every project, when each last changed, and the one this request is in. Milestones with a source get their number read here (cached). */
export async function GET() {
  try {
    const [projects, current] = await Promise.all([hubProjects({ fresh: true }), getCurrentProject()]);
    const summaries = await Promise.all(
      (await withReadings(projects, readerFor(projects))).map(async (row) => ({ ...toSummary(row), lastChange: await lastChangeOf(row) }))
    );
    return NextResponse.json({ data: { projects: summaries, current: current?.slug ?? null } });
  } catch (error) {
    if (isDatabaseError(error)) return handleDatabaseError(error);
    return NextResponse.json({ error: "Couldn't list the projects" }, { status: 500 });
  }
}

/** Add a project: `{ name, brain? }`. An install from before projects first registers its own content as one. */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    await ensureFirstProject();
    const project = await createProject({ name: body.name, brain: body.brain });
    return NextResponse.json({ data: toSummary(project) }, { status: 201 });
  } catch (error) {
    if (isDatabaseError(error)) return handleDatabaseError(error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Couldn't add the project" }, { status: 400 });
  }
}

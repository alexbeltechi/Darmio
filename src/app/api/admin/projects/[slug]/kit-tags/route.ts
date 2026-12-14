import { NextRequest, NextResponse } from "next/server";
import { handleDatabaseError, isDatabaseError } from "@/lib/api/error-handler";
import { getKitKeyIn, markKitRejected } from "@/lib/db/integrations";
import { hubProjects } from "@/lib/db/mongodb";
import { KitAuthError, kitTags } from "@/lib/newsletter/kit";
import { projectKitKey } from "@/lib/planner/sources";

/**
 * GET /api/admin/projects/:slug/kit-tags - The tags in this project's own Kit
 * (whichever project is open), for its milestone to count one. Read only.
 */
export async function GET(_request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  try {
    const projects = await hubProjects({ fresh: true });
    const kit = await projectKitKey(projects, slug, getKitKeyIn);
    if (!kit) return NextResponse.json({ error: "This project has no Kit connected" }, { status: 400 });
    return NextResponse.json({ data: { tags: await kitTags(kit.apiKey) } });
  } catch (error) {
    if (error instanceof KitAuthError) {
      const dbName = (await hubProjects()).find((p) => p.slug === slug)?.dbName;
      if (dbName) await markKitRejected(error.message, dbName);
      return NextResponse.json({ error: "Kit rejected the API key; paste it again" }, { status: 400 });
    }
    if (isDatabaseError(error)) return handleDatabaseError(error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed to read from Kit" }, { status: 502 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { handleDatabaseError, isDatabaseError } from "@/lib/api/error-handler";
import { getBrainConfig, markBrainRejected } from "@/lib/db/integrations";
import { BrainAuthError, readBrainMilestones } from "@/lib/brain/github";

// GET /api/admin/brain/milestones - The brain's top milestones by Rank: { data: { repo, milestones } }, or { data: null } when no brain is set up. ?fresh=1 skips the short cache.
export async function GET(request: NextRequest) {
  try {
    const config = await getBrainConfig();
    if (!config) return NextResponse.json({ data: null });
    const fresh = request.nextUrl.searchParams.get("fresh") === "1";
    try {
      return NextResponse.json({ data: { repo: config.repo, milestones: await readBrainMilestones(config, { fresh }) } });
    } catch (error) {
      if (error instanceof BrainAuthError && error.revoked) await markBrainRejected(error.message);
      return NextResponse.json({ error: error instanceof Error ? error.message : "Couldn't read the brain" }, { status: 502 });
    }
  } catch (error) {
    if (isDatabaseError(error)) return handleDatabaseError(error);
    return NextResponse.json({ error: "Couldn't read the brain" }, { status: 500 });
  }
}

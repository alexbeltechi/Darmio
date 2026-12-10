import { NextRequest, NextResponse } from "next/server";
import { handleDatabaseError, isDatabaseError } from "@/lib/api/error-handler";
import { getBrainConfig, getBrainStatus, markBrainRejected } from "@/lib/db/integrations";
import { BrainAuthError, readBrainMilestones } from "@/lib/brain/github";

/**
 * GET /api/admin/brain/milestones - The brain's top milestones by Rank:
 * { data: { state: "connected", repo, canWrite, milestones } } (canWrite null until
 * the first change finds out); { data: null }
 * when no brain is set up; { data: { state: "rejected", repo, error } } when
 * GitHub refused the token (paste one again in Settings). ?fresh=1 skips the
 * short cache.
 */
export async function GET(request: NextRequest) {
  try {
    const config = await getBrainConfig();
    if (!config) {
      const status = await getBrainStatus();
      return NextResponse.json({ data: status.state === "rejected" ? { state: "rejected", repo: status.repo, error: status.error } : null });
    }
    const fresh = request.nextUrl.searchParams.get("fresh") === "1";
    try {
      const milestones = await readBrainMilestones(config, { fresh });
      return NextResponse.json({ data: { state: "connected", repo: config.repo, canWrite: config.canWrite ?? null, milestones } });
    } catch (error) {
      if (error instanceof BrainAuthError && error.revoked) {
        await markBrainRejected(error.message);
        return NextResponse.json({ data: { state: "rejected", repo: config.repo, error: error.message } });
      }
      return NextResponse.json({ error: error instanceof Error ? error.message : "Couldn't read the brain" }, { status: 502 });
    }
  } catch (error) {
    if (isDatabaseError(error)) return handleDatabaseError(error);
    return NextResponse.json({ error: "Couldn't read the brain" }, { status: 500 });
  }
}

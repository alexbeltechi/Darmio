import { NextRequest, NextResponse } from "next/server";
import { handleDatabaseError, isDatabaseError } from "@/lib/api/error-handler";
import { deleteBrain, getBrainStatus, saveBrain } from "@/lib/db/integrations";
import { BrainAuthError, checkBrainRepo, clearBrainCache } from "@/lib/brain/github";
import { BRAIN_REPO_PATTERN } from "@/lib/brain/milestones";

// GET /api/admin/integrations/brain - Which repo the planner reads (never the token).
export async function GET() {
  try {
    return NextResponse.json({ data: await getBrainStatus() });
  } catch (error) {
    if (isDatabaseError(error)) return handleDatabaseError(error);
    return NextResponse.json({ error: "Couldn't read the brain's settings" }, { status: 500 });
  }
}

// PUT /api/admin/integrations/brain - { repo: "owner/name", token }. Open the repo with the token, then store it encrypted.
export async function PUT(request: NextRequest) {
  let body: { repo?: unknown; token?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    // Handled below.
  }
  const repo = typeof body.repo === "string" ? body.repo.trim().replace(/^https:\/\/github\.com\//, "").replace(/\/$/, "") : "";
  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!BRAIN_REPO_PATTERN.test(repo)) return NextResponse.json({ error: "repo is owner/name, as on GitHub" }, { status: 400 });
  if (!token) return NextResponse.json({ error: "token is required" }, { status: 400 });

  try {
    const checked = await checkBrainRepo({ repo, token });
    clearBrainCache();
    return NextResponse.json({ data: { ...(await saveBrain(checked.repo, token)), canWrite: checked.canWrite } });
  } catch (error) {
    if (error instanceof BrainAuthError) return NextResponse.json({ error: error.message }, { status: 400 });
    if (isDatabaseError(error)) return handleDatabaseError(error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Couldn't connect the brain" }, { status: 502 });
  }
}

// DELETE /api/admin/integrations/brain - Forget the repo and token. The planner goes back to projects only; the token stays valid on GitHub until revoked there.
export async function DELETE() {
  try {
    await deleteBrain();
    clearBrainCache();
    return NextResponse.json({ success: true });
  } catch (error) {
    if (isDatabaseError(error)) return handleDatabaseError(error);
    return NextResponse.json({ error: "Couldn't disconnect the brain" }, { status: 500 });
  }
}

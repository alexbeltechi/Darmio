import { NextRequest, NextResponse } from "next/server";
import { handleDatabaseError, isDatabaseError } from "@/lib/api/error-handler";
import { getActor } from "@/lib/agent/actor";
import { logActivity } from "@/lib/db/activity";
import { getBrainConfig, markBrainRejected, setBrainCanWrite } from "@/lib/db/integrations";
import { BrainAuthError, BrainWriteRefused, moveBrainMilestone, readBrainMilestones, writeBrainLine } from "@/lib/brain/github";
import { BRAIN_MOVES, parseNow, type BrainMove } from "@/lib/brain/milestones";

/**
 * PATCH /api/admin/brain/milestones/{number} - { now: "4 paid" } writes the
 * milestone's Now line back to GitHub, or { move: "up" | "down" } swaps its
 * Rank with its neighbour's. Only that line changes in each description.
 * Answers with the fresh list, as GET does.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ number: string }> }) {
  const number = Number((await params).number);
  if (!Number.isInteger(number) || number < 1) return NextResponse.json({ error: "A milestone's number is a whole number" }, { status: 400 });

  let body: { now?: unknown; move?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  let now: string | null = null;
  let move: BrainMove | null = null;
  try {
    if (body.now !== undefined) now = parseNow(body.now);
    else if (typeof body.move === "string" && (BRAIN_MOVES as readonly string[]).includes(body.move)) move = body.move as BrainMove;
    else throw new Error(`Send { now } or { move: ${BRAIN_MOVES.join(" | ")} }`);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid request" }, { status: 400 });
  }

  try {
    const config = await getBrainConfig();
    if (!config) return NextResponse.json({ error: "No working brain: connect it in Settings › Integrations › Brain" }, { status: 409 });
    // Tried even after a refusal: an agent's change that goes through sets the brain writable again.
    try {
      if (now !== null) await writeBrainLine(config, number, "now", now);
      else if (move) await moveBrainMilestone(config, number, move);
      await setBrainCanWrite(true);
      const milestones = await readBrainMilestones(config, { fresh: true });
      const title = milestones.find((m) => m.number === number)?.title;
      await logActivity({
        actor: getActor(request),
        action: now !== null ? "brain.now" : "brain.rank",
        target: String(number),
        label: title,
        detail: now !== null ? `Now: ${now}` : `moved ${move}`,
      });
      return NextResponse.json({ data: { state: "connected", repo: config.repo, canWrite: true, milestones } });
    } catch (error) {
      if (error instanceof BrainWriteRefused) {
        await setBrainCanWrite(false);
        return NextResponse.json({ error: `${error.message}. Replace it in Settings › Integrations › Brain.` }, { status: 403 });
      }
      if (error instanceof BrainAuthError && error.revoked) await markBrainRejected(error.message);
      return NextResponse.json({ error: error instanceof Error ? error.message : "Couldn't write to the brain" }, { status: 502 });
    }
  } catch (error) {
    if (isDatabaseError(error)) return handleDatabaseError(error);
    return NextResponse.json({ error: "Couldn't write to the brain" }, { status: 500 });
  }
}

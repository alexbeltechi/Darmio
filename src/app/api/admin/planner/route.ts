import { NextRequest, NextResponse } from "next/server";
import { handleDatabaseError, isDatabaseError } from "@/lib/api/error-handler";
import { getPlanner, savePlanner } from "@/lib/db/planner";

/** How Home lays the projects out: `{ groups, order, placement, view }`. */
export async function GET() {
  try {
    return NextResponse.json({ data: await getPlanner() });
  } catch (error) {
    if (isDatabaseError(error)) return handleDatabaseError(error);
    return NextResponse.json({ error: "Couldn't read the layout" }, { status: 500 });
  }
}

/** Replace the layout with the one sent. */
export async function PUT(request: NextRequest) {
  try {
    return NextResponse.json({ data: await savePlanner(await request.json()) });
  } catch (error) {
    if (isDatabaseError(error)) return handleDatabaseError(error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Couldn't save the layout" }, { status: 400 });
  }
}

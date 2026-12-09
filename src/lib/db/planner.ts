/**
 * How Home lays the projects out (see lib/cms/planner.ts): one row in the
 * hub, beside the project list.
 */
import { Collections, getHubDb } from "@/lib/db/mongodb";
import { EMPTY_PLANNER, parsePlanner, type PlannerLayout } from "@/lib/cms/planner";
import { SCHEMA_VERSION } from "@/lib/cms/schema-version";

const KEY = "home";

export async function getPlanner(): Promise<PlannerLayout> {
  const doc = await (await getHubDb()).collection(Collections.PLANNER).findOne({ key: KEY });
  return doc ? parsePlanner(doc) : EMPTY_PLANNER;
}

export async function savePlanner(input: unknown): Promise<PlannerLayout> {
  const layout = parsePlanner(input);
  await (await getHubDb())
    .collection(Collections.PLANNER)
    .updateOne(
      { key: KEY },
      { $set: { ...layout, updatedAt: new Date().toISOString() }, $setOnInsert: { schemaVersion: SCHEMA_VERSION } },
      { upsert: true }
    );
  return layout;
}

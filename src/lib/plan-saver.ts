import { createSaveQueue } from "./save-queue";
import type { ProjectPlan } from "./cms/planner";

/**
 * Plan changes that build on each other. Each change is only the part that
 * changed; it lands on the newest plan for that project, the one still being
 * saved if there is one, not the plan the screen last drew. So a status and a
 * priority changed a moment apart both stay. Saves go one at a time per
 * project, newest wins (see `createSaveQueue`), and each sends the whole plan.
 * A part set to `undefined` is cleared.
 */
export function createPlanSaver(send: (slug: string, plan: ProjectPlan) => Promise<void>) {
  const projects = new Map<string, { plan?: ProjectPlan; queue: ReturnType<typeof createSaveQueue<ProjectPlan>> }>();

  return {
    /** Change part of a project's plan; `saved` is the plan as last loaded. Resolves once its saves are done. */
    change(slug: string, saved: ProjectPlan | undefined, patch: ProjectPlan): Promise<void> {
      let entry = projects.get(slug);
      if (!entry) {
        entry = { queue: createSaveQueue<ProjectPlan>((plan) => send(slug, plan)) };
        projects.set(slug, entry);
      }
      const mine = entry;
      mine.plan = { ...(mine.plan ?? saved), ...patch };
      return mine.queue.push(mine.plan).finally(() => {
        // Once nothing is out or waiting, the loaded plan is the newest again.
        if (!mine.queue.busy) mine.plan = undefined;
      });
    },
  };
}

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createPlanSaver } from "./plan-saver";
import type { ProjectPlan } from "./cms/planner";

function controlledSend() {
  const sent: ProjectPlan[] = [];
  const open: Array<() => void> = [];
  const send = (_slug: string, plan: ProjectPlan) =>
    new Promise<void>((resolve) => {
      sent.push(plan);
      open.push(resolve);
    });
  return { sent, open, send };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("createPlanSaver", () => {
  it("keeps the status when the priority changes while it saves", async () => {
    const { sent, open, send } = controlledSend();
    const saver = createPlanSaver(send);
    const saved: ProjectPlan = { status: "planned", priority: "none", milestone: "10 seats" };
    const first = saver.change("a", saved, { status: "done" });
    // The screen hasn't reloaded: it still draws the old plan.
    const second = saver.change("a", saved, { priority: "high" });
    open[0]();
    await tick();
    assert.deepEqual(sent[1], { status: "done", priority: "high", milestone: "10 seats" });
    open[1]();
    await Promise.all([first, second]);
  });

  it("builds on the loaded plan again once saves are done", async () => {
    const { sent, open, send } = controlledSend();
    const saver = createPlanSaver(send);
    const done = saver.change("a", { status: "planned" }, { status: "done" });
    open[0]();
    await done;
    const next = saver.change("a", { status: "paused" }, { priority: "low" });
    assert.deepEqual(sent[1], { status: "paused", priority: "low" });
    open[1]();
    await next;
  });

  it("clears a part set to undefined and keeps projects apart", async () => {
    const { sent, send } = controlledSend();
    const saver = createPlanSaver(send);
    void saver.change("a", { milestone: "x", target: 3 }, { milestone: undefined });
    void saver.change("b", { status: "paused" }, { priority: "urgent" });
    assert.equal(sent[0].milestone, undefined);
    assert.equal(sent[0].target, 3);
    assert.deepEqual(sent[1], { status: "paused", priority: "urgent" });
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { arrangeProjects, EMPTY_PLANNER, moveGroup, moveProject, parsePlan, parsePlanner, planProgress } from "./planner";

const projects = [{ slug: "a" }, { slug: "b" }, { slug: "c" }];
const layout = parsePlanner({
  groups: [{ id: "g1", name: "Work" }, { id: "g2", name: "Life" }],
  order: ["c", "a"],
  placement: { a: "g1", c: "gone" },
});

describe("parsePlan", () => {
  it("keeps what's given and drops what's empty", () => {
    assert.deepEqual(parsePlan({ status: "in-progress", milestone: " 10 seats ", current: 2, target: 10, date: "" }), {
      status: "in-progress",
      milestone: "10 seats",
      current: 2,
      target: 10,
    });
  });
  it("refuses a status it doesn't know, naming the ones it does", () => {
    assert.throws(() => parsePlan({ status: "soon" }), /planned, in-progress, paused, done/);
  });
  it("refuses a date that isn't a day", () => {
    assert.throws(() => parsePlan({ date: "next week" }), /YYYY-MM-DD/);
  });
});

describe("planProgress", () => {
  it("is nothing without a target, and never past it", () => {
    assert.equal(planProgress({ current: 3 }), null);
    assert.deepEqual(planProgress({ current: 12, target: 10 }), { value: 10, max: 10 });
  });
});

describe("arrangeProjects", () => {
  it("puts ungrouped projects first, then each group, in the layout's order", () => {
    const sections = arrangeProjects(layout, projects);
    assert.deepEqual(
      sections.map((s) => [s.group?.id ?? null, s.items.map((p) => p.slug)]),
      [[null, ["c", "b"]], ["g1", ["a"]], ["g2", []]]
    );
  });
  it("shows every project when the layout is empty", () => {
    assert.deepEqual(arrangeProjects(EMPTY_PLANNER, projects)[0].items, projects);
  });
});

describe("moveProject", () => {
  it("drops a project into a group before another", () => {
    const next = moveProject(layout, ["a", "b", "c"], "b", "g1", "a");
    assert.deepEqual(arrangeProjects(next, projects)[1].items.map((p) => p.slug), ["b", "a"]);
  });
  it("takes a project out of its group", () => {
    const next = moveProject(layout, ["a", "b", "c"], "a", null, null);
    assert.deepEqual(arrangeProjects(next, projects)[0].items.map((p) => p.slug), ["c", "b", "a"]);
  });
});

describe("moveGroup", () => {
  it("drops a group before another", () => {
    assert.deepEqual(moveGroup(layout, "g2", "g1").groups.map((g) => g.id), ["g2", "g1"]);
  });
});

describe("a folded group", () => {
  it("stays folded in the saved layout, so it is still folded after a reload", () => {
    const saved = parsePlanner({ groups: [{ id: "g1", name: "Work", collapsed: true }, { id: "g2", name: "Life", collapsed: false }] });
    assert.equal(saved.groups[0].collapsed, true);
    assert.equal(saved.groups[1].collapsed, undefined);
    assert.deepEqual(parsePlanner(JSON.parse(JSON.stringify(saved))), saved);
  });
});

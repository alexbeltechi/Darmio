import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { dropsWithProject } from "./hub-only";

describe("dropsWithProject", () => {
  it("keeps the install's own records when the project in the hub is deleted, the brain included", () => {
    for (const name of ["users", "projects", "planner", "brain"]) assert.equal(dropsWithProject(name, true), false, name);
    assert.equal(dropsWithProject("integrations", true), true);
    assert.equal(dropsWithProject("entries", true), true);
  });

  it("drops everything of a project in its own database, never system collections", () => {
    assert.equal(dropsWithProject("brain", false), true);
    assert.equal(dropsWithProject("system.views", false), false);
  });
});

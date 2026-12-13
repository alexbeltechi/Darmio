import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseVisibility, visibilityOf } from "./projects";

describe("visibility", () => {
  it("takes public and private, and names the ones it knows when given another", () => {
    assert.equal(parseVisibility("private"), "private");
    assert.equal(parseVisibility("public"), "public");
    assert.throws(() => parseVisibility("secret"), /public, private/);
  });
  it("counts a project from before visibility as public, so its live site stays up", () => {
    assert.equal(visibilityOf({}), "public");
    assert.equal(visibilityOf({ visibility: "private" }), "private");
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { effectivePostVisibility, parsePostVisibility, parseVisibility, postVisibilityInWords, visibilityOf } from "./projects";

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

describe("a post's visibility", () => {
  it("follows its project unless it says otherwise", () => {
    assert.equal(effectivePostVisibility({}, "public"), "public");
    assert.equal(effectivePostVisibility({ siteVisibility: "project" }, "private"), "private");
    assert.equal(effectivePostVisibility({ siteVisibility: "public" }, "private"), "public");
    assert.equal(effectivePostVisibility({ siteVisibility: "private" }, "public"), "private");
  });
  it("says the result in words", () => {
    assert.equal(postVisibilityInWords({}, "public"), "Public");
    assert.equal(postVisibilityInWords({}, "private"), "Private");
    assert.equal(postVisibilityInWords({ siteVisibility: "public" }, "private"), "Public, project is private");
    assert.equal(postVisibilityInWords({ siteVisibility: "private" }, "public"), "Private, project is public");
  });
  it("accepts only its three values", () => {
    assert.equal(parsePostVisibility("project"), "project");
    assert.throws(() => parsePostVisibility("hidden"), /project, public, private/);
    assert.throws(() => parsePostVisibility(undefined));
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { needsSiteRevalidation } from "./site-revalidation";

describe("site revalidation", () => {
  it("refreshes for a visibility change even when the rest is staged", () => {
    assert.equal(needsSiteRevalidation({ stage: true, siteVisibility: "private", entryStatus: "published" }), true);
    assert.equal(needsSiteRevalidation({ siteVisibility: "project", entryStatus: "draft" }), true);
  });
  it("leaves staged edits alone", () => {
    assert.equal(needsSiteRevalidation({ stage: true, entryStatus: "published" }), false);
  });
  it("refreshes for live changes and status changes", () => {
    assert.equal(needsSiteRevalidation({ entryStatus: "published" }), true);
    assert.equal(needsSiteRevalidation({ status: "draft", entryStatus: "draft" }), true);
    assert.equal(needsSiteRevalidation({ entryStatus: "draft" }), false);
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { Entry } from "@/lib/cms/types";
import { entriesFilter, entrySort, mergeStaged, withoutPending } from "./entries";

describe("entrySort", () => {
  it("sorts a schema field such as date where the entry keeps it, in data", () => {
    assert.deepEqual(Object.keys(entrySort("date", "desc")), ["data.date", "_id"]);
  });
  it("keeps the entry's own fields at the top level", () => {
    assert.deepEqual(Object.keys(entrySort("createdAt", "asc")), ["createdAt", "_id"]);
    assert.deepEqual(Object.keys(entrySort(undefined, undefined)), ["createdAt", "_id"]);
  });
  it("keeps every top-level entry field at the top level", () => {
    for (const field of ["id", "visibility", "scheduledAt", "authorId", "schemaVersion"]) {
      assert.deepEqual(Object.keys(entrySort(field, "asc")), [field, "_id"]);
    }
  });
  it("ends on _id in the same direction, so rows that tie page in a fixed order", () => {
    assert.deepEqual(entrySort("date", "desc"), { "data.date": -1, _id: -1 });
    assert.deepEqual(entrySort("date", "asc"), { "data.date": 1, _id: 1 });
  });
});

describe("withoutPending", () => {
  const entry = {
    collection: "posts",
    slug: "a-carousel",
    status: "published",
    data: { kind: "carousel", review: "approved", reviewNote: { text: "Make it shorter", kind: "change", at: "2026-12-10T00:00:00Z" }, title: "T" },
    pendingData: { title: "Next" },
  } as unknown as Entry;
  it("leaves no review note or unpublished changes in a public response", () => {
    const pub = withoutPending(entry);
    assert.equal("reviewNote" in pub.data, false);
    assert.equal("pendingData" in pub, false);
    assert.equal(pub.data.review, "approved");
    assert.equal(JSON.stringify(pub).includes("Make it shorter"), false);
  });
  it("doesn't change the stored entry it was given", () => {
    withoutPending(entry);
    assert.ok("reviewNote" in entry.data);
  });
});

describe("mergeStaged", () => {
  const live = { title: "T", review: "approved", reviewNote: { text: "Make it shorter", kind: "change", at: "2026-12-10T00:00:00Z" } };
  it("clears the live review note when the staged data deletes it", () => {
    const merged = mergeStaged(live, { title: "Next", review: "approved", reviewNote: null });
    assert.equal("reviewNote" in merged, false);
    assert.equal(merged.title, "Next");
  });
  it("keeps the live review note when the staged data doesn't mention it", () => {
    assert.deepEqual(mergeStaged(live, { title: "Next" }).reviewNote, live.reviewNote);
  });
});

describe("entriesFilter", () => {
  it("filters on the collection and status only when asked", () => {
    assert.deepEqual(entriesFilter("posts"), { collection: "posts" });
    assert.deepEqual(entriesFilter("posts", { status: "draft" }), { collection: "posts", status: "draft" });
  });
  it("review keeps carousels in that state, from the unpublished changes first, else the live data", () => {
    const filter = entriesFilter("posts", { review: "ready" });
    assert.deepEqual(filter.$or, [
      { "pendingData.kind": "carousel", "pendingData.review": "ready" },
      { pendingData: { $exists: false }, "data.kind": "carousel", "data.review": "ready" },
    ]);
  });
});

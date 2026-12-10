import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { entrySort } from "./entries";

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

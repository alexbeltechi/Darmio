import { test } from "node:test";
import assert from "node:assert/strict";
import { entryWriteFilter, isStaleSave } from "./stale-save";

test("a save is fresh when the versions match", () => {
  assert.equal(isStaleSave("2026-12-11T00:00:00.000Z", "2026-12-11T00:00:00.000Z"), false);
});
test("a save is stale when the stored entry changed since it was loaded", () => {
  assert.equal(isStaleSave("2026-12-11T00:00:00.000Z", "2026-12-11T00:05:00.000Z"), true);
});
test("a save with no version isn't checked", () => {
  assert.equal(isStaleSave(undefined, "2026-12-11T00:05:00.000Z"), false);
  assert.equal(isStaleSave("", "2026-12-11T00:05:00.000Z"), false);
  assert.equal(isStaleSave(42, "x"), false);
});
test("a stored entry with no version isn't checked", () => {
  assert.equal(isStaleSave("2026-12-11T00:00:00.000Z", undefined), false);
});
test("the write filter carries the loaded version only when there is one", () => {
  assert.deepEqual(entryWriteFilter("posts", "a", "v1"), { collection: "posts", slug: "a", updatedAt: "v1" });
  assert.deepEqual(entryWriteFilter("posts", "a"), { collection: "posts", slug: "a" });
  assert.deepEqual(entryWriteFilter("posts", "a", ""), { collection: "posts", slug: "a" });
});

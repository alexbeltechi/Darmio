import { test } from "node:test";
import assert from "node:assert/strict";
import { isStaleSave } from "./stale-save";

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

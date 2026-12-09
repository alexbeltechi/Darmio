import { test } from "node:test";
import assert from "node:assert/strict";
import { emphasisWords, lineText } from "./emphasis";

test("emphasis keeps the text's own spaces", () => {
  const words = emphasisWords("It is *ready*.");
  assert.equal(lineText(words), "It is ready.");
  assert.deepEqual(words[2], [
    { text: "ready", loud: true },
    { text: ".", loud: false },
  ]);
});

test("emphasis inside a word keeps it one word", () => {
  const words = emphasisWords("un*break*able");
  assert.equal(words.length, 1);
  assert.equal(lineText(words), "unbreakable");
  assert.deepEqual(words[0].map((r) => r.loud), [false, true, false]);
});

test("monochrome drops the stars and nothing is loud", () => {
  const words = emphasisWords("Say *it* loud", false);
  assert.equal(lineText(words), "Say it loud");
  assert.ok(words.every((w) => w.every((r) => !r.loud)));
});

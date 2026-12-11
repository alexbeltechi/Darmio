import { test } from "node:test";
import assert from "node:assert/strict";
import { balancedLines, emphasisWords, greedyLines, lineText, paragraphLines, type EmphasisWord } from "./emphasis";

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

test("balanced lines come out about as long as each other, in as many lines as filling would", () => {
  // Each letter 1 wide, a space 1 wide.
  const width = (line: string[]) => line.join(" ").length;
  const words = "one two three four five six seven".split(" ");
  const greedy = greedyLines(words, width, 30);
  assert.deepEqual(greedy.map((l) => l.join(" ")), ["one two three four five six", "seven"]);
  const balanced = balancedLines(words, width, 30);
  assert.equal(balanced.length, 2);
  assert.deepEqual(balanced.map((l) => l.join(" ")), ["one two three four", "five six seven"]);
  // One line stays one line.
  assert.deepEqual(balancedLines(["short"], width, 30), [["short"]]);
});

test("a blank paragraph inside the text stays an empty line", () => {
  const width = (line: EmphasisWord[]) => lineText(line).length;
  const lines = paragraphLines("First\n\nSecond", true, width, 30);
  assert.deepEqual(lines.map(lineText), ["First", "", "Second"]);
});

test("a word wider than the line is broken between its characters, as text with no spaces needs", () => {
  const width = (line: EmphasisWord[]) => lineText(line).length;
  const lines = paragraphLines("你好世界你好世界你好", true, width, 4);
  assert.deepEqual(lines.map(lineText), ["你好世界", "你好世界", "你好"]);
  assert.ok(lines.every((l) => width(l) <= 4));
  // Words that fit are untouched, and a loud run keeps its colour across the cut.
  assert.deepEqual(paragraphLines("a bc", true, width, 4).map(lineText), ["a bc"]);
  const loud = paragraphLines("ab*cdef*", true, width, 3);
  assert.deepEqual(loud.map(lineText), ["abc", "def"]);
  assert.deepEqual(loud[1][0], [{ text: "def", loud: true }]);
});

test("a long word is cut between graphemes: an accent or a skin-tone emoji stays with its letter", () => {
  const width = (line: EmphasisWord[]) => lineText(line).length;
  const accents = paragraphLines("ééé", true, width, 3).map(lineText);
  assert.deepEqual(accents, ["é", "é", "é"]);
  const thumbs = paragraphLines("👍🏽👍🏽👍🏽", true, width, 5).map(lineText);
  assert.deepEqual(thumbs, ["👍🏽", "👍🏽", "👍🏽"]);
});

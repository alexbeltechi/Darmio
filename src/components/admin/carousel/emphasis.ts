/**
 * A slide's words split for drawing, with what's said louder (written
 * between *stars*) marked. Words are split on the text's own whitespace,
 * never at an emphasis boundary, so `It is *ready*.` stays three words and
 * `un*break*able` one word in three runs.
 */

/** A run of letters in one colour. */
export type Run = { text: string; loud: boolean };
/** A word: the runs between two spaces. */
export type EmphasisWord = Run[];

/** One paragraph's words. `two` false: stars are dropped and nothing is loud. */
export function emphasisWords(text: string, two = true): EmphasisWord[] {
  const chars: { c: string; loud: boolean }[] = [];
  text.split(/\*([^*]+)\*/).forEach((part, i) => {
    for (const c of two ? part : part.replace(/\*/g, "")) chars.push({ c, loud: two && i % 2 === 1 });
  });
  if (!two) for (const ch of chars) ch.loud = false;
  const words: EmphasisWord[] = [];
  let word: EmphasisWord = [];
  for (const { c, loud } of chars) {
    if (/\s/.test(c)) {
      if (word.length) words.push(word);
      word = [];
      continue;
    }
    const last = word[word.length - 1];
    if (last && last.loud === loud) last.text += c;
    else word.push({ text: c, loud });
  }
  if (word.length) words.push(word);
  return words;
}

/** A word's letters, without its colours. */
export const wordText = (word: EmphasisWord) => word.map((r) => r.text).join("");

/** A line of words as it reads, one space between words. */
export const lineText = (line: EmphasisWord[]) => line.map(wordText).join(" ");

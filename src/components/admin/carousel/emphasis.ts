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

/** Words filled into lines no wider than `max`, as many to a line as fit. A word wider than `max` gets a line of its own. */
export function greedyLines<T>(words: T[], width: (line: T[]) => number, max: number): T[][] {
  const out: T[][] = [];
  let line: T[] = [];
  for (const word of words) {
    const next = [...line, word];
    if (line.length && width(next) > max) {
      out.push(line);
      line = [word];
    } else line = next;
  }
  if (line.length) out.push(line);
  return out;
}

/**
 * Lines balanced as CSS's `text-wrap: balance` sets them (the preview): the
 * narrowest width that keeps the same number of lines as filling to `max`,
 * found by halving, so the lines come out about as long as each other.
 */
export function balancedLines<T>(words: T[], width: (line: T[]) => number, max: number): T[][] {
  const greedy = greedyLines(words, width, max);
  if (greedy.length < 2) return greedy;
  let lo = 0;
  let hi = max;
  for (let i = 0; i < 20 && hi - lo > 0.5; i++) {
    const mid = (lo + hi) / 2;
    if (greedyLines(words, width, mid).length > greedy.length) lo = mid;
    else hi = mid;
  }
  return greedyLines(words, width, hi);
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/**
 * A word wider than `max`, cut between its characters (graphemes: an emoji or a letter with its accent stays whole) into pieces that each fit
 * (a single character wider than `max` stays alone). Text with no spaces, such as
 * Chinese or Japanese, has no other place to break. A word that fits comes back as is.
 */
export function splitWideWord(word: EmphasisWord, width: (line: EmphasisWord[]) => number, max: number): EmphasisWord[] {
  if (width([word]) <= max) return [word];
  const pieces: EmphasisWord[] = [];
  let piece: EmphasisWord = [];
  const push = (c: string, loud: boolean) => {
    const last = piece[piece.length - 1];
    if (last && last.loud === loud) last.text += c;
    else piece.push({ text: c, loud });
  };
  for (const run of word) {
    for (const { segment: c } of graphemes.segment(run.text)) {
      const before = piece.map((r) => ({ ...r }));
      push(c, run.loud);
      if (before.length && width([piece]) > max) {
        pieces.push(before);
        piece = [];
        push(c, run.loud);
      }
    }
  }
  if (piece.length) pieces.push(piece);
  return pieces;
}

/**
 * Text broken into balanced lines a paragraph at a time, as the preview's
 * `white-space: pre-line` keeps it: a blank paragraph inside the text
 * (`First\n\nSecond`) stays an empty line.
 */
export function paragraphLines(text: string, two: boolean, width: (line: EmphasisWord[]) => number, max: number): EmphasisWord[][] {
  return text.split("\n").flatMap((para) => {
    const words = emphasisWords(para, two).flatMap((w) => splitWideWord(w, width, max));
    return words.length ? balancedLines(words, width, max) : [[]];
  });
}

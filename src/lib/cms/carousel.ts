/**
 * Carousels: a kind of post made of slides. A carousel is stored with the
 * posts, its own fields in `data` beside the ones every post has (title,
 * date, categories), so an article without `kind` is untouched.
 *
 * Agent input goes through `parseCarouselFields`, checked against the lists
 * in types.ts and rejected with the allowed values, never cast.
 */

import { CAROUSEL_REVIEWS, type CarouselData, type CarouselReview, type CarouselSlide } from "./types";

/** At most this many slides: Instagram's own limit for a carousel. */
export const CAROUSEL_MAX_SLIDES = 20;

/** The words a slide may carry, so they stay short enough for the frame. */
export const CAROUSEL_HEADLINE_MAX = 200;
export const CAROUSEL_LINE_MAX = 300;

/** How each state reads in the admin. */
export const CAROUSEL_REVIEW_LABELS: Record<CarouselReview, string> = {
  draft: "Draft",
  ready: "Ready for you",
  approved: "Approved",
};

export function isCarousel(data: Record<string, unknown> | undefined | null): boolean {
  return data?.kind === "carousel";
}

/** A new, empty slide on the theme's plain colour. */
export function newCarouselSlide(): CarouselSlide {
  return { id: crypto.randomUUID(), headline: "", line: "" };
}

/** The fields a new, empty carousel starts with. */
export function newCarouselData(): CarouselData {
  return { kind: "carousel", slides: [newCarouselSlide()], caption: "", review: "draft" };
}

/** A stored carousel's own fields, cleaned for the editor: anything missing is filled in. */
export function readCarousel(data: Record<string, unknown>): CarouselData {
  const slides = Array.isArray(data.slides) ? data.slides : [];
  return {
    kind: "carousel",
    slides: slides
      .filter((s): s is Record<string, unknown> => Boolean(s) && typeof s === "object")
      .map((s) => ({
        id: typeof s.id === "string" && s.id ? s.id : crypto.randomUUID(),
        mediaId: typeof s.mediaId === "string" && s.mediaId ? s.mediaId : undefined,
        headline: typeof s.headline === "string" ? s.headline : "",
        line: typeof s.line === "string" ? s.line : "",
      })),
    caption: typeof data.caption === "string" ? data.caption : "",
    review: (CAROUSEL_REVIEWS as readonly string[]).includes(data.review as string) ? (data.review as CarouselReview) : "draft",
  };
}

/**
 * Checks a carousel's fields as an agent or the editor sends them, in a
 * post's `data`. Only the carousel's own fields are looked at, and only those
 * given: a save that sends just `review` changes just that. Slides without an
 * id get one. Returns the cleaned fields, or what's wrong.
 */
export function parseCarouselFields(
  data: Record<string, unknown>,
): { fields: Partial<CarouselData> } | { error: string } {
  const fields: Partial<CarouselData> = {};
  if ("kind" in data && data.kind !== "carousel") return { error: 'kind must be "carousel" here' };
  if ("kind" in data) fields.kind = "carousel";

  if ("slides" in data) {
    if (!Array.isArray(data.slides)) return { error: "slides must be a list" };
    if (data.slides.length > CAROUSEL_MAX_SLIDES) return { error: `A carousel has at most ${CAROUSEL_MAX_SLIDES} slides` };
    const slides: CarouselSlide[] = [];
    for (const [i, raw] of data.slides.entries()) {
      if (!raw || typeof raw !== "object") return { error: `slides[${i}] must be an object` };
      const s = raw as Record<string, unknown>;
      if (s.mediaId !== undefined && s.mediaId !== null && typeof s.mediaId !== "string") {
        return { error: `slides[${i}].mediaId must be a Library file id` };
      }
      if (s.headline !== undefined && typeof s.headline !== "string") return { error: `slides[${i}].headline must be text` };
      if (s.line !== undefined && s.line !== null && typeof s.line !== "string") return { error: `slides[${i}].line must be text` };
      const headline = String(s.headline ?? "");
      const line = String(s.line ?? "");
      if (headline.length > CAROUSEL_HEADLINE_MAX) return { error: `slides[${i}].headline is over ${CAROUSEL_HEADLINE_MAX} characters` };
      if (line.length > CAROUSEL_LINE_MAX) return { error: `slides[${i}].line is over ${CAROUSEL_LINE_MAX} characters` };
      slides.push({
        id: typeof s.id === "string" && s.id ? s.id : crypto.randomUUID(),
        ...(typeof s.mediaId === "string" && s.mediaId ? { mediaId: s.mediaId } : {}),
        headline,
        line,
      });
    }
    fields.slides = slides;
  }

  if ("caption" in data) {
    if (data.caption !== null && typeof data.caption !== "string") return { error: "caption must be text" };
    fields.caption = String(data.caption ?? "");
  }

  if ("review" in data) {
    if (!(CAROUSEL_REVIEWS as readonly string[]).includes(data.review as string)) {
      return { error: `review must be one of: ${CAROUSEL_REVIEWS.join(", ")}` };
    }
    fields.review = data.review as CarouselReview;
  }

  return { fields };
}

/** The Library files a carousel's slides use, in order, each once. */
export function carouselMediaIds(data: Pick<CarouselData, "slides">): string[] {
  return [...new Set(data.slides.map((s) => s.mediaId).filter((id): id is string => Boolean(id)))];
}

const CAROUSEL_KEYS = ["kind", "slides", "caption", "review"] as const;

/**
 * For the posts API: a post's `data` as sent, with a carousel's fields
 * checked and cleaned when it carries any (`kind: "carousel"`, `slides`,
 * `review`). Anything else passes through untouched.
 */
export function checkCarouselData(
  collection: string,
  data: unknown,
): { data: Record<string, unknown> | undefined } | { error: string } {
  if (!data || typeof data !== "object" || Array.isArray(data)) return { data: data as undefined };
  const d = data as Record<string, unknown>;
  const touches = collection === "posts" && (d.kind === "carousel" || "slides" in d || "review" in d);
  if (!touches) return { data: d };
  const picked = Object.fromEntries(CAROUSEL_KEYS.filter((k) => k in d).map((k) => [k, d[k]]));
  const parsed = parseCarouselFields(picked);
  if ("error" in parsed) return parsed;
  return { data: { ...d, ...parsed.fields } };
}

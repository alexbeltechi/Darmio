/**
 * Carousels: a kind of post made of slides. A carousel is stored with the
 * posts, its own fields in `data` beside the ones every post has (title,
 * date, categories), so an article without `kind` is untouched.
 *
 * Agent input goes through `parseCarouselFields`, checked against the lists
 * in types.ts and rejected with the allowed values, never cast.
 */

import { CAROUSEL_REVIEWS, type CarouselReviewNote, type CarouselData, type CarouselReview, type CarouselSlide } from "./types";

/** At most this many slides: Instagram's own limit for a carousel. */
export const CAROUSEL_MAX_SLIDES = 20;

/** The words a slide may carry, so they stay short enough for the frame. */
export const CAROUSEL_HEADLINE_MAX = 200;
export const CAROUSEL_LINE_MAX = 300;
/** A caption's limit: Instagram's own. */
export const CAROUSEL_CAPTION_MAX = 2200;
/** The owner's note when sending a carousel back. */
export const CAROUSEL_REVIEW_NOTE_MAX = 1000;

/** Why a carousel can't go live, said wherever publishing it is refused. */
export const CAROUSEL_NOT_APPROVED =
  "A carousel goes live only once the owner has approved it. To change a live one, save the change as unpublished (stage) and the owner approves and publishes it.";

/** A carousel may be live only as approved by the owner. */
export function carouselMayGoLive(data: Record<string, unknown> | undefined | null): boolean {
  return !isCarousel(data) || data?.review === "approved";
}

/** Said where a write made for an article's blocks (Markdown, block edits) meets a carousel. */
export const CAROUSEL_NOT_BLOCKS =
  "This post is a carousel: it has slides, not blocks or Markdown. Change it with PATCH /collections/posts/entries/{slug} (data.slides, data.caption), where its review rules apply.";

/** How each state reads in the admin. */
export const CAROUSEL_REVIEW_LABELS: Record<CarouselReview, string> = {
  draft: "Draft",
  ready: "Ready",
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

/** A stored carousel's review note, or undefined when there is none or it isn't well formed. */
export function readReviewNote(data: Record<string, unknown>): CarouselReviewNote | undefined {
  const n = data.reviewNote;
  if (!n || typeof n !== "object" || Array.isArray(n)) return undefined;
  const { text, kind, at } = n as Record<string, unknown>;
  if (typeof text !== "string" || !text.trim() || (kind !== "change" && kind !== "no") || typeof at !== "string") return undefined;
  return { text, kind, at };
}

/**
 * What the editor sends when it saves. The review note is the owner's answer, written from Home or by
 * approving: the editor never sends the one it read (it may be stale, and would bring a cleared note
 * back), and its `review` only when the owner changed it in this tab. Approving clears it (`reviewNote: null`, deleted from live data when the staged changes merge).
 */
export function carouselSavePayload<T extends { review?: unknown }>(
  data: T,
  changedReview = true,
): Omit<T, "reviewNote"> | Omit<T, "reviewNote" | "review"> | (Omit<T, "reviewNote"> & { reviewNote: null }) {
  const { reviewNote: _stale, ...rest } = data as T & { reviewNote?: unknown };
  void _stale;
  // A tab that's been open a while holds an old review: unless the owner changed it here, a save leaves it alone,
  // so it can't undo an answer given elsewhere (Home's Yes).
  if (!changedReview) {
    const { review: _review, ...others } = rest;
    void _review;
    return others as Omit<T, "reviewNote" | "review">;
  }
  return data.review === "approved" ? { ...rest, reviewNote: null } : rest;
}

/** The editor's copy of a carousel without the review note it read: that note is only ever cleared from here, never kept. */
export function withoutReviewNote<T extends object>(data: T): Omit<T, "reviewNote"> {
  const { reviewNote: _note, ...rest } = data as T & { reviewNote?: unknown };
  void _note;
  return rest;
}

/**
 * An agent handing back the note it read isn't writing one. Agents read the staged copy, where a
 * cleared note shows as null, so null matches a note that's gone; anything else must equal the stored note.
 */
export function echoesStoredNote(sent: unknown, stored: unknown): boolean {
  if (sent === null) return stored === undefined || stored === null;
  return JSON.stringify(sent) === JSON.stringify(stored);
}

/** A stored carousel's own fields, cleaned for the editor: anything missing is filled in. */
export function readCarousel(data: Record<string, unknown>): CarouselData {
  const slides = Array.isArray(data.slides) ? data.slides : [];
  const read: CarouselSlide[] = slides
      .filter((s): s is Record<string, unknown> => Boolean(s) && typeof s === "object")
      .map((s) => ({
        id: typeof s.id === "string" && s.id ? s.id : crypto.randomUUID(),
        mediaId: typeof s.mediaId === "string" && s.mediaId ? s.mediaId : undefined,
        headline: typeof s.headline === "string" ? s.headline : "",
        line: typeof s.line === "string" ? s.line : "",
      }));
  return {
    kind: "carousel",
    // Never empty: a carousel stored without slides opens on one blank slide.
    slides: read.length ? read : [newCarouselSlide()],
    caption: typeof data.caption === "string" ? data.caption : "",
    review: (CAROUSEL_REVIEWS as readonly string[]).includes(data.review as string) ? (data.review as CarouselReview) : "draft",
    ...(readReviewNote(data) ? { reviewNote: readReviewNote(data) } : {}),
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
    if (data.slides.length === 0) return { error: "A carousel needs at least one slide" };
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
    if (fields.caption.length > CAROUSEL_CAPTION_MAX) return { error: `caption is over ${CAROUSEL_CAPTION_MAX} characters` };
  }

  if ("review" in data) {
    if (!(CAROUSEL_REVIEWS as readonly string[]).includes(data.review as string)) {
      return { error: `review must be one of: ${CAROUSEL_REVIEWS.join(", ")}` };
    }
    fields.review = data.review as CarouselReview;
  }

  if ("reviewNote" in data && data.reviewNote === null) {
    // The owner clears it (on approving); an agent sending anything but the stored note is refused where it's written.
    fields.reviewNote = null;
  } else if ("reviewNote" in data) {
    const n = data.reviewNote as Record<string, unknown> | null;
    if (!n || typeof n !== "object" || Array.isArray(n)) return { error: "reviewNote must be an object: { text, kind, at }" };
    if (typeof n.text !== "string" || !n.text.trim()) return { error: "reviewNote.text must be text" };
    if (n.text.length > CAROUSEL_REVIEW_NOTE_MAX) return { error: `reviewNote.text is over ${CAROUSEL_REVIEW_NOTE_MAX} characters` };
    if (n.kind !== "change" && n.kind !== "no") return { error: 'reviewNote.kind must be "change" or "no"' };
    if (typeof n.at !== "string" || Number.isNaN(Date.parse(n.at))) return { error: "reviewNote.at must be a date" };
    fields.reviewNote = { text: n.text.trim(), kind: n.kind, at: n.at };
  }

  return { fields };
}

/** The Library files a carousel's slides use, in order, each once. */
export function carouselMediaIds(data: Pick<CarouselData, "slides">): string[] {
  return [...new Set(data.slides.map((s) => s.mediaId).filter((id): id is string => Boolean(id)))];
}

const CAROUSEL_KEYS = ["kind", "slides", "caption", "review", "reviewNote"] as const;

/**
 * For the posts API: a post's `data` as sent, with a carousel's fields
 * checked and cleaned when it carries any (`kind: "carousel"`, `slides`,
 * `review`). Anything else passes through untouched.
 */
export function checkCarouselData(
  collection: string,
  data: unknown,
  /** The post is a carousel already, so a caption alone is a carousel's caption. */
  carousel = false,
): { data: Record<string, unknown> | undefined } | { error: string } {
  if (!data || typeof data !== "object" || Array.isArray(data)) return { data: data as undefined };
  const d = data as Record<string, unknown>;
  const touches = collection === "posts" && (d.kind === "carousel" || "slides" in d || "review" in d || "reviewNote" in d || (carousel && "caption" in d));
  if (!touches) return { data: d };
  const picked = Object.fromEntries(CAROUSEL_KEYS.filter((k) => k in d).map((k) => [k, d[k]]));
  const parsed = parseCarouselFields(picked);
  if ("error" in parsed) return parsed;
  return { data: { ...d, ...parsed.fields } };
}

/**
 * What a write to a post would leave, checked for a carousel's rules before
 * it's saved: slides only on a carousel, approved only by the owner, and
 * each picture a Library image. (Going live only once approved is checked
 * where it's stored, `lib/db/entries.ts`, so publish, bulk publish and a
 * schedule all meet it.)
 * `before` is the stored post's data (with its unpublished changes), `sent`
 * the cleaned data and pending data of the request that can be stored (a
 * create stores no pending data, so it isn't sent). `live` is the stored
 * post's live data alone and `toLive` the data this write puts there (none
 * when it's staged into unpublished changes): an approved live carousel is
 * checked on its own, so unpublished changes saying "ready" can't hide it.
 * Returns the HTTP status and what's wrong, or null.
 */
export function carouselWriteError({
  actor,
  before,
  live,
  toLive,
  sent,
  images,
}: {
  actor: "agent" | "user";
  before?: Record<string, unknown>;
  live?: Record<string, unknown>;
  toLive?: Record<string, unknown>;
  sent: Record<string, unknown>[];
  /** The Library's kind for each picture id sent: "image", another kind, or missing (undefined). */
  images: Record<string, "image" | "other" | undefined>;
}): { status: number; error: string } | null {
  const after = Object.assign({}, before ?? {}, ...sent) as Record<string, unknown>;
  // A carousel by what's stored (live or unpublished) as well as by what's sent, so a sent `kind` can't talk it out of the checks.
  const stored = isCarousel(live) || isCarousel(before);
  if (actor === "agent" && stored && sent.some((d) => "kind" in d && d.kind !== "carousel")) {
    return { status: 403, error: "An agent can't change a carousel into another kind of post" };
  }
  // The live version on its own: a direct write to an approved one must hand it back as ready.
  if (actor === "agent" && stored && live && toLive && Object.assign({}, live, toLive).review === "approved") {
    return { status: 403, error: 'Only the owner approves a carousel: this one is approved, so set review to "ready" to change it' };
  }
  if (actor === "agent" && sent.some((d) => "reviewNote" in d)) {
    return { status: 403, error: "reviewNote is the owner's answer: agents read it and never write it. Make the change it asks for and set review to \"ready\" again" };
  }
  const sentCarouselFields = sent.some((d) => "slides" in d || "review" in d || "reviewNote" in d);
  if (!stored && !isCarousel(after)) {
    return sentCarouselFields ? { status: 400, error: 'slides and review are only for a carousel (data.kind: "carousel")' } : null;
  }
  // Which of the sent objects end up stored depends on the post's state (a draft keeps no separate
  // unpublished changes, for one), so every way they could land is checked: none may be approved.
  const landings = sent.length ? [...sent.map((d) => [d]), sent] : [[]];
  if (actor === "agent" && landings.some((parts) => Object.assign({}, before ?? {}, ...parts).review === "approved")) {
    return { status: 403, error: 'Only the owner approves a carousel: set review to "ready" and they will see it' };
  }
  for (const d of sent) {
    for (const [i, slide] of (Array.isArray(d.slides) ? (d.slides as CarouselSlide[]) : []).entries()) {
      if (!slide.mediaId) continue;
      const kind = images[slide.mediaId];
      if (!kind) return { status: 400, error: `slides[${i}].mediaId "${slide.mediaId}" isn't in the Library` };
      if (kind !== "image") return { status: 400, error: `slides[${i}].mediaId "${slide.mediaId}" isn't a picture` };
    }
  }
  return null;
}

/** The picture ids a request's slides name, to look up in the Library before `carouselWriteError`. */
export function sentSlideMediaIds(sent: Record<string, unknown>[]): string[] {
  return [
    ...new Set(
      sent.flatMap((d) => (Array.isArray(d.slides) ? (d.slides as CarouselSlide[]).map((s) => s.mediaId) : [])).filter((id): id is string => Boolean(id)),
    ),
  ];
}

/**
 * The version of a post a Carousel block may show, or null: on the site only
 * a live, approved carousel (its live version); in the preview any carousel,
 * with its unpublished changes.
 */
export function showableCarousel(entry: { status: string; siteVisibility?: string; data: object; pendingData?: object | null }, preview: boolean): Record<string, unknown> | null {
  const data = (preview ? { ...entry.data, ...entry.pendingData } : entry.data) as Record<string, unknown>;
  if (!isCarousel(data)) return null;
  // A Private post is hidden from the site, and so is the carousel embedded from it.
  if (!preview && (entry.status !== "published" || entry.siteVisibility === "private" || !carouselMayGoLive(data))) return null;
  return data;
}


/** The carousels an article's blocks embed, by id. */
export function carouselIdsOf(blocks: unknown): string[] {
  if (!Array.isArray(blocks)) return [];
  const ids = blocks.flatMap((b) => (b && b.type === "carousel" && typeof b.carouselId === "string" && b.carouselId ? [b.carouselId] : []));
  return [...new Set(ids)];
}

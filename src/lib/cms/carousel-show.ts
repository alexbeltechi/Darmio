import { getMediaByIds } from "@/lib/cms/media";
import { largestImageUrl } from "@/lib/cms/media-url";
import { carouselMediaIds, carouselMayGoLive, isCarousel, readCarousel } from "@/lib/cms/carousel";
import { getEntriesByIds } from "@/lib/db/entries";
import type { Block, Entry } from "@/lib/cms/types";

/** A carousel as the site shows it: each slide's words and picture address, and the caption. */
export type CarouselShow = {
  id: string;
  title: string;
  caption: string;
  slides: { id: string; headline: string; line?: string; picture?: string }[];
};

/** The carousels an article's blocks point at. */
export function carouselBlockIds(blocks: Block[]): string[] {
  return [...new Set(blocks.flatMap((b) => (b.type === "carousel" && b.carouselId ? [b.carouselId] : [])))];
}

/** One carousel post's data (live, or with its changes in the preview) ready to draw. */
export async function carouselShow(entry: Entry, data: Record<string, unknown>): Promise<CarouselShow> {
  const carousel = readCarousel(data);
  const media = new Map((await getMediaByIds(carouselMediaIds(carousel))).map((m) => [m.id, m]));
  return {
    id: entry.id,
    title: typeof data.title === "string" ? data.title : "",
    caption: carousel.caption ?? "",
    slides: carousel.slides.map((s) => {
      const item = s.mediaId ? media.get(s.mediaId) : undefined;
      return { id: s.id, headline: s.headline, line: s.line, picture: item ? largestImageUrl(item) : undefined };
    }),
  };
}

/**
 * The carousels behind these ids, by id. On the site only a live, approved
 * one is there; the admin preview shows each with its unpublished changes.
 * One that's gone is simply missing, and its block draws nothing.
 */
export async function loadCarouselShows(ids: string[], preview = false): Promise<Record<string, CarouselShow>> {
  const entries = await getEntriesByIds("posts", ids);
  const shows = await Promise.all(
    entries.map(async (entry) => {
      const data = preview ? { ...entry.data, ...entry.pendingData } : entry.data;
      if (!isCarousel(data)) return null;
      if (!preview && (entry.status !== "published" || !carouselMayGoLive(data))) return null;
      return carouselShow(entry, data);
    }),
  );
  return Object.fromEntries(shows.filter((s): s is CarouselShow => Boolean(s)).map((s) => [s.id, s]));
}

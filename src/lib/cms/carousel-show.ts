import { getMediaByIds } from "@/lib/cms/media";
import { largestImageUrl } from "@/lib/cms/media-url";
import { carouselIdsOf, carouselMediaIds, readCarousel, showableCarousel } from "@/lib/cms/carousel";
import { getEntriesByIds, getForeignCarouselsByIds } from "@/lib/db/entries";
import { getSiteSettings, sitePublishedTheme } from "@/lib/db/settings";
import type { DsSocial } from "@beltechi/parabola";
import type { Block, Entry } from "@/lib/cms/types";

/** A carousel as the site shows it: each slide's words and picture address, and the caption. */
export type CarouselShow = {
  id: string;
  title: string;
  caption: string;
  slides: { id: string; headline: string; line?: string; picture?: string; alt?: string }[];
};

/** The carousels an article's blocks point at. */
export function carouselBlockIds(blocks: Block[]): string[] {
  return carouselIdsOf(blocks);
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
      // The medium copy: a slide is at most 540 wide on the site (1080 at 2x).
      const picture = item ? item.variants?.medium?.url || largestImageUrl(item) : undefined;
      return { id: s.id, headline: s.headline, line: s.line, picture, alt: item?.alt || undefined };
    }),
  };
}

/**
 * The carousels behind these ids, by id. On the site only a live, approved
 * one is there; the admin preview shows each with its unpublished changes.
 * One that's gone is simply missing, and its block draws nothing.
 */
export async function loadCarouselShows(ids: string[], preview = false): Promise<Record<string, CarouselShow>> {
  const own = await getEntriesByIds("posts", ids);
  // A post shown from another project brings its embeds from there (a visitor only).
  const found = new Set(own.map((e) => e.id));
  const elsewhere = preview ? [] : await getForeignCarouselsByIds(ids.filter((id) => !found.has(id)));
  const entries = [...own, ...elsewhere];
  const shows = await Promise.all(
    entries.map(async (entry) => {
      const data = showableCarousel(entry, preview);
      return data ? carouselShow(entry, data) : null;
    }),
  );
  return Object.fromEntries(shows.filter((s): s is CarouselShow => Boolean(s)).map((s) => [s.id, s]));
}

/** What a Carousel block draws with: the website's Social rules, the site's name, and each carousel by id. */
export type ArticleCarousels = { social: DsSocial; name: string; shows: Record<string, CarouselShow> };

/** Everything the Carousel blocks among these blocks need (posts and pages alike); null when there are none. */
export async function loadArticleCarousels(blocks: Block[], preview = false): Promise<ArticleCarousels | undefined> {
  const ids = carouselBlockIds(blocks);
  if (!ids.length) return undefined;
  const [settings, shows] = await Promise.all([getSiteSettings(), loadCarouselShows(ids, preview)]);
  return { social: sitePublishedTheme(settings).theme.social, name: settings.siteName, shows };
}

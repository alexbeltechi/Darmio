"use client";

import * as React from "react";
import { DS_FONTS, DS_THEME_SCOPE, DsSelect, DsThemeStyle, cn } from "@beltechi/parabola";
import { largestImageUrl } from "@/lib/cms/media-url";
import { CAROUSEL_REVIEW_LABELS, carouselMediaIds, isCarousel, readCarousel } from "@/lib/cms/carousel";
import type { CarouselData, Entry, MediaItem } from "@/lib/cms/types";
import { useSiteLook } from "./carousel-editor";
import { CarouselSlideFrame } from "./carousel-slide";

/** Posts asked for at a time while looking for carousels. */
const PAGE = 200;

type Found = { id: string; title: string; status: string; carousel: CarouselData };

/**
 * A Carousel block in the article editor: which carousel it shows, picked
 * from the ones there are, and its slides as they are now (the block points
 * at the carousel, it doesn't copy it). A carousel that's been deleted shows
 * as missing; on the site that block draws nothing.
 */
export function CarouselBlockField({ carouselId, onPick }: { carouselId: string; onPick: (id: string) => void }) {
  const { theme, name } = useSiteLook();
  const [found, setFound] = React.useState<Found[] | null>(null);
  const [media, setMedia] = React.useState<Record<string, MediaItem>>({});

  React.useEffect(() => {
    let live = true;
    // Every post, a page at a time, so no carousel is missed however many posts there are.
    const all = async (): Promise<Entry[]> => {
      const entries: Entry[] = [];
      for (let offset = 0; ; offset += PAGE) {
        const res = await fetch(`/api/admin/collections/posts/entries?limit=${PAGE}&offset=${offset}`);
        const json = await res.json();
        const page: Entry[] = json.data ?? [];
        entries.push(...page);
        if (page.length < PAGE || entries.length >= (json.total ?? 0)) return entries;
      }
    };
    all()
      .then((entries) => {
        const list = entries
          .map((e) => ({ e, data: { ...e.data, ...e.pendingData } as Record<string, unknown> }))
          .filter(({ data }) => isCarousel(data))
          .map(({ e, data }) => ({ id: e.id, title: String(data.title || "Untitled carousel"), status: e.status, carousel: readCarousel(data) }));
        if (live) setFound(list);
      })
      .catch(() => live && setFound([]));
    return () => {
      live = false;
    };
  }, []);

  const chosen = found?.find((f) => f.id === carouselId);

  React.useEffect(() => {
    const ids = chosen ? carouselMediaIds(chosen.carousel) : [];
    if (!ids.length) return;
    let live = true;
    fetch(`/api/admin/media/bulk?ids=${ids.join(",")}`)
      .then((res) => res.json())
      .then((json) => {
        const items: MediaItem[] = json.data ?? [];
        if (live) setMedia((prev) => ({ ...prev, ...Object.fromEntries(items.map((m) => [m.id, m])) }));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [chosen]);

  if (!found) return <p className="text-p text-ds-fg-muted">Loading carousels…</p>;

  const missing = Boolean(carouselId) && !chosen;
  const options = [
    ...(missing ? [{ value: carouselId, label: "Missing carousel (deleted)" }] : []),
    ...found.map((f) => ({
      value: f.id,
      label: `${f.title} · ${f.status === "published" ? "Live" : CAROUSEL_REVIEW_LABELS[f.carousel.review]}`,
    })),
  ];

  return (
    <div className="flex flex-col gap-ds-12">
      {found.length === 0 && !carouselId ? (
        <p className="text-p text-ds-fg-muted">No carousels yet. Make one under Posts › New › Carousel, then pick it here.</p>
      ) : (
        <DsSelect options={options} value={carouselId || undefined} placeholder="Pick a carousel" onValueChange={onPick} aria-label="Carousel" />
      )}
      {missing && (
        <p className="text-p text-ds-error" role="status">
          This carousel is gone (deleted). The block shows nothing on the site; pick another or remove it.
        </p>
      )}
      {chosen && chosen.status !== "published" && (
        <p className="text-small text-ds-fg-muted">Not live yet: the site shows it once it&apos;s approved and published.</p>
      )}
      {chosen && theme && (
        <>
          <DsThemeStyle theme={theme} hosted={DS_FONTS.map((f) => f.id)} scope={DS_THEME_SCOPE} />
          <div className={cn(DS_THEME_SCOPE, "flex gap-ds-8 overflow-x-auto pb-ds-8")} style={{ background: "transparent" }}>
            {chosen.carousel.slides.map((s, i) => (
              <div key={s.id} className="w-28 shrink-0 overflow-hidden rounded-ds-sm sm:w-36">
                <CarouselSlideFrame
                  social={theme.social}
                  slide={{ headline: s.headline, line: s.line, picture: s.mediaId && media[s.mediaId] ? largestImageUrl(media[s.mediaId]) : undefined }}
                  index={i}
                  count={chosen.carousel.slides.length}
                  name={name}
                />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

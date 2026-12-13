"use client";

/**
 * The carousel editor: a carousel's slides in a row at the theme's frame
 * shape, the one picked shown large beside its picture and words, and the
 * caption under them. It sits in the Posts workspace in place of the article
 * editor, with the same top bar (close, title, Save) and a status that goes
 * draft → ready → approved. Every slide is drawn by the published theme's
 * Social rules, so changing those in Settings › Design changes every slide.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Download, ImagePlus, Moon, Plus, Sun, Trash2, X } from "lucide-react";
import {
  DS_FIELDS_CLASS,
  DS_FONTS,
  DS_THEME_SCOPE,
  DsButton,
  DsField,
  DsInput,
  DsPill,
  DsDropdown,
  DsDropdownContent,
  DsDropdownItem,
  DsDropdownTrigger,
  DsSelect,
  DsTextarea,
  DsThemeStyle,
  DsTooltip,
  DsTopBar,
  dsActiveTheme,
  dsToast,
  parseDsThemeConfig,
  parseDsThemeLibrary,
  cn,
  type DsThemeConfig,
} from "@beltechi/parabola";
import { CategoryInput } from "@/components/admin/category-input";
import { MediaPicker } from "@/components/admin/media-picker";
import { UnsavedChangesModal } from "@/components/admin/unsaved-changes-modal";
import { announceSaved, useOnPublished } from "@/components/admin/publish/events";
import { STALE_SAVE_MESSAGE } from "@/lib/cms/stale-save";
import { largestImageUrl } from "@/lib/cms/media-url";
import {
  CAROUSEL_MAX_SLIDES,
  CAROUSEL_REVIEW_LABELS,
  carouselMediaIds,
  newCarouselSlide,
  readCarousel,
  carouselSavePayload,
  withoutReviewNote,
} from "@/lib/cms/carousel";
import { CAROUSEL_REVIEWS, type CarouselData, type CarouselReview, type CarouselSlide, type Entry, type MediaItem } from "@/lib/cms/types";
import { CarouselSlideFrame } from "./carousel-slide";
import { exportCarouselPngs } from "./carousel-export";

type Draft = { title: string; categories: string[] } & CarouselData;

const REVIEW_OPTIONS = CAROUSEL_REVIEWS.map((value) => ({ value, label: CAROUSEL_REVIEW_LABELS[value] }));

/** The theme the website wears (published, else the active one) and the site's name, for the signature. */
export function useSiteLook(): { theme: DsThemeConfig | null; name: string } {
  const [look, setLook] = React.useState<{ theme: DsThemeConfig | null; name: string }>({ theme: null, name: "" });
  React.useEffect(() => {
    fetch("/api/admin/settings")
      .then((res) => res.json())
      .then((json) => {
        const data = json.data ?? {};
        const theme = data.publishedTheme?.theme ? parseDsThemeConfig(data.publishedTheme.theme) : dsActiveTheme(parseDsThemeLibrary(data.themes)).theme;
        setLook({ theme, name: typeof data.siteName === "string" ? data.siteName : "" });
      })
      .catch(() => setLook({ theme: parseDsThemeConfig({}), name: "" }));
  }, []);
  return look;
}

export function CarouselEditor({ slug, onClose, onSaved }: { slug: string; onClose?: () => void; onSaved?: (entry: Entry) => void }) {
  const router = useRouter();
  const { theme, name } = useSiteLook();
  const [entry, setEntry] = React.useState<Entry | null>(null);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [saved, setSaved] = React.useState<string>("");
  const [media, setMedia] = React.useState<Record<string, MediaItem>>({});
  const [picked, setPicked] = React.useState(0);
  const [picking, setPicking] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);
  /** Leaving with unsaved edits: where to (a link's address), or "" for Close. Null while not asked. */
  const [leaving, setLeaving] = React.useState<string | null>(null);
  /** Bumped to load the carousel again, after a publish that left no edits to keep. */
  const [reloadKey, setReloadKey] = React.useState(0);

  React.useEffect(() => {
    let live = true;
    fetch(`/api/admin/collections/posts/entries/${slug}`)
      .then((res) => res.json())
      .then(async (json) => {
        const e: Entry = json.data;
        if (!live || !e) return;
        const data = { ...e.data, ...e.pendingData } as Record<string, unknown>;
        const categories = Array.isArray(data.categories) ? data.categories.filter((c): c is string => typeof c === "string") : [];
        const next: Draft = { title: String(data.title ?? ""), categories, ...readCarousel(data) };
        setEntry(e);
        setDraft(next);
        setSaved(JSON.stringify(next));
        const ids = carouselMediaIds(next);
        if (ids.length) {
          const res = await fetch(`/api/admin/media/bulk?ids=${ids.join(",")}`);
          const items: MediaItem[] = (await res.json()).data ?? [];
          if (live) setMedia(Object.fromEntries(items.map((m) => [m.id, m])));
        }
      })
      .catch(() => dsToast.error("Couldn't open the carousel"));
    return () => {
      live = false;
    };
  }, [slug, reloadKey]);

  const draftRef = React.useRef<Draft | null>(null);
  draftRef.current = draft;
  const dirty = draft !== null && JSON.stringify(draft) !== saved;

  // After a publish that included this carousel it may live under a new slug: saves must follow it, or
  // they fail with "Entry not found". With no edits to lose, the page reloads at the new address.
  useOnPublished(({ published }) => {
    const mine = published.find((p) => p.previousSlug === (entry?.slug ?? slug));
    if (!mine) return;
    if (mine.slug !== (entry?.slug ?? slug)) {
      setEntry((e) => (e ? { ...e, slug: mine.slug } : e));
      if (!dirty) router.replace(`/admin/posts/${mine.slug}`);
    } else if (!dirty) {
      setReloadKey((k) => k + 1);
      return;
    }
    if (!dirty) return;
    // Edits stay, but publishing moved the entry's updatedAt: take the new version (not the draft), or
    // every later save sends the old one and is refused as stale.
    fetch(`/api/admin/collections/posts/entries/${mine.slug}`)
      .then((res) => res.json())
      .then((json) => {
        const fresh: Entry | undefined = json.data;
        if (fresh) setEntry((e) => (e ? { ...e, slug: fresh.slug, updatedAt: fresh.updatedAt } : fresh));
      })
      .catch(() => undefined);
  });

  // Unsaved edits: the browser asks before a reload, and a link in the admin asks first, as in the article editor.
  React.useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const click = (e: MouseEvent) => {
      const link = (e.target as HTMLElement).closest("a");
      if (link?.href && link.href.startsWith(window.location.origin) && !link.download) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setLeaving(link.href);
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", click, true);
    };
  }, [dirty]);

  const leave = (to: string) => {
    if (to) window.location.href = to;
    else onClose?.();
  };

  const save = React.useCallback(
    async (next: Draft = draft as Draft, changedReview = false): Promise<boolean> => {
      if (!entry || !next) return false;
      setSaving(true);
      try {
        const res = await fetch(`/api/admin/collections/posts/entries/${entry.slug}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ data: carouselSavePayload(next, changedReview), stage: true, loadedUpdatedAt: entry.updatedAt }),
        });
        const json = await res.json();
        if (res.status === 409) {
          dsToast.error(STALE_SAVE_MESSAGE);
          return false;
        }
        if (!res.ok) throw new Error(json.error || res.statusText);
        setEntry(json.data);
        // The review is the server's: another tab may have answered since this one loaded.
        const review = readCarousel({ ...json.data.data, ...json.data.pendingData }).review;
        // Edits made while the request was out are kept: the saved copy is what was sent, so they stay
        // unsaved, and only the status this save changed is laid over them.
        const base = draft;
        // The review note read at load is dropped: approving cleared it, and the editor never sends one.
        const kept = { ...withoutReviewNote(next), review } as Draft;
        setDraft((current) => (current === base || !current ? kept : review !== base?.review ? { ...withoutReviewNote(current), review } as Draft : current));
        setSaved(JSON.stringify(kept));
        announceSaved();
        onSaved?.(json.data);
        // Published under a new slug while edits were open: once they're saved, the address follows. Not
        // while the owner has typed more during the save: the page reloads at the new address and would
        // drop it, so the next save moves it (its saves already go to the new slug).
        const typed = draftRef.current;
        const untouched = !typed || JSON.stringify({ ...withoutReviewNote(typed), review }) === JSON.stringify(kept);
        if (json.data.slug !== slug && untouched) router.replace(`/admin/posts/${json.data.slug}`);
        return true;
      } catch (error) {
        dsToast.error("Couldn't save the carousel", { description: error instanceof Error ? error.message : undefined });
        return false;
      } finally {
        setSaving(false);
      }
    },
    [draft, entry, onSaved, router, slug],
  );

  if (!draft || !theme) {
    return <div className="flex h-full items-center justify-center text-p text-ds-fg-muted">Loading…</div>;
  }

  const slides = draft.slides;
  const current = slides[Math.min(picked, slides.length - 1)];
  const at = slides.indexOf(current);
  const view = (s: CarouselSlide) => ({
    headline: s.headline,
    line: s.line,
    picture: s.mediaId && media[s.mediaId] ? largestImageUrl(media[s.mediaId]) : undefined,
  });

  const setSlides = (next: CarouselSlide[]) => setDraft({ ...draft, slides: next });
  const editSlide = (patch: Partial<CarouselSlide>) => setSlides(slides.map((s) => (s.id === current.id ? { ...s, ...patch } : s)));
  const move = (by: -1 | 1) => {
    const to = at + by;
    if (to < 0 || to >= slides.length) return;
    const next = [...slides];
    [next[at], next[to]] = [next[to], next[at]];
    setSlides(next);
    setPicked(to);
  };
  const add = () => {
    if (slides.length >= CAROUSEL_MAX_SLIDES) return;
    setSlides([...slides, newCarouselSlide()]);
    setPicked(slides.length);
  };
  const remove = () => {
    if (slides.length <= 1) return;
    setSlides(slides.filter((s) => s.id !== current.id));
    setPicked(Math.max(0, at - 1));
  };
  const setReview = (review: CarouselReview) => {
    if (saving) return;
    save({ ...draft, review }, true);
  };

  const exportPngs = async (mode: "light" | "dark") => {
    setExporting(true);
    try {
      await exportCarouselPngs({ theme, mode, name, title: draft.title, caption: draft.caption ?? "", slides: slides.map(view) });
    } catch (error) {
      dsToast.error("Couldn't export the slides", { description: error instanceof Error ? error.message : undefined });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="relative flex h-full flex-col">
      <DsThemeStyle theme={theme} hosted={DS_FONTS.map((f) => f.id)} scope={DS_THEME_SCOPE} />

      <DsTopBar surface="blur" className="flex-row items-center justify-between gap-2 px-5 pt-5 pb-5">
        <div className="flex min-w-0 items-center gap-3">
          <DsButton iconLeft={X} aria-label="Close" onClick={() => (dirty ? setLeaving("") : onClose?.())} />
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="hidden truncate text-h3 text-ds-fg md:block">Carousel</h1>
            <DsPill variant={draft.review === "approved" ? "highlight" : draft.review === "ready" ? "light" : "dark"}>
              {CAROUSEL_REVIEW_LABELS[draft.review]}
            </DsPill>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {draft.review === "approved" && (
            <DsDropdown>
              <DsTooltip content="The slides as PNG, with the caption">
                <DsDropdownTrigger asChild>
                  <DsButton iconLeft={Download} loading={exporting}>
                    PNG
                  </DsButton>
                </DsDropdownTrigger>
              </DsTooltip>
              <DsDropdownContent>
                <DsDropdownItem iconLeft={Sun} onSelect={() => exportPngs("light")}>
                  Light theme
                </DsDropdownItem>
                <DsDropdownItem iconLeft={Moon} onSelect={() => exportPngs("dark")}>
                  Dark theme
                </DsDropdownItem>
              </DsDropdownContent>
            </DsDropdown>
          )}
          <DsButton onClick={() => save()} disabled={saving || !dirty}>
            {saving ? "Saving…" : dirty ? "Save" : "Saved"}
          </DsButton>
          {draft.review !== "approved" && (
            <DsButton variant="primary" loading={saving} onClick={() => setReview(draft.review === "draft" ? "ready" : "approved")}>
              {draft.review === "draft" ? "Ready" : "Approve"}
            </DsButton>
          )}
        </div>
      </DsTopBar>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-ds-80">
        <div className={DS_FIELDS_CLASS}>
          <DsField label="Title">
            <DsInput value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Carousel title" />
          </DsField>
        </div>

        {/* The slides in a row, in order, at their real shape. */}
        <div className={cn(DS_THEME_SCOPE, "mt-ds-20 flex gap-ds-8 overflow-x-auto pb-ds-8")} style={{ background: "transparent" }}>
          {slides.map((s, i) => (
            <button
              key={s.id}
              type="button"
              aria-label={`Slide ${i + 1}`}
              aria-pressed={s.id === current.id}
              onClick={() => setPicked(i)}
              className={cn(
                "w-28 shrink-0 overflow-hidden rounded-ds-sm outline-offset-2 sm:w-36",
                s.id === current.id ? "outline-2 outline-ds-fg" : "outline-1 outline-ds-border",
              )}
              style={{ outlineStyle: "solid" }}
            >
              <CarouselSlideFrame social={theme.social} slide={view(s)} index={i} count={slides.length} name={name} />
            </button>
          ))}
          {slides.length < CAROUSEL_MAX_SLIDES && (
            <div className="flex shrink-0 items-center">
              <DsButton iconLeft={Plus} aria-label="Add a slide" onClick={add} />
            </div>
          )}
        </div>

        {/* The slide being edited, large, with its picture and words. */}
        <div className="mt-ds-20 flex flex-col gap-ds-20 md:flex-row">
          <div className={cn(DS_THEME_SCOPE, "w-full max-w-sm shrink-0 overflow-hidden rounded-ds-lg")}>
            <CarouselSlideFrame social={theme.social} slide={view(current)} index={at} count={slides.length} name={name} />
          </div>
          <div className={cn(DS_FIELDS_CLASS, "min-w-0 flex-1")}>
            <p className="text-small text-ds-fg-muted">
              Slide {at + 1} of {slides.length}. The look comes from the theme&apos;s Social settings.
            </p>
            <DsField label="Picture">
              <div className="flex flex-wrap gap-ds-8">
                <DsButton iconLeft={ImagePlus} onClick={() => setPicking(true)}>
                  {current.mediaId ? "Change picture" : "Pick from Library"}
                </DsButton>
                {current.mediaId && (
                  <DsButton variant="text" onClick={() => editSlide({ mediaId: undefined })}>
                    Plain colour
                  </DsButton>
                )}
              </div>
            </DsField>
            <DsField label="Headline" description="Wrap a word in *stars* to say it in the second text colour, when the theme is two-tone.">
              <DsTextarea value={current.headline} onChange={(e) => editSlide({ headline: e.target.value })} placeholder="A short headline" />
            </DsField>
            <DsField label="Line under it (optional)">
              <DsTextarea value={current.line ?? ""} onChange={(e) => editSlide({ line: e.target.value })} placeholder="One line" />
            </DsField>
            <div className="flex flex-wrap gap-ds-8">
              <DsButton iconLeft={ArrowLeft} aria-label="Move left" disabled={at === 0} onClick={() => move(-1)} />
              <DsButton iconLeft={ArrowRight} aria-label="Move right" disabled={at === slides.length - 1} onClick={() => move(1)} />
              <DsButton variant="text" iconLeft={Trash2} disabled={slides.length <= 1} onClick={remove}>
                Remove slide
              </DsButton>
            </div>
          </div>
        </div>

        <div className={cn(DS_FIELDS_CLASS, "mt-ds-40")}>
          <DsField label="Categories" required description="A post needs a category to go live.">
            <CategoryInput value={draft.categories} onChange={(categories) => setDraft({ ...draft, categories })} />
          </DsField>
          <DsField label="Caption" description="The text that goes with the carousel on a channel.">
            <DsTextarea value={draft.caption ?? ""} onChange={(e) => setDraft({ ...draft, caption: e.target.value })} placeholder="Caption" />
          </DsField>
          <DsField label="Status">
            {/* Saves at once, like the button in the top bar, with any other edits. */}
            <DsSelect options={REVIEW_OPTIONS} value={draft.review} disabled={saving} onValueChange={(v) => setReview(v as CarouselReview)} />
          </DsField>
        </div>
      </div>

      <UnsavedChangesModal
        isOpen={leaving !== null}
        onDiscard={() => {
          const to = leaving ?? "";
          setSaved(JSON.stringify(draft));
          setLeaving(null);
          setTimeout(() => leave(to), 0);
        }}
        onSave={async () => {
          const to = leaving ?? "";
          if (await save()) {
            setLeaving(null);
            setTimeout(() => leave(to), 0);
          }
        }}
        onCancel={() => setLeaving(null)}
        isSaving={saving}
      />

      <MediaPicker
        isOpen={picking}
        onClose={() => setPicking(false)}
        kinds={["image"]}
        multiple={false}
        confirmLabel={current.mediaId ? "Use this picture" : undefined}
        onSelect={(items) => {
          const item = items[0];
          if (item) {
            setMedia((m) => ({ ...m, [item.id]: item }));
            editSlide({ mediaId: item.id });
          }
          setPicking(false);
        }}
      />
    </div>
  );
}

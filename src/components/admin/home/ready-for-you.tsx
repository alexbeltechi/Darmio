"use client";

import { useCallback, useEffect, useState } from "react";
import { DsButton, DsDialog, DsDialogActions, DsDialogCancel, DsField, DsPill, DsTextarea, dsToast } from "@beltechi/parabola";
import { CAROUSEL_REVIEW_NOTE_MAX, isCarousel, readCarousel } from "@/lib/cms/carousel";
import { fetchAll } from "@/lib/api/fetch-all";
import { largestImageUrl } from "@/lib/cms/media-url";
import type { CarouselData, Entry, MediaItem } from "@/lib/cms/types";
import { formatChangedAt } from "@/lib/utils";
import { STALE_SAVE_MESSAGE } from "@/lib/cms/stale-save";

/**
 * "Ready for you" at the top of Home: every carousel an agent has handed
 * over as ready (live with changes waiting, or not), newest first, with its
 * first slide, title and when it was marked. Yes approves it, the same save
 * as the editor's Approve (the owner's own request, so the owner-only rule
 * lets it through); Change and No send it back to draft with a short note
 * the agents read in `data.reviewNote`. Plain posts have no review state yet,
 * so they aren't here. Hidden when nothing is ready.
 */
type Ready = { entry: Entry; data: Record<string, unknown>; carousel: CarouselData };

const LIST_URL = "/api/admin/collections/posts/entries?review=ready";

export function ReadyForYou() {
  const [items, setItems] = useState<Ready[]>([]);
  const [media, setMedia] = useState<Record<string, MediaItem>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ slug: string; loaded: string; kind: "change" | "no"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      // Only the ready carousels, every page of them, so none is left out.
      const ready: Ready[] = (await fetchAll<Entry>(LIST_URL))
        .map((entry) => ({ entry, data: { ...entry.data, ...entry.pendingData } as Record<string, unknown> }))
        .filter(({ data }) => isCarousel(data) && data.review === "ready")
        .map((r) => ({ ...r, carousel: readCarousel(r.data) }))
        .sort((a, b) => Date.parse(b.entry.updatedAt) - Date.parse(a.entry.updatedAt));
      setItems(ready);
      const ids = [...new Set(ready.map((r) => r.carousel.slides[0]?.mediaId).filter((id): id is string => Boolean(id)))];
      if (ids.length) {
        const res = await fetch(`/api/admin/media/bulk?ids=${ids.join(",")}`);
        const found: MediaItem[] = (await res.json()).data ?? [];
        setMedia(Object.fromEntries(found.map((m) => [m.id, m])));
      }
    } catch {
      // Nothing to show is the same as nothing ready: the list stays hidden.
    }
  }, []);

  useEffect(() => {
    // Fetching on arrival: the list is the state.
    void load();
  }, [load]);

  const answer = async (slug: string, loadedUpdatedAt: string, data: Record<string, unknown>, done: string, live = false) => {
    setBusy(slug);
    try {
      const res = await fetch(`/api/admin/collections/posts/entries/${slug}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        // Staged, as the editor saves: a live carousel keeps its approved slides until the owner publishes.
        body: JSON.stringify({ data, stage: true, loadedUpdatedAt }),
      });
      const json = await res.json();
      if (res.status === 409) {
        dsToast.error(STALE_SAVE_MESSAGE);
        setAsking(null);
        await load();
        return;
      }
      if (!res.ok) throw new Error(json.error || res.statusText);
      if (live) dsToast.success(done, { action: { label: "Open the post", onClick: () => (window.location.href = `/admin/posts/${slug}`) } });
      else dsToast.success(done);
      setAsking(null);
      await load();
    } catch (error) {
      dsToast.error("Couldn't save your answer", { description: error instanceof Error ? error.message : undefined });
    } finally {
      setBusy(null);
    }
  };

  if (items.length === 0) return null;

  const sendBack = () => {
    if (!asking || !asking.text.trim()) return;
    const note = { text: asking.text.trim(), kind: asking.kind, at: new Date().toISOString() };
    void answer(asking.slug, asking.loaded, { review: "draft", reviewNote: note }, asking.kind === "change" ? "Sent back with your changes" : "Sent back as a no");
  };

  return (
    <section aria-label="Ready for you" className="flex flex-col gap-ds-8 px-ds-20 pb-ds-20">
      <div className="flex items-center gap-ds-8">
        <h2 className="text-p text-ds-fg">Ready for you</h2>
        <DsPill variant="highlight">{items.length}</DsPill>
      </div>
      <ul className="flex flex-col gap-ds-8">
        {items.map(({ entry, data, carousel }) => {
          const first = carousel.slides[0];
          const picture = first?.mediaId && media[first.mediaId] ? largestImageUrl(media[first.mediaId]) : undefined;
          const title = String(data.title || "Untitled carousel");
          const working = busy === entry.slug;
          return (
            <li key={entry.id} className="flex flex-col gap-ds-16 rounded-ds-control border border-ds-border p-ds-16 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-ds-16">
                <a href={`/admin/posts/${entry.slug}`} className="block size-16 shrink-0 overflow-hidden rounded-ds-control bg-ds-surface ds-focus" aria-label={`Open ${title}`}>
                  {picture ? (
                    <img src={picture} alt="" className="size-full object-cover" />
                  ) : (
                    <span className="line-clamp-4 block p-ds-4 text-caption text-ds-fg-muted">{first?.headline}</span>
                  )}
                </a>
                <div className="flex min-w-0 flex-col gap-ds-4">
                  <a href={`/admin/posts/${entry.slug}`} className="truncate text-p text-ds-fg ds-focus">
                    {title}
                  </a>
                  <p className="text-caption text-ds-fg-muted">
                    {carousel.slides.length} {carousel.slides.length === 1 ? "slide" : "slides"} · marked ready {formatChangedAt(entry.updatedAt)}
                  </p>
                </div>
              </div>
              <div className="flex gap-ds-8">
                <DsButton variant="primary" loading={working} disabled={busy !== null} onClick={() =>
                    entry.status === "published" && entry.pendingData
                      ? answer(entry.slug, entry.updatedAt, { review: "approved", reviewNote: null }, "Approved. Publish the changes to put them live", true)
                      : answer(entry.slug, entry.updatedAt, { review: "approved", reviewNote: null }, "Approved")
                  }>
                  Yes
                </DsButton>
                <DsButton disabled={busy !== null} onClick={() => setAsking({ slug: entry.slug, loaded: entry.updatedAt, kind: "change", text: "" })}>
                  Change
                </DsButton>
                <DsButton disabled={busy !== null} onClick={() => setAsking({ slug: entry.slug, loaded: entry.updatedAt, kind: "no", text: "" })}>
                  No
                </DsButton>
              </div>
            </li>
          );
        })}
      </ul>

      <DsDialog open={asking !== null} onOpenChange={(open) => !open && busy === null && setAsking(null)} title={asking?.kind === "no" ? "Why not?" : "What should change?"}>
        {asking && (
          <form
            className="flex flex-col gap-ds-20"
            onSubmit={(e) => {
              e.preventDefault();
              sendBack();
            }}
          >
            <DsField label="Note" description="Your agents read this, make the change and hand it back as ready.">
              <DsTextarea value={asking.text} onChange={(e) => setAsking({ ...asking, text: e.target.value })} maxLength={CAROUSEL_REVIEW_NOTE_MAX} rows={4} autoFocus />
            </DsField>
            <DsDialogActions>
              <DsButton type="submit" variant="primary" loading={busy !== null} disabled={!asking.text.trim()}>
                Send back
              </DsButton>
              <DsDialogCancel asChild>
                <DsButton disabled={busy !== null}>Cancel</DsButton>
              </DsDialogCancel>
            </DsDialogActions>
          </form>
        )}
      </DsDialog>
    </section>
  );
}

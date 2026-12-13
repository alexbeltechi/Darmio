import { getActor } from "@/lib/agent/actor";
import { getMediaByIds } from "@/lib/cms/media";
import { carouselWriteError, checkCarouselData, echoesStoredNote, isCarousel, readCarousel, sentSlideMediaIds } from "@/lib/cms/carousel";
import { listEntries, mergeStaged } from "@/lib/db/entries";
import type { Entry } from "@/lib/cms/types";

/**
 * The posts API's carousel checks, for a create (`existing` left out) or an
 * edit: a carousel's fields cleaned in `data` and `pendingData`, then the
 * rules in `carouselWriteError` against what the write would leave, with
 * each slide's picture looked up in the Library.
 */
export async function checkCarouselWrite(
  request: Request,
  collection: string,
  body: { data?: unknown; pendingData?: unknown; status?: string; stage?: unknown },
  existing?: Entry | null,
): Promise<{ data: Record<string, unknown> | undefined; pendingData: unknown } | { error: string; status: number }> {
  const wasCarousel = Boolean(existing) && isCarousel({ ...existing?.data, ...existing?.pendingData });
  const data = checkCarouselData(collection, body.data, wasCarousel);
  if ("error" in data) return { error: data.error, status: 400 };
  const pending =
    body.pendingData && typeof body.pendingData === "object" && !Array.isArray(body.pendingData)
      ? checkCarouselData(collection, body.pendingData, wasCarousel)
      : { data: undefined };
  if ("error" in pending) return { error: pending.error, status: 400 };
  if (collection !== "posts") return { data: data.data, pendingData: body.pendingData };

  // A create stores `data` only: pending data sent with it is never saved, so it can't vouch for anything.
  const sent = [data.data, existing ? pending.data : undefined].filter((d): d is Record<string, unknown> => Boolean(d));
  const ids = sentSlideMediaIds(sent);
  const found = ids.length ? await getMediaByIds(ids) : [];
  const images = Object.fromEntries(found.map((m) => [m.id, m.mime?.startsWith("image/") ? ("image" as const) : ("other" as const)]));
  const status = body.status ?? existing?.status;
  // As updateEntry decides it: `stage` on a published post that stays published writes into its unpublished changes.
  const staged = body.stage === true && existing?.status === "published" && status === "published";
  // An agent handing back the note it read isn't writing one: only a different note is refused.
  if (getActor(request) === "agent" && existing) {
    const stored = mergeStaged(existing.data as Record<string, unknown>, existing.pendingData as Record<string, unknown> | undefined).reviewNote;
    for (const d of sent) if ("reviewNote" in d && echoesStoredNote(d.reviewNote, stored)) delete d.reviewNote;
  }
  const failure = carouselWriteError({
    actor: getActor(request),
    before: existing ? ({ ...existing.data, ...existing.pendingData } as Record<string, unknown>) : undefined,
    live: existing ? (existing.data as Record<string, unknown>) : undefined,
    toLive: existing && !staged ? (data.data ?? {}) : undefined,
    sent,
    images,
  });
  if (failure) return failure;
  // A carousel is never cross-posted, so a carousel's write keeps no `crosspost`.
  const after = { ...existing?.data, ...existing?.pendingData, ...data.data, ...pending.data };
  const pendingOut = (pending.data ?? body.pendingData) as Record<string, unknown> | undefined;
  if (isCarousel(after)) return { data: withoutCrosspost(data.data), pendingData: withoutCrosspost(pendingOut) };
  return { data: data.data, pendingData: pendingOut };
}

function withoutCrosspost(d: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (!d || !("crosspost" in d)) return d;
  const rest = { ...d };
  delete rest.crosspost;
  return rest;
}

/**
 * An agent may not change an approved carousel's pictures behind the owner's
 * back, as replacing or deleting a Library file would (it follows the file
 * into every post). Returns the 403 to send when one of these files is a
 * slide of an approved carousel (live or not), else null. The owner may.
 */
export async function agentMediaChangeError(request: Request, mediaIds: string[]): Promise<{ error: string; status: number } | null> {
  if (getActor(request) !== "agent" || !mediaIds.length) return null;
  const { entries } = await listEntries("posts", { limit: 100000 });
  const using = entries.filter((e) =>
    [e.data, e.pendingData].some((d) => {
      const data = d as Record<string, unknown> | undefined;
      return data && isCarousel(data) && data.review === "approved" && readCarousel(data).slides.some((s) => s.mediaId && mediaIds.includes(s.mediaId));
    }),
  );
  if (!using.length) return null;
  const titles = using.map((e) => `"${String({ ...e.data, ...e.pendingData }.title || e.slug)}"`).join(", ");
  return {
    status: 403,
    error: `This picture is a slide of an approved carousel (${titles}). Only the owner changes an approved carousel: upload the new picture, set it on the slide with review "ready" (stage it if the carousel is live), and the owner approves it.`,
  };
}

import { getActor } from "@/lib/agent/actor";
import { getMediaByIds } from "@/lib/cms/media";
import { carouselWriteError, checkCarouselData, isCarousel, sentSlideMediaIds } from "@/lib/cms/carousel";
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
  const failure = carouselWriteError({
    actor: getActor(request),
    before: existing ? ({ ...existing.data, ...existing.pendingData } as Record<string, unknown>) : undefined,
    live: existing ? (existing.data as Record<string, unknown>) : undefined,
    toLive: existing && !staged ? (data.data ?? {}) : undefined,
    sent,
    status,
    images,
  });
  if (failure) return failure;
  return { data: data.data, pendingData: pending.data ?? body.pendingData };
}

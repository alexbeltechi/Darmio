import { test } from "node:test";
import assert from "node:assert/strict";
import { carouselIdsOf, carouselMayGoLive, showableCarousel, carouselWriteError, checkCarouselData, parseCarouselFields, readCarousel, readReviewNote, carouselSavePayload, echoesStoredNote } from "./carousel";

test("a carousel's slides get ids and keep their words", () => {
  const out = parseCarouselFields({ kind: "carousel", slides: [{ headline: "One", mediaId: "m1" }, { headline: "Two", line: "under" }] });
  assert.ok("fields" in out);
  if (!("fields" in out)) return;
  assert.equal(out.fields.slides?.length, 2);
  assert.ok(out.fields.slides?.every((s) => typeof s.id === "string" && s.id.length > 0));
  assert.equal(out.fields.slides?.[0].mediaId, "m1");
  assert.equal(out.fields.slides?.[1].line, "under");
});

test("an unknown review is rejected with the allowed values", () => {
  const out = parseCarouselFields({ review: "published" });
  assert.deepEqual(out, { error: "review must be one of: draft, ready, approved" });
});

test("an article passes the posts API untouched", () => {
  const data = { title: "Hello", content: [] };
  assert.deepEqual(checkCarouselData("posts", data), { data });
});

test("a stored carousel reads with what's missing filled in", () => {
  const c = readCarousel({ kind: "carousel", slides: [{ headline: "Hi" }], review: "nope" });
  assert.equal(c.review, "draft");
  assert.equal(c.caption, "");
  assert.equal(c.slides[0].headline, "Hi");
});

test("a carousel needs at least one slide, and a stored empty one opens on a blank slide", () => {
  assert.deepEqual(parseCarouselFields({ slides: [] }), { error: "A carousel needs at least one slide" });
  assert.equal(readCarousel({ kind: "carousel", slides: [] }).slides.length, 1);
});

test("an agent can't approve a carousel; the owner can", () => {
  const sent = [{ kind: "carousel", review: "approved", slides: [{ id: "a", headline: "Hi" }] }];
  assert.equal(carouselWriteError({ actor: "agent", sent, images: {} })?.status, 403);
  assert.equal(carouselWriteError({ actor: "user", sent, images: {} }), null);
  // Nor change one the owner already approved, unless it hands it back as ready.
  const before = { kind: "carousel", review: "approved" };
  assert.equal(carouselWriteError({ actor: "agent", before, sent: [{ caption: "x" }], images: {} })?.status, 403);
  assert.equal(carouselWriteError({ actor: "agent", before, sent: [{ review: "ready" }], images: {} }), null);
});

test("a carousel goes live only approved, and slides belong only to a carousel", () => {
  assert.equal(carouselMayGoLive({ kind: "carousel", review: "ready" }), false);
  assert.equal(carouselMayGoLive({ kind: "carousel", review: "approved" }), true);
  assert.equal(carouselMayGoLive({ title: "An article" }), true);
  assert.equal(carouselWriteError({ actor: "user", before: { title: "An article" }, sent: [{ slides: [] }], images: {} })?.status, 400);
  assert.equal(carouselWriteError({ actor: "user", before: { title: "An article" }, sent: [{ title: "x" }], images: {} }), null);
});

test("a slide's picture must be a Library image", () => {
  const sent = [{ kind: "carousel", slides: [{ id: "a", headline: "", mediaId: "m1" }] }];
  assert.match(carouselWriteError({ actor: "user", sent, images: {} })?.error ?? "", /isn't in the Library/);
  assert.match(carouselWriteError({ actor: "user", sent, images: { m1: "other" } })?.error ?? "", /isn't a picture/);
  assert.equal(carouselWriteError({ actor: "user", sent, images: { m1: "image" } }), null);
});

test("a caption over Instagram's limit is refused", () => {
  assert.ok("error" in parseCarouselFields({ caption: "x".repeat(2201) }));
});

test("an agent can't approve by hiding it behind pending data", () => {
  // Create: only data is stored, and it says approved.
  const create = [{ kind: "carousel", review: "approved", slides: [{ id: "a", headline: "x" }] }];
  assert.equal(carouselWriteError({ actor: "agent", sent: create, images: {} })?.status, 403);
  // Edit a draft: its pending data isn't kept apart, so data's approved would be stored.
  const before = { kind: "carousel", review: "ready" };
  const edit = [{ review: "approved" }, { review: "ready" }];
  assert.equal(carouselWriteError({ actor: "agent", before, sent: edit, images: {} })?.status, 403);
  // And the other way round.
  assert.equal(carouselWriteError({ actor: "agent", before, sent: [{ review: "ready" }, { review: "approved" }], images: {} })?.status, 403);
  // An approved carousel: handing it back as ready in pending data only isn't enough.
  const approved = { kind: "carousel", review: "approved" };
  assert.equal(carouselWriteError({ actor: "agent", before: approved, sent: [{ caption: "x" }, { review: "ready" }], images: {} })?.status, 403);
  assert.equal(carouselWriteError({ actor: "agent", before: approved, sent: [{ caption: "x", review: "ready" }, { review: "ready" }], images: {} }), null);
});

test("a Carousel block shows a carousel on the site only while it's live and approved", () => {
  const live = { status: "published", data: { kind: "carousel", review: "approved", slides: [] } };
  assert.ok(showableCarousel(live, false));
  assert.equal(showableCarousel({ ...live, status: "draft" }, false), null);
  assert.equal(showableCarousel({ ...live, data: { kind: "carousel", review: "ready" } }, false), null);
  assert.equal(showableCarousel({ ...live, data: { title: "An article" } }, false), null);
  // Staged changes waiting for a yes don't reach the site, but the preview shows them.
  const staged = { ...live, pendingData: { review: "ready", caption: "new" } };
  assert.equal(showableCarousel(staged, false)?.review, "approved");
  assert.equal(showableCarousel(staged, true)?.caption, "new");
  assert.ok(showableCarousel({ ...live, status: "draft", data: { kind: "carousel", review: "draft" } }, true));
});

test("a Private carousel is not embedded on the site, but the owner's preview still shows it", () => {
  const live = { status: "published", siteVisibility: "private", data: { kind: "carousel", review: "approved", slides: [] } };
  assert.equal(showableCarousel(live, false), null);
  assert.ok(showableCarousel(live, true));
  assert.ok(showableCarousel({ ...live, siteVisibility: "public" }, false));
  assert.ok(showableCarousel({ ...live, siteVisibility: "project" }, false));
});

test("what a publish would make live is gated: staged ready changes published are refused", () => {
  // publishEntry merges the staged changes into the live data, then updateEntry checks carouselMayGoLive on it.
  const live = { kind: "carousel", review: "approved" };
  assert.equal(carouselMayGoLive({ ...live, ...{ review: "ready" } }), false);
  assert.equal(carouselMayGoLive({ ...live, ...{ caption: "x" } }), true);
});

test("an approved live carousel can't be changed by an agent behind pending changes that say ready", () => {
  const live = { kind: "carousel", review: "approved", caption: "live" };
  const before = { ...live, review: "ready" }; // live with its unpublished changes over it
  // A direct write to the live data: refused unless it hands the live version back as ready.
  assert.equal(carouselWriteError({ actor: "agent", before, live, toLive: { caption: "x" }, sent: [{ caption: "x" }], images: {} })?.status, 403);
  assert.equal(carouselWriteError({ actor: "agent", before, live, toLive: { caption: "x", review: "ready" }, sent: [{ caption: "x", review: "ready" }], images: {} }), null);
  // A staged write goes to the unpublished changes, as before.
  assert.equal(carouselWriteError({ actor: "agent", before, live, sent: [{ caption: "x" }], images: {} }), null);
  // The owner may.
  assert.equal(carouselWriteError({ actor: "user", before, live, toLive: { caption: "x" }, sent: [{ caption: "x" }], images: {} }), null);
});

test("reviewNote: the owner writes it, an agent is refused", () => {
  const note = { text: "Shorter first line", kind: "change", at: "2026-12-10T00:00:00.000Z" };
  assert.deepEqual(parseCarouselFields({ reviewNote: note }), { fields: { reviewNote: note } });
  assert.ok("error" in parseCarouselFields({ reviewNote: { text: "", kind: "no", at: note.at } }));
  const base = { kind: "carousel", slides: [{ id: "a", headline: "x" }], review: "ready" };
  assert.equal(carouselWriteError({ actor: "agent", before: base, sent: [{ reviewNote: note }], images: {} })?.status, 403);
  assert.equal(carouselWriteError({ actor: "user", before: base, sent: [{ reviewNote: note }], images: {} }), null);
});

test("reviewNote: null clears it (owner), an agent may hand back the same note", () => {
  assert.deepEqual(parseCarouselFields({ reviewNote: null }), { fields: { reviewNote: null } });
  const note = { text: "Shorter", kind: "change", at: "2026-12-10T00:00:00.000Z" };
  assert.deepEqual(readReviewNote({ reviewNote: note }), note);
  assert.equal(readReviewNote({ reviewNote: null }), undefined);
  assert.equal(readCarousel({ kind: "carousel", slides: [], reviewNote: note }).reviewNote?.text, "Shorter");
  const base = { kind: "carousel", slides: [{ id: "a", headline: "x" }], review: "ready" };
  assert.equal(carouselWriteError({ actor: "agent", before: base, sent: [{ reviewNote: null }], images: {} })?.status, 403);
});

test("an agent can't slip past the checks by sending another kind in pending data", () => {
  // An approved, published carousel with pending changes; the exact payload: data {caption}, pendingData {kind: "article"}, no stage.
  const live = { kind: "carousel", review: "approved" };
  const before = { ...live, caption: "pending" };
  const sent = [{ caption: "x" }, { kind: "article" }];
  const out = carouselWriteError({ actor: "agent", before, live, toLive: { caption: "x" }, sent, images: {} });
  assert.equal(out?.status, 403);
  // Changing the kind alone is refused too, even when the carousel isn't approved.
  const ready = { kind: "carousel", review: "ready" };
  assert.equal(carouselWriteError({ actor: "agent", before: ready, live: ready, toLive: { kind: "article" }, sent: [{ kind: "article" }], images: {} })?.status, 403);
  // The owner may turn it into an article.
  assert.equal(carouselWriteError({ actor: "user", before: ready, live: ready, toLive: { kind: "article" }, sent: [{ kind: "article" }], images: {} }), null);
});

test("saving as approved clears the review note; other saves keep it", () => {
  const note = { text: "Shorter", kind: "change", at: "2026-12-10T00:00:00Z" };
  assert.equal((carouselSavePayload({ review: "approved", reviewNote: note }) as Record<string, unknown>).reviewNote, null);
  assert.equal("reviewNote" in carouselSavePayload({ review: "draft", reviewNote: note }), false);
  assert.equal("reviewNote" in carouselSavePayload({ review: "ready", reviewNote: note }), false);
});

test("an agent echoing the note it read isn't refused; a different note is", () => {
  const note = { text: "Shorter", kind: "change", at: "2026-12-10T00:00:00Z" };
  assert.equal(echoesStoredNote(null, undefined), true);
  assert.equal(echoesStoredNote(null, null), true);
  assert.equal(echoesStoredNote(null, note), false);
  assert.equal(echoesStoredNote({ ...note }, note), true);
  assert.equal(echoesStoredNote({ ...note, text: "Other" }, note), false);
});

test("a save that didn't change the review leaves it out, so a stale tab can't undo an approval", () => {
  const out = carouselSavePayload({ review: "ready", title: "T" }, false) as Record<string, unknown>;
  assert.equal("review" in out, false);
  assert.equal(out.title, "T");
  assert.equal("reviewNote" in out, false);
  assert.equal((carouselSavePayload({ review: "ready" }, true) as Record<string, unknown>).review, "ready");
});

test("an article's embedded carousels are its Carousel blocks' ids, once each", () => {
  const blocks = [{ type: "carousel", carouselId: "a" }, { type: "text" }, { type: "carousel", carouselId: "a" }, { type: "carousel", carouselId: "b" }, { type: "carousel" }];
  assert.deepEqual(carouselIdsOf(blocks), ["a", "b"]);
  assert.deepEqual(carouselIdsOf(undefined), []);
});

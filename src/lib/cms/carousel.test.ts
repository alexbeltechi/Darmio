import { test } from "node:test";
import assert from "node:assert/strict";
import { carouselWriteError, checkCarouselData, parseCarouselFields, readCarousel } from "./carousel";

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
  assert.equal(carouselWriteError({ actor: "agent", sent, status: "draft", images: {} })?.status, 403);
  assert.equal(carouselWriteError({ actor: "user", sent, status: "draft", images: {} }), null);
  // Nor change one the owner already approved, unless it hands it back as ready.
  const before = { kind: "carousel", review: "approved" };
  assert.equal(carouselWriteError({ actor: "agent", before, sent: [{ caption: "x" }], status: "draft", images: {} })?.status, 403);
  assert.equal(carouselWriteError({ actor: "agent", before, sent: [{ review: "ready" }], status: "draft", images: {} }), null);
});

test("a carousel isn't published, and slides belong only to a carousel", () => {
  assert.equal(carouselWriteError({ actor: "user", sent: [{ kind: "carousel" }], status: "published", images: {} })?.status, 400);
  assert.equal(carouselWriteError({ actor: "user", before: { title: "An article" }, sent: [{ slides: [] }], status: "draft", images: {} })?.status, 400);
  assert.equal(carouselWriteError({ actor: "user", before: { title: "An article" }, sent: [{ title: "x" }], status: "published", images: {} }), null);
});

test("a slide's picture must be a Library image", () => {
  const sent = [{ kind: "carousel", slides: [{ id: "a", headline: "", mediaId: "m1" }] }];
  assert.match(carouselWriteError({ actor: "user", sent, status: "draft", images: {} })?.error ?? "", /isn't in the Library/);
  assert.match(carouselWriteError({ actor: "user", sent, status: "draft", images: { m1: "other" } })?.error ?? "", /isn't a picture/);
  assert.equal(carouselWriteError({ actor: "user", sent, status: "draft", images: { m1: "image" } }), null);
});

test("a caption over Instagram's limit is refused", () => {
  assert.ok("error" in parseCarouselFields({ caption: "x".repeat(2201) }));
});

test("an agent can't approve by hiding it behind pending data", () => {
  // Create: only data is stored, and it says approved.
  const create = [{ kind: "carousel", review: "approved", slides: [{ id: "a", headline: "x" }] }];
  assert.equal(carouselWriteError({ actor: "agent", sent: create, status: "draft", images: {} })?.status, 403);
  // Edit a draft: its pending data isn't kept apart, so data's approved would be stored.
  const before = { kind: "carousel", review: "ready" };
  const edit = [{ review: "approved" }, { review: "ready" }];
  assert.equal(carouselWriteError({ actor: "agent", before, sent: edit, status: "draft", images: {} })?.status, 403);
  // And the other way round.
  assert.equal(carouselWriteError({ actor: "agent", before, sent: [{ review: "ready" }, { review: "approved" }], status: "draft", images: {} })?.status, 403);
  // An approved carousel: handing it back as ready in pending data only isn't enough.
  const approved = { kind: "carousel", review: "approved" };
  assert.equal(carouselWriteError({ actor: "agent", before: approved, sent: [{ caption: "x" }, { review: "ready" }], status: "draft", images: {} })?.status, 403);
  assert.equal(carouselWriteError({ actor: "agent", before: approved, sent: [{ caption: "x", review: "ready" }, { review: "ready" }], status: "draft", images: {} }), null);
});

test("an approved live carousel can't be changed by an agent behind pending changes that say ready", () => {
  const live = { kind: "carousel", review: "approved", caption: "live" };
  const before = { ...live, review: "ready" }; // live with its unpublished changes over it
  // A direct write to the live data: refused unless it hands the live version back as ready.
  assert.equal(carouselWriteError({ actor: "agent", before, live, toLive: { caption: "x" }, sent: [{ caption: "x" }], status: "draft", images: {} })?.status, 403);
  assert.equal(carouselWriteError({ actor: "agent", before, live, toLive: { caption: "x", review: "ready" }, sent: [{ caption: "x", review: "ready" }], status: "draft", images: {} }), null);
  // A staged write goes to the unpublished changes, as before.
  assert.equal(carouselWriteError({ actor: "agent", before, live, sent: [{ caption: "x" }], status: "draft", images: {} }), null);
  // The owner may.
  assert.equal(carouselWriteError({ actor: "user", before, live, toLive: { caption: "x" }, sent: [{ caption: "x" }], status: "draft", images: {} }), null);
});

test("an agent can't slip past the checks by sending another kind in pending data", () => {
  // An approved, published carousel with pending changes; the exact payload: data {caption}, pendingData {kind: "article"}, no stage.
  const live = { kind: "carousel", review: "approved" };
  const before = { ...live, caption: "pending" };
  const sent = [{ caption: "x" }, { kind: "article" }];
  const out = carouselWriteError({ actor: "agent", before, live, toLive: { caption: "x" }, sent, status: "published", images: {} });
  assert.equal(out?.status, 403);
  // Changing the kind alone is refused too, even when the carousel isn't approved.
  const ready = { kind: "carousel", review: "ready" };
  assert.equal(carouselWriteError({ actor: "agent", before: ready, live: ready, toLive: { kind: "article" }, sent: [{ kind: "article" }], status: "draft", images: {} })?.status, 403);
  // The owner may turn it into an article.
  assert.equal(carouselWriteError({ actor: "user", before: ready, live: ready, toLive: { kind: "article" }, sent: [{ kind: "article" }], status: "draft", images: {} }), null);
});

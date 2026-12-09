import { test } from "node:test";
import assert from "node:assert/strict";
import { checkCarouselData, parseCarouselFields, readCarousel } from "./carousel";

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

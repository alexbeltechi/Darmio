import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { firstOfEachSlug, publicEntry } from "./entries";
import { foreignCarouselsByDb, rememberForeignCarousels } from "./foreign-media";
import type { Entry } from "../cms/types";

describe("slugs on the public site", () => {
  it("keeps the shown project's slug and the first of the others", () => {
    const posts = firstOfEachSlug([[{ slug: "a", from: 1 }, { slug: "b", from: 1 }], [{ slug: "a", from: 2 }, { slug: "c", from: 2 }]], new Set(["b"]));
    assert.deepEqual(posts.map((p) => `${p.slug}${p.from}`), ["a1", "c2"]);
  });
});

describe("an entry in public JSON", () => {
  it("drops provenance, notes, old slugs and unpublished edits", () => {
    const entry = {
      id: "1", slug: "x", collection: "posts", status: "published", data: { title: "T" },
      source: { origin: "web" }, metadata: { a: 1 }, external: { b: 1 }, previousSlugs: ["y"], pendingData: { title: "U" },
    } as unknown as Entry;
    const out = publicEntry(entry) as Record<string, unknown>;
    for (const key of ["source", "metadata", "external", "previousSlugs", "pendingData"]) assert.ok(!(key in out), key);
    assert.equal(out.slug, "x");
    assert.deepEqual(out.data, { title: "T" });
  });

  it("drops a carousel's private review note and keeps the rest of its data", () => {
    const entry = {
      id: "2", slug: "c", collection: "posts", status: "published",
      data: { kind: "carousel", review: "approved", caption: "hi", reviewNote: "too long, redo" },
    } as unknown as Entry;
    const out = publicEntry(entry);
    assert.ok(!("reviewNote" in out.data));
    assert.equal(out.data.caption, "hi");
    assert.equal((entry.data as Record<string, unknown>).reviewNote, "too long, redo");
  });
});

describe("carousels embedded in a post from another project", () => {
  it("are looked up in the project the post came from, and only those remembered", () => {
    rememberForeignCarousels(["c1", "c2"], "other-db");
    const byDb = foreignCarouselsByDb(["c1", "c2", "never-seen"]);
    assert.deepEqual([...byDb], [["other-db", ["c1", "c2"]]]);
    assert.equal(foreignCarouselsByDb(["never-seen"]).size, 0);
  });
});

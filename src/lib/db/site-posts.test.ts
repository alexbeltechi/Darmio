import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { firstOfEachSlug, publicEntry } from "./entries";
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
});

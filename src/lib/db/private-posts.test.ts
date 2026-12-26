import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

/**
 * A private post is in no public response. The real public reads and content
 * API routes run against an in-memory stand-in for MongoDB: no database.
 */
type Doc = Record<string, unknown>;

const post = (slug: string, more: Doc = {}): Doc => ({
  id: slug,
  slug,
  collection: "posts",
  status: "published",
  data: { title: slug },
  createdAt: "2026-01-01T00:00:00.000Z",
  ...more,
});

const entries: Doc[] = [
  post("open", { source: { origin: "web" }, metadata: { note: "mine" } }),
  post("secret", { siteVisibility: "private" }),
];

const writes: Doc[] = [];

const matches = (doc: Doc, filter: Doc) =>
  Object.entries(filter).every(([key, want]) =>
    want && typeof want === "object" && "$ne" in want ? doc[key] !== (want as Doc).$ne : doc[key] === want
  );

function cursor(docs: Doc[]) {
  const self = { sort: () => self, skip: () => self, limit: () => self, toArray: async () => docs };
  return self;
}

const collection = (name: string) => {
  const docs = () => (name === "entries" ? entries : []);
  return {
    find: (filter: Doc = {}) => cursor(docs().filter((d) => matches(d, filter))),
    findOne: async (filter: Doc) => docs().find((d) => matches(d, filter)) ?? null,
    countDocuments: async (filter: Doc) => docs().filter((d) => matches(d, filter)).length,
    // Records the write without applying it, so the posts above stay as they are.
    updateOne: async (_filter: Doc, update: Doc) => void writes.push(update),
  };
};

before(() => {
  Object.assign(process.env, { NODE_ENV: "development", MONGODB_URI: "mongodb://stand-in.invalid/test" });
  Object.assign(global, { _mongoClientPromise: Promise.resolve({ db: () => ({ collection }) }) });
});

const request = new Request("http://localhost/api/content/posts");

describe("a private post", () => {
  it("is not in the site's published posts", async () => {
    const { getPublishedEntries } = await import("./entries");
    for (const name of ["posts", undefined]) {
      assert.deepEqual((await getPublishedEntries(name)).map((e) => e.slug), ["open"]);
    }
  });

  it("has no public post page", async () => {
    const { getSiteEntry } = await import("./entries");
    assert.equal(await getSiteEntry("posts", "secret"), null);
    assert.equal((await getSiteEntry("posts", "open"))?.slug, "open");
  });

  it("is not in the content API's list or its count", async () => {
    const { GET } = await import("../../app/api/content/[collection]/route");
    const body = await (await GET(request, { params: Promise.resolve({ collection: "posts" }) })).json();
    assert.deepEqual(body.data.map((e: Doc) => e.slug), ["open"]);
    assert.equal(body.total, 1);
    assert.ok(!("source" in body.data[0]) && !("metadata" in body.data[0]));
  });

  it("is a 404 from the content API", async () => {
    const { GET } = await import("../../app/api/content/[collection]/[slug]/route");
    const get = (slug: string) => GET(request, { params: Promise.resolve({ collection: "posts", slug }) });
    assert.equal((await get("secret")).status, 404);
    assert.equal((await get("open")).status, 200);
  });
});

describe("changing only a post's visibility", () => {
  it("writes nothing of the content or the unpublished edits", async () => {
    const { updateEntry } = await import("./entries");
    for (const siteVisibility of ["private", "public"]) {
      writes.length = 0;
      // As the API route calls it: every field named, the ones not sent undefined.
      await updateEntry("posts", "open", { siteVisibility, data: undefined, pendingData: undefined, status: undefined, stage: false });
      assert.equal(writes.length, 1);
      const { $set, $unset = {} } = writes[0] as { $set: Doc; $unset?: Doc };
      const touched = [...Object.keys($set), ...Object.keys($unset)].sort();
      assert.deepEqual(touched, ["siteVisibility", "updatedAt"]);
    }
  });
});

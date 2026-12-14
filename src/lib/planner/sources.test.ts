import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import { parsePlan, planCurrent, planProgress, type PlanReading, type ProjectPlan } from "@/lib/cms/planner";
import { kitSubscriberCount } from "@/lib/newsletter/kit";
import { projectKitKey, READING_TTL_MS, withReadings, type SourceReader } from "./sources";

const realFetch = globalThis.fetch;
const NOW = new Date("2026-12-14T09:30:00.000Z");
const FAKE_KEY = "kit_test_not_a_real_key";
const CONNECTION = "darmio-home@2026-12-01T00:00:00.000Z";
const list: ProjectPlan = { milestone: "100 on the list", current: 12, target: 100, source: { from: "kit" } };

/** Kit answering with a total, as its v4 list endpoints do with include_total_count. */
function fakeKit(total: number, seen: string[] = []) {
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    seen.push(`${init?.method ?? "GET"} ${url}`);
    return new Response(JSON.stringify({ subscribers: [], pagination: { has_next_page: true, total_count: total } }), { status: 200 });
  }) as typeof fetch;
}

function reader(overrides: Partial<SourceReader> = {}): SourceReader & { saved: [string, PlanReading | null][] } {
  const saved: [string, PlanReading | null][] = [];
  return {
    saved,
    kitKey: async () => ({ apiKey: FAKE_KEY, connection: CONNECTION }),
    kitCount: kitSubscriberCount,
    save: async (slug, reading) => void saved.push([slug, reading]),
    now: () => NOW,
    ...overrides,
  };
}

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("a milestone's number from Kit", () => {
  it("shows Kit's count and the time it was read", async () => {
    const seen: string[] = [];
    fakeKit(47, seen);
    const r = reader();
    const [project] = await withReadings([{ slug: "home", plan: list }], r);
    assert.equal(planCurrent(project.plan), 47);
    assert.deepEqual(planProgress(project.plan), { value: 47, max: 100 });
    assert.equal(project.plan?.reading?.readAt, NOW.toISOString());
    assert.deepEqual(r.saved, [["home", { value: 47, readAt: NOW.toISOString(), key: "kit", connection: CONNECTION }]]);
    assert.equal(seen.length, 1);
    assert.match(seen[0], /^GET https:\/\/api\.kit\.com\/v4\/subscribers\?.*include_total_count=true/);
  });

  it("counts one tag when the source names it", async () => {
    const seen: string[] = [];
    fakeKit(9, seen);
    const plan = { ...list, source: { from: "kit" as const, tag: { id: 42, name: "home" } } };
    const [project] = await withReadings([{ slug: "home", plan }], reader());
    assert.equal(planCurrent(project.plan), 9);
    assert.match(seen[0], /\/v4\/tags\/42\/subscribers\?/);
  });

  it("falls back to the hand number when Kit isn't connected", async () => {
    globalThis.fetch = (async () => assert.fail("Kit shouldn't be called without a key")) as typeof fetch;
    const [project] = await withReadings([{ slug: "home", plan: list }], reader({ kitKey: async () => null }));
    assert.equal(planCurrent(project.plan), 12);
    assert.equal(project.plan?.reading, undefined);
  });

  it("falls back to the hand number when Kit fails, and tells who marks it", async () => {
    globalThis.fetch = (async () => new Response("down", { status: 500 })) as typeof fetch;
    const failures: unknown[] = [];
    const stale = { ...list, reading: { value: 30, readAt: "2026-12-13T09:00:00.000Z", key: "kit" } };
    const r = reader({ failed: async (_slug, error) => void failures.push(error) });
    const original = console.error;
    console.error = () => {};
    try {
      const [project] = await withReadings([{ slug: "home", plan: stale }], r);
      assert.equal(planCurrent(project.plan), 12);
      assert.equal(failures.length, 1);
      assert.deepEqual(r.saved, [["home", null]]);
    } finally {
      console.error = original;
    }
  });

  it("keeps a fresh reading without asking Kit, and reads an old one again", async () => {
    const fresh = { ...list, reading: { value: 30, readAt: new Date(NOW.getTime() - 60_000).toISOString(), key: "kit", connection: CONNECTION } };
    globalThis.fetch = (async () => assert.fail("a fresh reading isn't read again")) as typeof fetch;
    const [kept] = await withReadings([{ slug: "home", plan: fresh }], reader());
    assert.equal(planCurrent(kept.plan), 30);

    fakeKit(31);
    const old = { ...fresh, reading: { ...fresh.reading, readAt: new Date(NOW.getTime() - READING_TTL_MS - 1).toISOString() } };
    const [read] = await withReadings([{ slug: "home", plan: old }], reader());
    assert.equal(planCurrent(read.plan), 31);
  });

  it("reads a source once for every project that shares it, and leaves hand numbers alone", async () => {
    const seen: string[] = [];
    fakeKit(5, seen);
    const projects = await withReadings(
      [{ slug: "a", plan: list }, { slug: "b", plan: list }, { slug: "c", plan: { milestone: "3 bikes", current: 1, target: 3 } }],
      reader()
    );
    assert.equal(seen.length, 1);
    assert.deepEqual(projects.map((p) => planCurrent(p.plan)), [5, 5, 1]);
  });

  it("shows the hand number at once when Kit is disconnected, even with a fresh reading", async () => {
    globalThis.fetch = (async () => assert.fail("Kit shouldn't be called without a key")) as typeof fetch;
    const fresh = { ...list, reading: { value: 47, readAt: new Date(NOW.getTime() - 60_000).toISOString(), key: "kit", connection: CONNECTION } };
    const r = reader({ kitKey: async () => null });
    const [project] = await withReadings([{ slug: "home", plan: fresh }], r);
    assert.equal(planCurrent(project.plan), 12);
    assert.deepEqual(r.saved, [["home", null]]);
  });

  it("counts each project with its own Kit key, never another's", async () => {
    const asked: string[] = [];
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      const key = new Headers(init?.headers).get("X-Kit-Api-Key") ?? "";
      asked.push(key);
      const total = key === "kit_test_key_a" ? 47 : 3;
      return new Response(JSON.stringify({ subscribers: [], pagination: { total_count: total } }), { status: 200 });
    }) as typeof fetch;
    const keys: Record<string, { apiKey: string; connection: string }> = {
      a: { apiKey: "kit_test_key_a", connection: "darmio-a@1" },
      b: { apiKey: "kit_test_key_b", connection: "darmio-b@1" },
    };
    // b holds a fresh reading taken with a's connection: it isn't reused.
    const borrowed = { ...list, reading: { value: 47, readAt: NOW.toISOString(), key: "kit", connection: "darmio-a@1" } };
    const r = reader({ kitKey: async (slug) => keys[slug] ?? null });
    const [a, b] = await withReadings([{ slug: "a", plan: list }, { slug: "b", plan: borrowed }], r);
    assert.equal(planCurrent(a.plan), 47);
    assert.equal(planCurrent(b.plan), 3);
    assert.deepEqual(asked.sort(), ["kit_test_key_a", "kit_test_key_b"]);
    assert.deepEqual(
      r.saved.map(([slug, reading]) => [slug, reading?.value, reading?.connection]).sort(),
      [["a", 47, "darmio-a@1"], ["b", 3, "darmio-b@1"]]
    );
  });

  it("doesn't count a reading taken for another source", () => {
    const plan = { ...list, source: { from: "kit" as const, tag: { id: 1, name: "x" } }, reading: { value: 99, readAt: NOW.toISOString(), key: "kit" } };
    assert.equal(planCurrent(plan), 12);
  });
});

describe("parsePlan's source", () => {
  it("keeps a source and drops a reading the admin sent", () => {
    assert.deepEqual(parsePlan({ milestone: "x", source: { from: "kit", tag: { id: 3, name: " news " } }, reading: { value: 1 } }), {
      milestone: "x",
      source: { from: "kit", tag: { id: 3, name: "news" } },
    });
  });
  it("refuses a source it doesn't know", () => {
    assert.throws(() => parsePlan({ source: { from: "stripe" } }), /kit/);
  });
});

describe("projectKitKey", () => {
  const projects = [
    { slug: "a", dbName: "darmio" },
    { slug: "b", dbName: "darmio-b" },
  ];
  const keyIn = async (dbName: string) => (dbName === "darmio-none" ? null : { apiKey: `kit_test_key_${dbName}`, connection: `${dbName}@1` });

  it("finds the edited project's own Kit, not the open one's", async () => {
    assert.deepEqual(await projectKitKey(projects, "b", keyIn), { apiKey: "kit_test_key_darmio-b", connection: "darmio-b@1" });
    assert.deepEqual(await projectKitKey(projects, "a", keyIn), { apiKey: "kit_test_key_darmio", connection: "darmio@1" });
  });
  it("has none for a project that isn't there or has no Kit", async () => {
    assert.equal(await projectKitKey(projects, "gone", keyIn), null);
    assert.equal(await projectKitKey([{ slug: "c", dbName: "darmio-none" }], "c", keyIn), null);
  });
});

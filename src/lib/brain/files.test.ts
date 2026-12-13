import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { BRAIN_FILES, brainEditUrl, clearBrainFileCache, readBrainFile } from "./files";

const config = { repo: "me/brain", token: "t" };
const realFetch = globalThis.fetch;
let calls: string[] = [];

function mock(status: number, body: unknown) {
  globalThis.fetch = (async (url: string) => {
    calls.push(String(url));
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
}

beforeEach(() => {
  calls = [];
  clearBrainFileCache();
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("readBrainFile", () => {
  it("decodes base64 content, wrapped lines and UTF-8 included", async () => {
    const b64 = Buffer.from("# Vision\n\ncafé", "utf8").toString("base64");
    mock(200, { type: "file", encoding: "base64", content: `${b64.slice(0, 8)}\n${b64.slice(8)}\n` });
    assert.deepEqual(await readBrainFile(config, "vision.md"), { state: "ok", content: "# Vision\n\ncafé" });
    assert.equal(calls[0], "https://api.github.com/repos/me/brain/contents/vision.md");
  });

  it("says missing for a 404", async () => {
    mock(404, { message: "Not Found" });
    assert.deepEqual(await readBrainFile(config, "bets.md"), { state: "missing" });
  });

  it("says denied for 401 and 403, and does not cache it", async () => {
    mock(401, {});
    assert.deepEqual(await readBrainFile(config, "bets.md"), { state: "denied" });
    mock(403, {});
    assert.deepEqual(await readBrainFile(config, "bets.md"), { state: "denied" });
    assert.equal(calls.length, 2);
  });

  it("reports other failures as an error", async () => {
    mock(500, {});
    assert.equal((await readBrainFile(config, "bets.md")).state, "error");
  });

  it("reuses a read for a while", async () => {
    mock(200, { type: "file", encoding: "base64", content: Buffer.from("x").toString("base64") });
    await readBrainFile(config, "me/voice.md");
    await readBrainFile(config, "me/voice.md");
    assert.equal(calls.length, 1);
  });
});

describe("BRAIN_FILES", () => {
  it("lists four files and builds an edit link", () => {
    assert.equal(BRAIN_FILES.length, 4);
    assert.equal(brainEditUrl("me/brain", "me/values.md"), "https://github.com/me/brain/edit/HEAD/me/values.md");
  });
});

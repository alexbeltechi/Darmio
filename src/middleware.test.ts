import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";

import { PROJECT_HEADER } from "@/lib/cms/projects";
import { config, middleware } from "./middleware";

const TOKEN = "invented-agent-token-for-tests-only-0000";
process.env.CMS_AGENT_TOKEN = TOKEN;

const PUBLIC_PATHS = ["/", "/a-category", "/post/a-post", "/api/content/posts", "/api/content/posts/a-post", "/api/auth/session", "/admin/login"];

/** The project header the route gets, after the middleware has had the request. */
async function projectSeen(path: string, headers: Record<string, string>) {
  const request = new NextRequest(`http://site.test${path}`, { headers });
  const response = await middleware(request);
  // Next lists the headers it passes on when the middleware replaces them; with no list, the client's go through.
  const passed = response.headers.get("x-middleware-override-headers");
  if (passed === null) return request.headers.get(PROJECT_HEADER);
  return response.headers.get(`x-middleware-request-${PROJECT_HEADER}`);
}

describe("project header on public routes", () => {
  it("runs the middleware on them", () => {
    for (const url of PUBLIC_PATHS) assert.ok(unstable_doesMiddlewareMatch({ config, url }), url);
  });

  it("ignores a visitor's", async () => {
    for (const path of PUBLIC_PATHS) {
      assert.equal(await projectSeen(path, { [PROJECT_HEADER]: "other" }), null, path);
      assert.equal(await projectSeen(path, { [PROJECT_HEADER]: "other", authorization: "Bearer wrong" }), null, path);
    }
  });

  it("keeps an agent's", async () => {
    for (const path of [...PUBLIC_PATHS, "/api/admin/agent"]) {
      assert.equal(await projectSeen(path, { [PROJECT_HEADER]: "other", authorization: `Bearer ${TOKEN}` }), "other", path);
    }
  });
});

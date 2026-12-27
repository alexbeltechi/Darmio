import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { encode } from "next-auth/jwt";
import { NextRequest } from "next/server";

import { PROJECT_COOKIE, PROJECT_HEADER } from "@/lib/cms/projects";
import { middleware } from "./middleware";

const SECRET = "invented-session-secret-for-tests-only-00";
const TOKEN = "invented-agent-token-for-tests-only-0000";
process.env.NEXTAUTH_SECRET = SECRET;
process.env.CMS_AGENT_TOKEN = TOKEN;

const PATHS = ["/parabola", "/parabola/theme"];
const PICKED = `${PROJECT_COOKIE}=other`;

/** The project header the page gets, after the middleware has had the request. */
async function projectSeen(path: string, headers: Record<string, string>) {
  const response = await middleware(new NextRequest(`http://site.test${path}`, { headers }));
  assert.ok(response.headers.get("x-middleware-override-headers") !== null, "request headers are replaced");
  return response.headers.get(`x-middleware-request-${PROJECT_HEADER}`);
}

describe("picked project on /parabola", () => {
  it("ignores a visitor's cookie", async () => {
    for (const path of PATHS) {
      assert.equal(await projectSeen(path, { cookie: PICKED }), null, path);
      assert.equal(await projectSeen(path, { cookie: `${PICKED}; next-auth.session-token=made-up` }), null, path);
      assert.equal(await projectSeen(path, { cookie: PICKED, [PROJECT_HEADER]: "other" }), null, path);
    }
  });

  it("honours a signed-in user's cookie", async () => {
    const session = await encode({ token: { sub: "user-1" }, secret: SECRET });
    for (const path of PATHS) {
      assert.equal(await projectSeen(path, { cookie: `${PICKED}; next-auth.session-token=${session}` }), "other", path);
    }
  });

  it("honours an agent's cookie", async () => {
    for (const path of PATHS) {
      assert.equal(await projectSeen(path, { cookie: PICKED, authorization: `Bearer ${TOKEN}` }), "other", path);
    }
  });
});

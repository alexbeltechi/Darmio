/**
 * Next.js Middleware
 *
 * Protects admin routes with NextAuth session check.
 * Unauthenticated users are redirected to login.
 */

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { PROJECT_COOKIE, PROJECT_HEADER } from "@/lib/cms/projects";
import { ACTOR_HEADER, PROOF_HEADER, USER_HEADER, proofSecret, signActor } from "@/lib/api/request-proof";

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Bearer-token auth for non-browser clients (ingest scripts, agents).
 * Only valid on the JSON API — never on the /admin UI.
 */
function hasValidAgentToken(request: NextRequest): boolean {
  const expected = process.env.CMS_AGENT_TOKEN;
  if (!expected || expected.length < 32) return false;

  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return false;

  return constantTimeEquals(header.slice(7), expected);
}

/**
 * A request's headers with everything only this middleware may say removed.
 * Every pass-through starts from this, so a client can never claim to be
 * the admin or an agent, or to have picked a project. (The pages and APIs
 * behind it also check the proof `forward` adds, so a request that never
 * reaches this middleware, like a visitor's to the site, can't fake it either.)
 */
function cleanHeaders(request: NextRequest): Headers {
  const headers = new Headers(request.headers);
  for (const name of [ACTOR_HEADER, USER_HEADER, PROOF_HEADER, PROJECT_HEADER]) headers.delete(name);
  return headers;
}

/**
 * Pass the request on, saying who made it: `x-cms-actor` is "agent" or "user"
 * and `x-cms-user-id` the signed-in person's id, with a signed proof of both
 * and of the project asked for.
 */
async function forward(request: NextRequest, actor: "agent" | "user", userId?: string) {
  const headers = cleanHeaders(request);
  headers.set(ACTOR_HEADER, actor);
  if (userId) headers.set(USER_HEADER, userId);
  // Which project: a person's from the switcher's cookie; an agent names it
  // in the header itself (no header means the first project).
  const project = actor === "user" ? request.cookies.get(PROJECT_COOKIE)?.value : request.headers.get(PROJECT_HEADER);
  if (project) headers.set(PROJECT_HEADER, project);
  const secret = proofSecret();
  if (secret) headers.set(PROOF_HEADER, await signActor(secret, actor, project ?? ""));
  return NextResponse.next({ request: { headers } });
}

/** Pass the request on as nobody: no project asked for, nothing claimed. */
function asVisitor(request: NextRequest) {
  return NextResponse.next({ request: { headers: cleanHeaders(request) } });
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Previews of unpublished work (the page itself answers 404 without a
  // session): a signed-in owner sees the project they picked, anyone else is a visitor.
  // /parabola is open to anyone, but a signed-in person gets the themes of
  // the project they picked, so what it publishes is what it shows.
  const isPreview = /^\/post\/[^/]+\/preview$/.test(pathname) || /^\/[^/]+\/preview$/.test(pathname);
  if (isPreview || pathname === "/parabola" || pathname.startsWith("/parabola/")) {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    if (!token) return asVisitor(request);
    return forward(request, "user", typeof token.id === "string" ? token.id : token.sub);
  }

  // Always allow these routes without authentication
  if (
    pathname === "/admin/login" ||
    pathname === "/admin/setup" ||
    pathname === "/admin/reset" ||
    pathname.startsWith("/api/auth")
  ) {
    return asVisitor(request);
  }

  if (pathname.startsWith("/api/admin/") && hasValidAgentToken(request)) {
    return forward(request, "agent");
  }

  const token = await getToken({ 
    req: request,
    secret: process.env.NEXTAUTH_SECRET,
  });
  
  if (!token) {
    if (pathname.startsWith("/api/admin/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const loginUrl = new URL("/admin/login", request.url);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return forward(request, "user", typeof token.id === "string" ? token.id : token.sub);
}

// The admin and its API, the previews, and /parabola. The site itself is not
// here: it needs no middleware, and what a visitor sends is ignored because
// the server believes only a request this middleware signed (request-proof.ts).
export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*", "/post/:slug/preview", "/:category/preview", "/parabola", "/parabola/:path*"],
};

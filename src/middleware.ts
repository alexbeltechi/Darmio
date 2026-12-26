/**
 * Next.js Middleware
 *
 * Protects admin routes with NextAuth session check.
 * Unauthenticated users are redirected to login.
 * Also runs on public routes, to drop a project header a visitor sends.
 */

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { PROJECT_COOKIE, PROJECT_HEADER } from "@/lib/cms/projects";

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
 * Pass the request on, saying who made it: `x-cms-actor` is "agent" or "user"
 * and `x-cms-user-id` the signed-in person's id (neither taken from the client).
 */
function forward(request: NextRequest, actor: "agent" | "user", userId?: string) {
  const headers = new Headers(request.headers);
  headers.set("x-cms-actor", actor);
  headers.delete("x-cms-user-id");
  if (userId) headers.set("x-cms-user-id", userId);
  // Which project: a person's from the switcher's cookie; an agent names it
  // in the header itself (no header means the first project).
  if (actor === "user") withPickedProject(request, headers);
  return NextResponse.next({ request: { headers } });
}

/**
 * Pass on a request that needs no sign-in. Only an agent may name a project in
 * the header: from anyone else it would read another project's content.
 */
function forwardPublic(request: NextRequest) {
  const headers = new Headers(request.headers);
  if (!hasValidAgentToken(request)) headers.delete(PROJECT_HEADER);
  return NextResponse.next({ request: { headers } });
}

/** The project the switcher picked (its cookie), for the request's header; none means the first. */
function withPickedProject(request: NextRequest, headers: Headers) {
  headers.delete(PROJECT_HEADER);
  const project = request.cookies.get(PROJECT_COOKIE)?.value;
  if (project) headers.set(PROJECT_HEADER, project);
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // /parabola is open to anyone, but makes the themes of the project the
  // admin has picked, so what it publishes is what it shows.
  if (pathname === "/parabola" || pathname.startsWith("/parabola/")) {
    const headers = new Headers(request.headers);
    withPickedProject(request, headers);
    return NextResponse.next({ request: { headers } });
  }

  // Any casing counts as the admin, so no spelling of it skips the check.
  const path = pathname.toLowerCase();
  const isAdmin = path === "/admin" || path.startsWith("/admin/") || path.startsWith("/api/admin/");

  // Always allow these routes without authentication
  if (
    !isAdmin ||
    pathname === "/admin/login" ||
    pathname === "/admin/setup" ||
    pathname === "/admin/reset"
  ) {
    return forwardPublic(request);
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

// Every route that can read a project; only Next's own files are left out.
export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};

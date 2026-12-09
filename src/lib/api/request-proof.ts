/**
 * Proof that a request's "who" headers came from the middleware. Anyone can
 * send `x-cms-actor` or a project header to a page the middleware never sees,
 * so the middleware signs what it sets and the server believes only a signed
 * request. Uses Web Crypto, so it runs in the middleware and in Node alike.
 */
export const ACTOR_HEADER = "x-cms-actor";
export const USER_HEADER = "x-cms-user-id";
export const PROOF_HEADER = "x-cms-proof";

/** The key the proof is signed with: the install's own secret. None means nobody is trusted. */
export function proofSecret(): string | null {
  return process.env.NEXTAUTH_SECRET || process.env.CMS_AGENT_TOKEN || null;
}

async function hmac(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The proof for who is asking and which project they picked ("" for none). */
export function signActor(secret: string, actor: string, project: string): Promise<string> {
  return hmac(secret, `${actor}\n${project}`);
}

/** Whether these headers carry a proof the middleware made. */
export async function verifyActor(headers: Headers): Promise<{ actor: string; project: string | null } | null> {
  const secret = proofSecret();
  const actor = headers.get(ACTOR_HEADER);
  const proof = headers.get(PROOF_HEADER);
  if (!secret || !actor || !proof) return null;
  const project = headers.get("x-darmio-project") ?? "";
  const expected = await signActor(secret, actor, project);
  if (expected.length !== proof.length) return null;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ proof.charCodeAt(i);
  return diff === 0 ? { actor, project: project || null } : null;
}

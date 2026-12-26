/**
 * Whether the public site shows a published post. Stored on the entry as
 * `siteVisibility`, only when it's "private": absent means public. (The older
 * `visibility` field on every entry says nothing: it was always "public".)
 */
export const POST_VISIBILITIES = ["public", "private"] as const;
export type PostVisibility = (typeof POST_VISIBILITIES)[number];
export const POST_VISIBILITY_LABELS: Record<PostVisibility, string> = { public: "Public", private: "Private" };

/** A clean post visibility, or a thrown reason. */
export function parsePostVisibility(value: unknown): PostVisibility {
  if (typeof value === "string" && (POST_VISIBILITIES as readonly string[]).includes(value)) return value as PostVisibility;
  throw new Error(`A post's visibility is one of: ${POST_VISIBILITIES.join(", ")}`);
}

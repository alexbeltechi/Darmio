"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { PostEditorForm } from "@/components/admin/post-editor-form";
import { CarouselEditor } from "@/components/admin/carousel/carousel-editor";
import { usePostsWorkspace } from "@/components/admin/posts/posts-workspace";
import { isCarousel } from "@/lib/cms/carousel";

/** Which editor a post opens in: the carousel editor for a carousel, the article editor for everything else. */
function usePostKind(slug: string): "article" | "carousel" | null {
  const [kind, setKind] = React.useState<{ slug: string; kind: "article" | "carousel" } | null>(null);
  React.useEffect(() => {
    let live = true;
    fetch(`/api/admin/collections/posts/entries/${slug}`)
      .then((res) => res.json())
      .then((json) => {
        const data = { ...json.data?.data, ...json.data?.pendingData };
        if (live) setKind({ slug, kind: isCarousel(data) ? "carousel" : "article" });
      })
      .catch(() => live && setKind({ slug, kind: "article" }));
    return () => {
      live = false;
    };
  }, [slug]);
  return kind?.slug === slug ? kind.kind : null;
}

export default function EditPostPage() {
  const { slug } = useParams<{ slug: string }>();
  const { refresh, closePost } = usePostsWorkspace();
  const kind = usePostKind(slug);

  if (!kind) return null;
  // Keyed by slug so moving between posts starts each editor fresh.
  if (kind === "carousel") return <CarouselEditor key={slug} slug={slug} onClose={closePost} onSaved={refresh} />;
  return <PostEditorForm key={slug} slug={slug} onClose={closePost} onSaved={refresh} />;
}

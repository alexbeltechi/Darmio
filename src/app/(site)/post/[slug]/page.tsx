import { notFound } from "next/navigation";
import { getSitePost } from "@/lib/db/entries";
import { listCategories } from "@/lib/db/categories";
import { getSiteSettings } from "@/lib/db/settings";
import { PostView } from "@/components/site/post-view";
import { carouselMayGoLive } from "@/lib/cms/carousel";

// Use ISR - regenerate every 60 seconds for instant navigation
export const revalidate = 60;

interface PostPageProps {
  params: Promise<{ slug: string }>;
}

/** The public post page: the live version only, and never a post set to Private. */
export default async function PostPage({ params }: PostPageProps) {
  const { slug } = await params;

  const [post, allCategories, settings] = await Promise.all([
    getSitePost(slug),
    listCategories(),
    getSiteSettings(),
  ]);
  // A carousel is live only as the owner approved it.
  if (!post || !carouselMayGoLive(post.data)) notFound();

  return <PostView post={post} allCategories={allCategories} settings={settings} />;
}

import { NextResponse } from "next/server";
import { getEntry, getSitePost, publicEntry } from "@/lib/db/entries";
import { getCollection } from "@/lib/cms/schema";
import { carouselMayGoLive } from "@/lib/cms/carousel";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ collection: string; slug: string }> }
) {
  const { collection, slug } = await params;

  const schema = await getCollection(collection);
  if (!schema) {
    return NextResponse.json(
      { error: `Collection "${collection}" not found` },
      { status: 404 }
    );
  }

  // A post follows its visibility (never one set to Private); anything else is its own.
  const entry = collection === "posts" ? await getSitePost(slug) : await getEntry(collection, slug);

  if (!entry) {
    return NextResponse.json({ error: "Entry not found" }, { status: 404 });
  }

  // Only return published entries for public API (a carousel only as the owner approved it)
  if (entry.status !== "published" || !carouselMayGoLive(entry.data)) {
    return NextResponse.json({ error: "Entry not found" }, { status: 404 });
  }

  return NextResponse.json({ data: publicEntry(entry) });
}







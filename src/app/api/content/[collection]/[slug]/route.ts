import { NextResponse } from "next/server";
import { getEntry, getSitePost, withoutPending } from "@/lib/db/entries";
import { getCollection } from "@/lib/cms/schema";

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

  // Only return published entries for public API
  if (entry.status !== "published") {
    return NextResponse.json({ error: "Entry not found" }, { status: 404 });
  }

  return NextResponse.json({ data: withoutPending(entry) });
}







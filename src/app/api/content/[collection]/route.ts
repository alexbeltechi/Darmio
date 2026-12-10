import { NextResponse } from "next/server";
import { getPublishedEntries, listEntries, publicEntry } from "@/lib/db/entries";
import { getSiteView } from "@/lib/db/mongodb";
import { getCollection } from "@/lib/cms/schema";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ collection: string }> }
) {
  const { collection } = await params;

  const schema = await getCollection(collection);
  if (!schema) {
    return NextResponse.json(
      { error: `Collection "${collection}" not found` },
      { status: 404 }
    );
  }

  const { searchParams } = new URL(request.url);
  const limit = parseInt(searchParams.get("limit") || "20");
  const offset = parseInt(searchParams.get("offset") || "0");

  // Posts: what the site shows, newest first (see getPublishedEntries).
  // Only when other projects can add posts is the whole list read and merged; otherwise the database pages it.
  if (collection === "posts" && (await getSiteView())?.others.length !== 0) {
    const all = await getPublishedEntries("posts");
    return NextResponse.json({ data: all.slice(offset, offset + limit).map(publicEntry), total: all.length, limit, offset });
  }

  // Only return published entries for public API
  const { entries, total } = await listEntries(collection, {
    status: "published",
    onSite: true,
    limit,
    offset,
    sortField: schema.admin.defaultSort.field,
    sortDirection: schema.admin.defaultSort.direction,
  });

  return NextResponse.json({
    data: entries.map(publicEntry),
    total,
    limit,
    offset,
  });
}







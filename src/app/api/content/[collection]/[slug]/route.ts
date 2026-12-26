import { NextResponse } from "next/server";
import { getSiteEntry, publicEntry } from "@/lib/db/entries";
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

  const entry = await getSiteEntry(collection, slug);

  if (!entry) {
    return NextResponse.json({ error: "Entry not found" }, { status: 404 });
  }

  return NextResponse.json({ data: publicEntry(entry) });
}

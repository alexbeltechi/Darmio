import { NextResponse } from "next/server";
import { listCategories } from "@/lib/db/categories";
import { listDocs, mdName } from "@/lib/db/docs";
import { getCurrentProject } from "@/lib/db/mongodb";

// GET /api/admin/agent - Everything an agent needs to work with this CMS, in
// one short Markdown document: the rules, the endpoints, the post Markdown
// format and the live category ids. Read this first instead of the code.
export async function GET() {
  const [categories, project, docs] = await Promise.all([listCategories(), getCurrentProject(), listDocs()]);
  // Context (Settings › Context): a linked folder or page and the Library's documents of kind "guide".
  const brainFiles = docs.filter((d) => d.kind === "guide").map((d) => `- ${mdName(d)}: GET /docs/${d.id}?format=md`);
  const brainLines = [...(project?.brain ? [`- Linked folder or page: ${project.brain}`] : []), ...brainFiles];
  const projectLines = project
    ? `
## This project
${project.name} (\`${project.slug}\`). Every request works on one project: send \`x-darmio-project: <slug>\` for another; GET /projects lists them.
${brainLines.length ? `
## Context: read these before you write anything for this project
${brainLines.join("\n")}
` : ""}`
    : "";
  const guide = `# Darmio: agent guide
${projectLines}
Base: /api/admin. Auth: \`Authorization: Bearer $CMS_AGENT_TOKEN\`.

## Rules
- Lists are for finding; to write, edit, quote or match the voice of a post, read it in full first (Markdown).
- New posts are drafts. Saving a published post stores unpublished changes; the site keeps the live version until it's published.
- Publishing goes through POST /publish. Only publish, unpublish or delete when the owner asks for it.
- Every change is logged (GET /activity), marked as made by an agent.
- Every image you upload is findable: tags (places, people, project, camera) taken from what the owner said and confirmed by them, and keywords for what's in it from looking at it (keywordsBy says who). Never invent tags; never upload bare images. From disk, use scripts/ingest/push.ts (the /post skill), which does both, names files for search, and logs every run in the folder's _activity.md (one line per action, changed frames under it); scripts/ingest/status.ts says what a folder's log has done and whether those posts still exist.

## Posts
- GET  /collections/posts/entries?fields=summary&status=draft&q=word&changes=1&limit=50
       Compact list. fields: slug,id,title,status,date,updatedAt,publishedAt,categories,tags,hasChanges,source,sourcePath,excerpt,blocks,mediaIds
- GET  /collections/posts/entries/{slug}/markdown       Read a post as Markdown (the version being edited). Front matter may carry an optional description: line, shown under the post in feeds; the owner mostly leaves it blank, so leave it blank too unless asked.
- PUT  /collections/posts/entries/{slug}/markdown       Replace content and given front matter from Markdown (?dryRun=1 to preview)
- POST /collections/posts/entries/markdown              Create a draft from Markdown (?dryRun=1)
- PATCH /collections/posts/entries/{slug}/blocks        {"ops":[...]} small edits (?dryRun=1):
       {"op":"replace","block":"3f2a91c0","markdown":"..."}
       {"op":"insert","after":"3f2a91c0"|"start","markdown":"..."}   (or "before"; no position = at the end)
       {"op":"remove","block":"3f2a91c0"}
       {"op":"move","block":"3f2a91c0","after":"7be04d12"}
- POST /publish {"slugs":[...]}                          Make drafts / unpublished changes live
- DELETE /collections/posts/entries/{slug}               Delete a post; its media stays unless listed in {"deleteMedia":[ids]}.
       ?dryRun=1 first: "media" is what only this post uses, "keptMedia" what others also use (never deleted).
       Show the owner that list and ask; send deleteMedia only with ids they said yes to.
- PATCH /collections/posts/entries/{slug} {"siteVisibility":"project"|"public"|"private"}   Whether the public site shows this post, live at once. "project" (the default, and what no value means) follows its project; "public" shows it even when its project is private, on its own, with no project name or link; "private" hides it even when the project is public. Also accepted when creating (POST /collections/posts/entries). Read it back on the entry (absent means "project"). Change it only when the owner says so. (The entry's older "visibility" field says nothing; use siteVisibility.)
- PATCH /projects/{slug} {"visibility":"public"|"private"}   Whether the site shows the whole project (new projects are private). Only when the owner asks.
- GET  /activity?limit=50                               Recent changes

## Carousels
A carousel is a post of slides, drawn by the theme's Social rules (frame, edge, text on pictures, fonts, signature): never give a slide a font, size or colour. Make the whole draft, then hand it over as ready; the owner approves it.
- POST /collections/posts/entries  {"status":"draft","data":{"kind":"carousel","title":"...","caption":"...","review":"ready","slides":[{"mediaId":"<Library id>","headline":"...","line":"..."},{"headline":"..."}]}}
       A slide without mediaId sits on the theme's plain colour. headline is short (up to 200 characters), line optional (up to 300). *stars* around a word say it in the second text colour when the theme is two-tone. At most 20 slides; ids are given to slides that have none.
       Every mediaId must be a picture in the Library. caption is up to 2,200 characters. A carousel has at least one slide.
       review: draft (still being made), ready (finished, waiting for the owner), approved (the owner said yes). Only the owner approves: an agent setting approved, or changing an approved carousel without setting review back to ready, gets 403.
       A carousel goes live only once approved: status "published" and /publish are refused (400) until review is approved, so in practice the owner publishes it. On the site its post page shows the slides one at a time (swipe, arrows, keys) with the caption under them; feeds show its first picture.
- reviewNote: when the owner answers a ready carousel with Change or No, data.reviewNote is {"text":"...","kind":"change"|"no","at":"<ISO date>"} and review goes back to draft. Read it with GET (it shows in data), make the change, set review "ready" again. Only the owner writes it: an agent sending reviewNote gets 403.
- PATCH /collections/posts/entries/{slug}  {"data":{"slides":[...]}} replaces the slides (send them all, with their ids); {"data":{"review":"ready"}} changes only that.
       On a live carousel send "stage":true with your change and review "ready": it waits as unpublished changes for the owner, and the live slides stay as approved. An unstaged change that would leave it live unapproved is refused.
- Replacing or deleting a Library picture that is a slide of an approved carousel (POST /media/{id}/replace, DELETE /media/{id}) gets 403: upload the new picture and set it on the slide instead, with review "ready" (staged if the carousel is live).
- A carousel has no blocks: Markdown and block edits (PUT .../markdown, PATCH .../blocks) on it get 409; change it through PATCH /collections/posts/entries/{slug}.
- A carousel is never cross-posted: crosspost is dropped from a carousel's writes, and publishing one posts nowhere.
- In a post or a page, a carousel is a block that points at it by id (never a copy; it shows the carousel as it is now):
       ::carousel id=<carousel post id>   (as JSON: {"type":"carousel","carouselId":"<id>"})
       On the site the block shows only while that carousel is live; a deleted one shows nothing.
- Nothing is posted to social networks from here: an approved carousel's slides are exported as PNG by the owner.

## Pages
Pages live at /<slug> and use the same blocks and Markdown as posts. Front matter: title, slug, description, docs (comma-separated doc ids), and the page's format and place:
- format: text (a title, its line, then the text in a reading column: About, My story, Press kit, FAQ, Work with me), home (the intro; the site adds the latest posts, the pages under each page, the links pages and the newsletter), links (a title and links), or blocks (the default: the page is its blocks, full width)
- parent: <slug> puts the page under another, one level deep (Press kit under About); nav: yes puts a top-level page in the site's nav
- posts: <category slug> (home: whose posts it lists); newsletter: Heading | one line (home: the sign-up at its foot)
- links: then one indented line each, "  - Label | https://… | note" (links pages)
The home page is the page with slug home. Write the page's words; the format does the layout.
- GET  /collections/pages/entries                       List
- GET  /collections/pages/entries/{slug}/markdown       Read a page as Markdown
- PUT  /collections/pages/entries/{slug}/markdown       Replace content and given front matter (?dryRun=1)
- POST /collections/pages/entries/markdown              Create a draft page from Markdown (slug from front matter)
- PATCH /collections/pages/entries/{slug}/blocks        Small edits, as for posts
- POST /publish {"slugs":[...],"collection":"pages"}    Make a page live (only when the owner asks)

## Docs
Markdown that guides the work: a brief (strategy for one post or page), a source (raw material), a guide (in Context: read before every job). The owner sees every doc in the Library, so store nothing anywhere else. Before working on a post or page, read the docs it lists.
- GET  /docs                                            All docs, with where each is used (usedBy)
- GET  /docs/{id}?format=md                             One doc's Markdown
- POST /docs {"title","kind":"brief|source|guide","body","stage"?,"links"?}   Create (or multipart: file=.md, title, kind)
- PATCH /docs/{id} {"title","kind","body","stage","links"}   Edit (links replaces the list: [{"label","url"}], url "/…" or https)
- the owner calls docs "Documents" (any text file: .md, .txt, .html, .csv, .json) and sees each by file name: title a page's MD after the page ("work-with-me.md"). A new page gets its MD (his .md word for word, or one written from his prompt), the draft page and a wireframe in one go (landing-page skill); blocks come later, when he asks.
- Attach a doc by listing its id in a post's or page's \`docs:\` front matter (comma-separated).

## Wireframes
Self-contained HTML sketches of a page, before it's built. They belong to the page and are deleted with it. Build one from the real Parabola components: write a page.tsx (default-export component, imports from @beltechi/parabola, Tailwind with ds tokens) and run \`npx tsx scripts/wireframe-build.ts page.tsx --title "…" > wireframe.html\`. No scripts (wireframes open sandboxed).
- GET  /wireframes?page={slug}                          A page's wireframes (no HTML)
- POST /wireframes {"page","title","html"}              Add one (or multipart: file=.html, page, title). Several per page are fine.
- GET  /wireframes/{id}                                 The HTML (?download=1 to save it)
- PATCH /wireframes/{id} {"title","html"}               Replace
- DELETE /wireframes/{id}
- Deleting a page deletes its wireframes and the docs only it uses (DELETE …/pages/entries/{slug}?dryRun=1 shows what).

## Themes
A theme file (\`name.theme.json\`) changes how the whole site looks; the guide to writing one is docs/themes.md in the repo. The owner sees the themes in Settings › Design.
- GET    /themes                                        The themes and which one the site wears
- POST   /themes {"file": {...}, "activate"?: false}    Add a theme file (checked; a mistake comes back with the allowed values) and put it on the site unless activate is false
- DELETE /themes?id={id}                                Remove it; if the site wore it, the site goes back to Parabola's own
- Put a theme on the site only when the owner asks.

## Media
- GET  /media?fields=summary&q=word&limit=50            Compact list; q searches names, title, caption, tags and keywords. fields: id,name,url,mime,width,height,size,alt,caption,title,description,tags,keywords,createdAt,fingerprint,sha256,sourcePath
       q also finds an image by the file it was uploaded from ("DSCF6400").
- POST /media (multipart: file, alt, caption, title, tags, keywords, keywordsBy, origin=agent, agent=claude)   Upload any file: an image is optimized, a video gets a poster, anything else (a PDF, a zip) is stored as it is. Text to read or edit (.md, .txt, .html, .csv, .json) goes to POST /docs
- PATCH /media/{id} {"alt","caption","title","tags","keywords","keywordsBy"}    Edit a file's details
- tags are the owner's words (typed, or confirmed by them); keywords say what's in the picture, written by the agent that looked at it (keywordsBy "/post" or "/curate"), comma-separated on upload.
- POST /media/{id}/replace (multipart: file)            Swap the file everywhere it's used (the old file is deleted); keeps its title, alt, caption, tags and keywords unless sent

## Post Markdown
\`\`\`
---
title: Post title
categories: design, journal
tags: comma, separated
date: 2026-10-03
---

<!-- block:3f2a91c0 -->
Plain Markdown is a text block: paragraphs, ## headings, **bold**, *italic*, lists, links.

<!-- block:7be04d12 -->
:::gallery layout=auto|stack|grid|masonry columns=3 width=auto|large|full   (auto layout: the default. Inline galleries of 1-3 images stack them one a row, each as large as it may be (a focus section); bigger galleries run in rows that read left to right, 3 a row inline and 2-7 at full width by screen size. Rows fill the width but never enlarge an image past its own pixels or beyond about a screen's height. stack: one image a row, each as large as it may be, whatever the count. columns is for grid and masonry. width auto: the default, inline (1024px) under 20 images, the page's whole width from 20 (about four rows); large: always inline; full: always the whole width. To alternate focus and overview, use several gallery blocks.)
![label](media:MEDIA_ID)
![what image should go here](placeholder)
:::

:::quote attribution="Who said it"
The quote.
:::

::divider
::video media=MEDIA_ID caption="..."
::youtube url="https://..." caption="..."
::newsletter heading="Get new work by email" text="One email a month." button=Subscribe list=news source=about   (a sign-up form posting to this CMS's POST /api/subscribe; every attribute optional; source defaults to the page's path)
::carousel id=<carousel post id>   (one carousel, pointed at by id: see Carousels)
\`\`\`
- \`<!-- block:ID -->\` keeps a block's identity when writing back; leave it off for new blocks.
- In a gallery the image text is only a label; edit a file's caption with PATCH /media/{id}.
- A placeholder line makes an empty gallery with a note: shown in the editor and preview, never on the live site.
- Front matter: only title, categories, tags and date are written; slug and status are read-only.
- \`<!-- block:ID name=intro -->\` (or \`<!-- block name=intro -->\` on a new block) names a block, for a custom page to ask for it by.

## Custom pages
A post is drawn by the standard layout unless the owner asks for a page of its own. Work up this ladder, and stop at the first rung that does it:
1. The standard layout and its options (a gallery's layout, columns and width; quotes; video).
2. A new option, when every site would want it: say so to the owner rather than building a one-off.
3. A custom page: only when the owner asks, or what they want can't be met another way.

The rule for a custom page: **everything a reader reads or sees as content stays in the post** (words, pictures, video, captions, links). The page only arranges and decorates it. So:
- Write the content into the post first, as usual, and name the blocks the page will place.
- The page is a file in the site's code, \`src/extensions/post-pages/<key>.tsx\`, listed in \`src/extensions/post-pages.ts\`. It's given the post's blocks and Library files and asks for parts by name (\`part\`, \`blockMedia\`, \`unplaced\` in \`src/lib/cms/custom-pages.ts\`). It never holds its own copy of a word or a file.
- Draw what it doesn't place with \`StandardBlocks\`, so nothing is lost. Pictures open the site's own viewer (\`LightboxGroup\`, \`LightboxButton\`); buttons and links are Parabola's; body text stays the site's; colours and spacing come from the theme's tokens (\`src/components/site/custom\`).
- Then point the post at it: PATCH /collections/posts/entries/{slug} {"data":{"customPage":{"key":"<key>"}}}. \`"off":true\` beside the key shows the standard layout and keeps the page.
- Check it both ways before you say it's done: /post/{slug}/preview?page=custom and ?page=standard. With the page off the post must still read, complete.
- Afterwards, tell the owner which pieces turned out useful for any post: those are candidates for rung 2.

## The brain (Home's planner)
When the owner has set up a brain (Settings › Integrations › Brain: a GitHub repo and a token, kept on the server), Home shows that repo's open milestones whose description carries, after its first line, \`Rank: <n>\`, \`Top milestone: <sentence>\`, \`Now: <text>\` and \`By: <YYYY-MM-DD>\`. Read and change them here, not on GitHub, so Home's short cache stays right; the token never leaves the server.
- GET   /brain/milestones                               { data: { state: "connected", repo, canWrite, milestones: [{ number, title, url, rank, top, now, by }] } } by Rank (none last); reads every page of milestones; { data: null } with no brain; { data: { state: "rejected", error } } when GitHub refused the token (the owner pastes a new one in Settings). ?fresh=1 skips the 30-second cache. 502 { error } when GitHub fails otherwise.
- PATCH /brain/milestones/{number} {"now":"4 paid · 1 application"}   Writes only the Now line of that milestone's description. Keep the owner's note after the number.
- PATCH /brain/milestones/{number} {"move":"up"|"down"}               Swaps its Rank with its neighbour's; only when they tie or one has none is the list numbered 1, 2, 3…. Only Rank lines change; a half-done move is put back, or the error says so. Moving is the owner's call: do it only when asked.
- canWrite is null until the first change: GitHub doesn't show a token's own Issues permission beforehand and has no dry run. A write GitHub refuses answers 403 and sets canWrite false (Home goes read-only); a write that goes through sets it true again. Keep the note when you change Now; one without a leading number is rewritten whole, never stepped.
- Update Now when you see the number move; both are logged (GET /activity) as brain.now and brain.rank.

## Categories (id: label)
${categories.map((c) => `- ${c.id}: ${c.label}`).join("\n")}
`;
  return new NextResponse(guide, { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
}

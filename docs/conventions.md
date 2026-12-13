---
reviewed: 2026-10-30
---

# Conventions

The standard: every pattern in this codebase should be one you'd be
happy to see an agent copy, because agents copy what they find. Write code
that way, and when you find a pattern you wouldn't want copied, fix it or
list it under Known debt below.

One way to do each thing. When a job below comes up, use the way listed;
don't write a second one beside it. Most of these are enforced by
`npm run verify` (lint), and the lint message points back here.

If the paved way doesn't fit, change it for everyone (and this file) or ask.
Don't add a local workaround: a second way gets copied, and then there are
three.

## Before you commit

`npm run verify`: route types, typecheck (app and `scripts/`), lint with no warnings allowed,
Parabola's token check, the leak check, the unit tests (`npm test`), and a production build (the dev server lets a client component import
server code, such as the database; Vercel's build doesn't). It must pass. Data is the live database, so check UI
changes in the running app with read-only actions (see `CLAUDE.md`).

## Parabola's version

The Parabola in `packages/parabola` works on its own at the version
`parabola.json` names. Nobody has to take a newer one, and nothing here
assumes the latest.

- **When work touches Parabola** (a screen, the theme, a part Parabola
  lacks), check whether a newer Parabola exists and say so: `status` lists
  what it would change. Take it only if the person wants it.
- **Where to look:** Parabola's repo (`source` in `parabola.json`,
  [github.com/alexbeltechi/parabola](https://github.com/alexbeltechi/parabola)),
  its [changelog](https://github.com/alexbeltechi/parabola/blob/main/CHANGELOG.md),
  and its README's "Taking a newer Parabola" for `status` and `update`.
  Until Parabola is on npm, run them from a checkout of that repo:
  `node <parabola>/bin/parabola.mjs status` in this repo's root.
- **Taking it:** on its own branch, with `update`. Never paste files over
  the copy by hand.

After an update, look for problems, roughly in this order:

1. Settle any `<<<<<<< yours` markers `update` left.
2. Read the changelog entries it printed. Search this repo for every name
   under "Changed" (a prop, a token, an export) and fix what uses it. A line
   like "a project serving the showcase adds…" means a file to add here.
3. `npm run verify`.
4. Open the site on the dev database with content in it: home, a category
   list, a post, a page with a button, `/parabola/theme`, the admin, and any
   custom pages. The build only draws pages that need no database, so a
   page that crashes shows only when it's opened.
5. Look in `packages/parabola` for files that use React hooks or `window`
   and `document` without `"use client"` at the top. A server page that
   draws one crashes (Parabola 0.5.0's button, fixed in 0.5.4).

A problem that's Parabola's is fixed in Parabola's repo, then taken here
with `update`, never in the copy first.

## Paved paths

| Job | The way | Enforced |
| --- | --- | --- |
| UI | Parabola components and tokens (`packages/parabola/README.md`, imported as `@beltechi/parabola`) | lint: raw palette, shadcn colour names, raw Radix |
| A primitive Parabola lacks | Add it to Parabola, on Radix if needed, then use it | lint: raw Radix outside Parabola |
| A newer Parabola | Optional. "Parabola's version" above: how to check for one, take it, and look for problems after | |
| A post that needs a page of its own | A custom page in `src/extensions/post-pages/`, listed in `src/extensions/post-pages.ts` and named by the post's `customPage` (`src/lib/cms/custom-pages.ts`). All content stays in the post; the page arranges it, and deleting the post deletes the page's code (`custom-page-files.ts`), with the pieces in `src/components/site/custom`. Never a second copy of a word or a file, never a change to the standard layout for one post | |
| An empty section (no posts, nothing chosen, nothing matches) | `DsEmptyState`: one line, an optional button, centred in the section. Never a title plus a sentence | |
| A side note on a screen (another way to do it, a tip) | `DsInfoCard` | |
| How much is used or done (storage, a quota, progress) | `DsProgress`: a rounded track, a straight-edged fill, a `meter` with a label; with `title`, `meta` and `description` it carries its own heading and note; `segments` splits it by part (accents in order, with a legend) | |
| Something to copy (a prompt, a command, a link) | `DsCopyField`: read-only, copies the whole value. One cut-short line by default; `wrap` for a prompt someone should read first | |
| Messages after an action | `dsToast(...)`, failures as "Couldn't …" with the reason as `description` | lint: no `alert`, no `sonner` |
| Asking before an action | `useDsConfirm()` | lint: no `confirm` |
| A slug or file name from text | `slugify` from `@/lib/slug` | lint: no other `slugify` |
| A new id | `crypto.randomUUID()` | lint: no `uuid`, `nanoid` |
| Reading or writing MongoDB | A function in `src/lib/db/<collection>.ts` | lint: `mongodb` only in `src/lib/db` |
| Creating a database index | `ensureIndexes` in `src/lib/db/indexes.ts`: `getDb` runs it once per database per server instance, so every install has the same ones. Add the index there, not in the module that uses it | |
| Saving an entry from an editor that loaded it earlier | Send `loadedUpdatedAt` (the `updatedAt` it loaded) with the PATCH; the API answers 409 when the stored one differs (`isStaleSave`, `src/lib/cms/stale-save.ts`), and the editor toasts `STALE_SAVE_MESSAGE` | |
| A stored document as an app type | `withoutId<T>(doc)` from `@/lib/db/mongodb` | lint: no `_id` destructuring |
| Media and users | Through `src/lib/cms/media.ts` and `users.ts`: they also handle files, renditions and password hashes. Everything else calls `src/lib/db` directly | |
| Uploading images from disk | `scripts/ingest/push.ts` (the `/post` skill): every image gets the maker's confirmed tags, a title, alt and keywords from looking at it, and the run is logged in the folder's `_activity.md` | |
| Logging another action on a folder's post (publish, delete, replace) | `scripts/ingest/activity.ts add` | |
| What kind of file something is (image, video, document, other file) | `fileLibraryKind` / `mediaLibraryKind` from `@/lib/cms/library`: the Library takes any file, a text file (up to 512 KB) becomes a document, everything else is stored as it is | |
| Choosing a file from the Library | `MediaPicker` (the library pop-up) with `kinds` for what the spot takes (`["image"]`, `["document"]`); documents come back through `onSelectDocuments`. Never a second list of the Library's files | |
| Uploading a text file as a document | `uploadDocument` from `@/components/admin/docs/upload-document` | |
| A Library tile's square (picture, poster, or an icon with the file type) | `LibraryThumb` | |
| Searching media | `mediaMatches` from `@/lib/cms/media-search` (library, picker and `GET /media?q=`) | |
| A footnote in a post | Written in the text where it belongs, as `^[the note]` (`src/lib/cms/footnotes.ts`): the page numbers the notes and lists them at the end. Never a hand-numbered list or a typed superscript | |
| Spacing (gaps, margins, section padding) | Parabola's spacings, named by size (`/parabola/spacing/scale`): 4, 8, 16, 20, 40, 80, 160 as `gap-ds-20`, `px-ds-20`, `pt-ds-160`, `space-y-ds-40`… Layouts that do arithmetic use `DS_SPACES` / `DS_GUTTER_PX`. New code uses these, not raw `gap-5` | `check:parabola` keeps CSS and TS in step |
| Field widths and form layout | Parabola's standard field width (`--ds-field-width`): leave fields their default size and lay a form out with `DS_FIELDS_CLASS` (one field under the other, never side by side). `w-full` only for a field that fills its row, `ds-fields-fill` on a container one field wide. No per-screen `max-w-[…]` on fields | |
| Space between pictures (galleries, post grids, feeds) | The gutter (`DS_GUTTER_PX`, 20px across and down): no gallery or grid sets its own gap | |
| Showing an uploaded image | `MediaImage` (renditions as a srcset); a plain URL from `@/lib/cms/media-url` only for legacy uploads and admin thumbnails | |
| Who may call `/api/admin/*` | `src/middleware.ts` (session or agent token). Routes don't check auth themselves | lint: no `getServerSession` |
| Who made a change | `getActor(request)` and `logActivity(...)` | |
| Loading a whole admin list (posts, pages, media) | `fetchAll` from `@/lib/api/fetch-all`: pages through `{ data, total }`; a bare `fetch` stops at the API's default 50 | |
| API responses | `{ data }` on success, `{ error }` with a 4xx/5xx status on failure, `{ success: true }` from DELETE | |
| A field with a fixed set of values | An `as const` list beside the type in `src/lib/cms/types.ts` (`GALLERY_LAYOUTS`); agent input is checked against it and rejected with the allowed values, never cast | |
| Writing a stored thing (entry, category, media, settings, doc) | A new row goes through `withSchemaVersion` (`@/lib/cms/schema-version`); an edit never sets `schemaVersion` | |
| Changing a stored shape | Raise `SCHEMA_VERSION` and add a step to `MIGRATIONS` (`src/lib/cms/schema-version.ts`) that leaves a thing already in the new shape as it is; an import runs `migrateStored` on everything it brings in | |
| Reading or writing the brain (the GitHub repo Home's planner shows) | `src/lib/brain/github.ts` with the config from `getBrainConfig()`; the format and every line change in `src/lib/brain/milestones.ts`. Server only: the token never reaches the browser, and a write changes one line of a description | |
| A test | `node:test` in a `*.test.ts` beside the code, run by `npm test` (part of verify); invented data only, never a database | |
| Leaving a field out | `const { secret, ...rest } = obj` (lint allows the unused name) | |

## Comments

A comment says what the code can't: why it's this way, a constraint, a
decision and its reason, or what a long screen's section is.
Never what the next line does (`// Get the entry`), and never history
("replaces the old…"); git has the history.

`eslint-disable` needs a reason on the line before or after `--`, and lint
fails on one that no longer suppresses anything.

## Known debt

Second ways that still exist. Fix them when you're in the file; never copy
them. The lint exceptions for them are in one block in `eslint.config.mjs`,
and that list only shrinks.

- Raw Radix in `media-detail-modal`, `media-picker` (Dialog) and
  `gallery-block-editor` (Popover): needs a Parabola modal and popover.
- Admin screens call `fetch` directly and parse `{ data }`/`{ error }` by
  hand; `DatabaseErrorHandler` wraps `window.fetch` to catch database errors.
  Needs one admin fetch helper.
- API routes each repeat try/catch, logging and the database error check.
  Needs one route wrapper in `src/lib/api`.
- `src/app/admin/media/page.tsx` (~1,600 lines) and
  `src/components/admin/post-editor-form.tsx` (~1,300) need splitting.
- Tests cover only `schema-version.ts` so far.
- `src/middleware.ts` uses the file name Next 16 deprecates; it becomes
  `src/proxy.ts` (exporting `proxy`). It's the auth gate, so move it on its own
  and check sign-in and agent-token access after.

import Link from "next/link";
import { DsEmptyState, DsTopBar } from "@beltechi/parabola";
import { AdminMenuButton } from "@/components/admin/layout";
import { MarkdownView } from "@/components/admin/brain/markdown-view";
import { getBrainConfig } from "@/lib/db/integrations";
import { BRAIN_FILES, brainEditUrl, readBrainFile } from "@/lib/brain/files";

export const dynamic = "force-dynamic";

/** The brain's key files, read-only, from the connected repo; each opens on GitHub to edit. */
export default async function BrainPage() {
  const config = await getBrainConfig();
  const files = config
    ? await Promise.all(BRAIN_FILES.map(async (f) => ({ ...f, result: await readBrainFile(config, f.path) })))
    : [];

  return (
    <div className="flex min-h-dvh flex-col">
      <DsTopBar className="mb-5 pb-0">
        <div className="flex items-center gap-2 px-5 py-3">
          <h1 className="min-w-0 flex-1 truncate text-p text-ds-fg">Brain</h1>
          <AdminMenuButton />
        </div>
      </DsTopBar>

      {!config ? (
        <DsEmptyState>
          The brain isn&apos;t connected. Connect it in{" "}
          <Link href="/admin/settings#integrations" className="underline">
            Settings › Integrations › Brain
          </Link>
          .
        </DsEmptyState>
      ) : (
        <div className="flex flex-col gap-ds-40 px-5 pb-5">
          {files.map(({ path, title, result }) => (
            <section key={path} className="flex flex-col gap-ds-16">
              <div className="flex items-baseline gap-ds-16">
                <h2 className="min-w-0 flex-1 text-h3 text-ds-fg">{title}</h2>
                {result.state !== "missing" && (
                  <a
                    href={brainEditUrl(config.repo, path)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-small text-ds-fg-muted underline"
                  >
                    Edit on GitHub
                  </a>
                )}
              </div>
              {result.state === "ok" ? (
                <MarkdownView source={result.content} />
              ) : result.state === "denied" ? (
                <p className="text-p text-ds-fg-muted">
                  The key can&apos;t read the brain: reconnect it in{" "}
                  <Link href="/admin/settings#integrations" className="underline">
                    Settings › Integrations › Brain
                  </Link>
                  .
                </p>
              ) : (
                <p className="text-p text-ds-fg-muted">
                  {result.state === "missing" ? `${path} isn't in the brain repo.` : `Couldn't read ${path}: ${result.message}.`}
                </p>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DsButton, DsField, DsInput, dsToast } from "@beltechi/parabola";
import { PROJECT_NAME_MAX } from "@/lib/cms/projects";
import { HOME_PATH } from "@/components/admin/home/home-routes";

/**
 * New project: one field, its name. It gets its own
 * database, and you're back on Home with its card there; the rest is set
 * later from its settings. Made from a group's + on Home (`?group=`), it
 * lands in that group.
 */
function NewProject() {
  const router = useRouter();
  const group = useSearchParams().get("group");
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      if (group) await placeInGroup(json.data.slug, group);
      // Back to Home, where its card now shows; you open it from there.
      window.location.assign(HOME_PATH);
    } catch (error) {
      dsToast.error("Couldn't create the project", { description: error instanceof Error ? error.message : undefined });
      setSaving(false);
    }
  }

  return (
    <div className="flex justify-center px-ds-20 py-ds-80">
      <form onSubmit={create} className="flex w-full max-w-[440px] flex-col gap-ds-40">
        <h1 className="text-h2 text-ds-fg">New project</h1>
        <DsField label="Name" description="A site, a newsletter, a brand. It gets its own posts, library and settings.">
          <DsInput value={name} onChange={(e) => setName(e.target.value)} maxLength={PROJECT_NAME_MAX} placeholder="Studio North" autoFocus />
        </DsField>
        <div className="flex items-center gap-ds-8">
          <DsButton iconLeft={ArrowLeft} type="button" onClick={() => router.back()} disabled={saving}>
            Back
          </DsButton>
          <DsButton variant="primary" type="submit" loading={saving} disabled={!name.trim()}>
            Create project
          </DsButton>
        </div>
      </form>
    </div>
  );
}

/** Put a new project in a group on Home. The project is made either way, so a failure here only says so. */
async function placeInGroup(slug: string, group: string) {
  try {
    const layout = (await (await fetch("/api/admin/planner")).json()).data;
    const res = await fetch("/api/admin/planner", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...layout, placement: { ...layout.placement, [slug]: group } }),
    });
    if (!res.ok) throw new Error();
  } catch {
    dsToast.error("Couldn't put the project in its group");
  }
}

export default function NewProjectPage() {
  // The group comes from the address, which needs a Suspense boundary.
  return (
    <Suspense fallback={null}>
      <NewProject />
    </Suspense>
  );
}

"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowUpRight, ChevronDown, LayoutGrid, List, Loader2, MoreVertical, Pencil, Plus, Settings, Trash2 } from "lucide-react";
import {
  DsButton,
  DsDialog,
  DsDialogActions,
  DsDialogCancel,
  DsDropdown,
  DsDropdownContent,
  DsDropdownItem,
  DsDropdownLabel,
  DsDropdownSeparator,
  DsDropdownTrigger,
  DsEmptyState,
  DsField,
  DsInput,
  DsListRow,
  DsPill,
  DsSearch,
  DsTooltip,
  dsToast,
  useDsConfirm,
  DsTopBar,
} from "@beltechi/parabola";
import { AdminMenuButton } from "@/components/admin/layout";
import { openProject } from "@/components/admin/projects/project-actions";
import { HOME_PATH, NEW_PROJECT_PATH } from "@/components/admin/home/home-routes";
import { useProjects } from "@/components/admin/home/use-projects";
import { usePlanner } from "@/components/admin/home/use-planner";
import { PriorityButton, StatusButton, STATUS_ICONS, VisibilityButton } from "@/components/admin/home/plan-controls";
import { PlannerPanel, type PlannerFilter } from "@/components/admin/home/planner-panel";
import { ReadyForYou } from "@/components/admin/home/ready-for-you";
import { MilestoneChip, milestoneText, readingNote } from "@/components/admin/home/milestone";
import { brainHasResults, BrainMilestones } from "@/components/admin/home/brain-milestones";
import { useBrain } from "@/components/admin/home/use-brain";
import {
  arrangeProjects,
  moveGroup,
  moveProject,
  PLAN_STATUS_LABELS,
  PLANNER_GROUP_NAME_MAX,
  type PlannerGroup,
  type ProjectPlan,
} from "@/lib/cms/planner";
import { PROJECT_NAME_MAX, type ProjectSummary, type Visibility } from "@/lib/cms/projects";
import { cn, formatChangedAt } from "@/lib/utils";

/**
 * Home, as a planner opens: every project as a card (or a row, from the
 * switch at the top right): its name, large like a brand's, with a Published
 * pill when the site shows it; its milestone as a chip with a line that fills,
 * which opens a tray to move the number on; its status and priority as icon
 * buttons; when it was last updated; and a ⋮ menu. The name opens the project.
 * Projects sit in groups that fold away (a row across the page, with + for a
 * new project in that group); a project is dragged to a new place or into a
 * group, and a group by its header. Beside them, always, a panel about all of
 * them: the groups, and counts by status and priority that filter the page.
 * A search, + Group and + Project at the top right. With a brain set up
 * (Settings › Integrations › Brain), its top milestones sit above the
 * projects, in Rank order. Signing in and setting up land here.
 */
/** What's being dragged: a project to a new place, or a group to a new position. */
type Drag = { kind: "project"; slug: string } | { kind: "group"; id: string };

function HomeProjects() {
  const { list, reload } = useProjects();
  const { layout, change } = usePlanner();
  const brain = useBrain();
  const [filter, setFilter] = useState<PlannerFilter>({ status: null, priority: null });
  const [drag, setDrag] = useState<Drag | null>(null);
  const [naming, setNaming] = useState<{ id: string | null; name: string } | null>(null);
  const router = useRouter();
  const search = useSearchParams().get("q") ?? "";
  const query = search.trim().toLowerCase();
  // The search lives in the address, so a filtered Home can be reloaded or shared.
  const setSearch = (value: string) =>
    router.replace(value ? `${HOME_PATH}?q=${encodeURIComponent(value)}` : HOME_PATH, { scroll: false });
  const [host, setHost] = useState("");
  useEffect(() => {
    const id = window.setTimeout(() => setHost(window.location.host));
    return () => window.clearTimeout(id);
  }, []);

  const [renaming, setRenaming] = useState<{ slug: string; name: string } | null>(null);
  const [savingName, setSavingName] = useState(false);
  const [confirm, confirmDialog] = useDsConfirm();

  const current = list?.current ?? null;
  const projects = list?.projects ?? [];
  const slugs = projects.map((project) => project.slug);
  // The site shows the first public project made, wherever Home puts its card.
  const onSiteSlug = projects.find((project) => project.visibility === "public")?.slug;
  const filtering = Boolean(query || filter.status || filter.priority);
  const matching = projects.filter(
    (project) =>
      (!query || project.name.toLowerCase().includes(query)) &&
      (!filter.status || (project.plan?.status ?? "planned") === filter.status) &&
      (!filter.priority || (project.plan?.priority ?? "none") === filter.priority)
  );
  const sections = layout ? arrangeProjects(layout, matching) : [];
  const groups = layout?.groups ?? [];
  const view = layout?.view ?? "cards";
  // The brain is about every project, so a status or priority filter hides it; the search still reaches it.
  const showBrain = !filter.status && !filter.priority && brainHasResults(brain.state, query);
  const showProjects = matching.length > 0 || (!filtering && groups.length > 0);

  /** Put a project in a group (null: above the groups), before another project or last. */
  function place(slug: string, groupId: string | null, before: string | null = null) {
    if (layout) change(moveProject(layout, slugs, slug, groupId, before));
  }

  /** What a drop does: a project lands in that group, before that project; a group lands before that group. */
  function drop(target: { groupId: string | null; before?: string }) {
    if (!layout || !drag) return;
    if (drag.kind === "project") place(drag.slug, target.groupId, target.before ?? null);
    else if (target.groupId !== drag.id) change(moveGroup(layout, drag.id, target.groupId));
    setDrag(null);
  }
  const dropZone = (target: { groupId: string | null; before?: string }) => ({
    onDragOver: (e: React.DragEvent) => {
      // A group only drops on another group's section, never on a card.
      if (!drag || (drag.kind === "group" && (target.before || target.groupId === null))) return;
      e.preventDefault();
      e.stopPropagation();
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      drop(target);
    },
  });
  const dragProject = (slug: string) => ({
    draggable: !filtering,
    onDragStart: (e: React.DragEvent) => {
      e.stopPropagation();
      e.dataTransfer.effectAllowed = "move";
      setDrag({ kind: "project", slug });
    },
    onDragEnd: () => setDrag(null),
  });

  function saveGroupName() {
    if (!layout || !naming || !naming.name.trim()) return;
    const name = naming.name.trim();
    change({
      ...layout,
      groups: naming.id
        ? layout.groups.map((group) => (group.id === naming.id ? { ...group, name } : group))
        : [...layout.groups, { id: crypto.randomUUID(), name }],
    });
    setNaming(null);
  }

  /** Fold a group away or open it; it stays that way after a reload. */
  function fold(group: PlannerGroup) {
    if (!layout) return;
    change({ ...layout, groups: layout.groups.map((g) => (g.id === group.id ? { ...g, collapsed: !g.collapsed } : g)) });
  }

  function deleteGroup(group: PlannerGroup) {
    if (!layout) return;
    // Its projects go back above the groups: parsing the layout drops their place in it.
    change({ ...layout, groups: layout.groups.filter((g) => g.id !== group.id) });
    dsToast.success(`${group.name} removed`);
  }

  async function savePlan(slug: string, plan: ProjectPlan) {
    try {
      const { updatedAt, ...rest } = plan;
      const res = await fetch(`/api/admin/projects/${slug}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: rest }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      await reload();
    } catch (error) {
      dsToast.error("Couldn't save that", { description: error instanceof Error ? error.message : undefined });
    }
  }

  async function saveVisibility(project: ProjectSummary, visibility: Visibility) {
    try {
      const res = await fetch(`/api/admin/projects/${project.slug}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visibility }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      await reload();
      dsToast.success(visibility === "public" ? `${project.name} is public` : `${project.name} is private`);
    } catch (error) {
      dsToast.error("Couldn't save that", { description: error instanceof Error ? error.message : undefined });
    }
  }

  async function saveName() {
    if (!renaming || !renaming.name.trim() || savingName) return;
    setSavingName(true);
    try {
      const res = await fetch(`/api/admin/projects/${renaming.slug}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: renaming.name }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      await reload();
      setRenaming(null);
      dsToast.success("Project renamed");
    } catch (error) {
      dsToast.error("Couldn't rename the project", { description: error instanceof Error ? error.message : undefined });
    } finally {
      setSavingName(false);
    }
  }

  async function deleteProject(project: ProjectSummary) {
    // The site shows the first public project: say what it shows once this one is gone.
    const onSite = onSiteSlug === project.slug;
    const next = onSite ? projects.find((p) => p.slug !== project.slug && p.visibility === "public") : undefined;
    const site = onSite
      ? next
        ? ` Your site will show ${next.name} instead.`
        : " Your site will be empty until you make a new project."
      : "";
    const ok = await confirm({
      title: `Delete ${project.name}?`,
      description: `Its posts, pages, categories, library and settings are deleted for good, with the files in storage.${site}`,
      confirmLabel: "Delete project",
      destructive: true,
      confirmWord: "delete",
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/admin/projects/${project.slug}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      await reload();
      dsToast.success(`${project.name} deleted`);
    } catch (error) {
      dsToast.error("Couldn't delete the project", { description: error instanceof Error ? error.message : undefined });
    }
  }

  /** A project's ⋮ menu; on a card it's pulled into the corner. */
  const menu = (project: ProjectSummary, corner = false) => (
    <DsDropdown>
      <DsDropdownTrigger asChild>
        <DsButton
          variant="text"
          iconLeft={MoreVertical}
          aria-label={`Actions for ${project.name}`}
          className={cn("relative z-10 shrink-0", corner && "-mr-2")}
          onClick={(e) => e.stopPropagation()}
        />
      </DsDropdownTrigger>
      <DsDropdownContent onClick={(e) => e.stopPropagation()}>
        <DsDropdownItem iconLeft={ArrowUpRight} onSelect={() => openProject(project.slug, current)}>
          Open
        </DsDropdownItem>
        <DsDropdownItem iconLeft={Settings} onSelect={() => openProject(project.slug, current, "/admin/settings")}>
          Settings
        </DsDropdownItem>
        <DsDropdownItem iconLeft={Pencil} onSelect={() => setRenaming({ slug: project.slug, name: project.name })}>
          Rename
        </DsDropdownItem>
        {groups.length > 0 && (
          <>
            <DsDropdownSeparator />
            <DsDropdownLabel>Move to</DsDropdownLabel>
            {groups.map((group) => (
              <DsDropdownItem key={group.id} onSelect={() => place(project.slug, group.id)}>
                {group.name}
              </DsDropdownItem>
            ))}
            <DsDropdownItem onSelect={() => place(project.slug, null)}>No group</DsDropdownItem>
          </>
        )}
        <DsDropdownSeparator />
        <DsDropdownItem tone="danger" iconLeft={Trash2} onSelect={() => deleteProject(project)}>
          Delete project
        </DsDropdownItem>
      </DsDropdownContent>
    </DsDropdown>
  );

  /** A project's status and priority, as icon buttons that open their choices. */
  const planButtons = (project: ProjectSummary) => (
    <div className="flex items-center">
      <StatusButton value={project.plan?.status ?? "planned"} onChange={(status) => savePlan(project.slug, { ...project.plan, status })} />
      <PriorityButton value={project.plan?.priority ?? "none"} onChange={(priority) => savePlan(project.slug, { ...project.plan, priority })} />
      <VisibilityButton value={project.visibility} onChange={(visibility) => saveVisibility(project, visibility)} />
    </div>
  );

  const card = (project: ProjectSummary, groupId: string | null) => (
    <li
      key={project.slug}
      {...dragProject(project.slug)}
      {...dropZone({ groupId, before: project.slug })}
      className={cn(
        // A quiet hover: the buttons on the card are the stone colour, so the card stays lighter than them.
        "relative flex min-h-48 flex-col justify-between gap-ds-40 rounded-ds-lg bg-ds-surface-subtle p-5 transition-colors hover:bg-ds-surface/50",
        drag?.kind === "project" && drag.slug === project.slug && "opacity-40"
      )}
    >
      {/* The name, large like a brand's, opens the project, stretched over the card; the chip and buttons sit above it. */}
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <button
          type="button"
          onClick={() => openProject(project.slug, current)}
          className="min-w-0 break-words text-left text-h2 text-ds-fg ds-focus-stretched after:absolute after:inset-0 after:rounded-ds-lg"
        >
          {project.name}
        </button>
        {project.slug === onSiteSlug && <DsPill className="relative z-10">Published</DsPill>}
        {project.slug === onSiteSlug && host && <p className="w-full truncate text-small text-ds-fg-subtle">{host}</p>}
      </div>
      <div className="flex min-w-0 flex-col gap-ds-16">
        <MilestoneChip project={project.slug} plan={project.plan} onPlan={(plan) => savePlan(project.slug, plan)} />
        {/* Status and priority, the date it last changed, and the ⋮, which is pulled into the corner. */}
        <div className="-mb-2 -ml-1 flex min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-ds-4">
            {planButtons(project)}
            {project.lastChange && <p className="truncate text-small text-ds-fg-subtle">Last updated {formatChangedAt(project.lastChange)}</p>}
          </div>
          {menu(project, true)}
        </div>
      </div>
    </li>
  );

  const row = (project: ProjectSummary, groupId: string | null) => (
    <li
      key={project.slug}
      {...dragProject(project.slug)}
      {...dropZone({ groupId, before: project.slug })}
      className={cn(drag?.kind === "project" && drag.slug === project.slug && "opacity-40")}
    >
      <DsListRow
        thumbnailIcon={STATUS_ICONS[project.plan?.status ?? "planned"]}
        title={project.name}
        pill={project.slug === onSiteSlug ? <DsPill>Published</DsPill> : undefined}
        meta={[milestoneText(project.plan), readingNote(project.plan)].filter(Boolean).join(" · ") || PLAN_STATUS_LABELS[project.plan?.status ?? "planned"]}
        detail={project.lastChange ? `Last updated ${formatChangedAt(project.lastChange)}` : undefined}
        onOpen={() => openProject(project.slug, current)}
        actions={
          <div className="flex items-center gap-ds-4">
            {planButtons(project)}
            {menu(project)}
          </div>
        }
      />
    </li>
  );

  const items = (list: ProjectSummary[], groupId: string | null) =>
    view === "cards" ? (
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-5">{list.map((project) => card(project, groupId))}</ul>
    ) : (
      <ul className="-mx-4 flex flex-col">{list.map((project) => row(project, groupId))}</ul>
    );

  return (
    <div className="flex min-h-dvh flex-col">
        <DsTopBar className="mb-5 pb-0">
          {/* On a phone the search wraps to its own row, 12px under the title, as on Posts. */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-3 px-5 py-3">
            <h1 className="min-w-0 flex-1 truncate text-p text-ds-fg">Projects</h1>
            {/* Phones put the search on its own row below. */}
            <DsSearch
              value={search}
              onValueChange={setSearch}
              placeholder="Search projects"
              aria-label="Search projects"
              className="order-last w-full sm:order-none sm:w-60"
            />
            <DsTooltip content="Cards">
              <DsButton
                variant="text"
                iconLeft={LayoutGrid}
                aria-label="Show as cards"
                current={view === "cards"}
                onClick={() => layout && change({ ...layout, view: "cards" })}
              />
            </DsTooltip>
            <DsTooltip content="List">
              <DsButton
                variant="text"
                iconLeft={List}
                aria-label="Show as a list"
                current={view === "list"}
                onClick={() => layout && change({ ...layout, view: "list" })}
              />
            </DsTooltip>
            {/* On a phone the two + buttons are only their icon, so the bar stays on one row. */}
            <DsButton iconLeft={Plus} aria-label="New group" onClick={() => setNaming({ id: null, name: "" })}>
              <span className="max-sm:sr-only">Group</span>
            </DsButton>
            {/* Like + Post on the posts list; always there, cards or not. */}
            <DsButton href={NEW_PROJECT_PATH} iconLeft={Plus} aria-label="New project">
              <span className="max-sm:sr-only">Project</span>
            </DsButton>
            <AdminMenuButton />
          </div>
        </DsTopBar>

      {/* The projects, and beside them the panel about all of them, under the top bar. */}
      <div className="flex flex-1 flex-col gap-ds-20 lg:flex-row">
      <div className="flex min-w-0 flex-1 flex-col">
        <ReadyForYou />
        {list === null || layout === null ? (
          // Loading: the posts list's spinner, in the middle of the page like the empty states.
          <div className="flex flex-1 items-center justify-center">
            <Loader2 aria-label="Loading projects" className="size-6 animate-spin text-ds-fg-subtle" />
          </div>
        ) : !showBrain && !showProjects ? (
          filtering ? (
            <DsEmptyState>No projects match that.</DsEmptyState>
          ) : (
            // With nothing yet, making one is the page's one call to action: the black button.
            <DsEmptyState
              action={
                <DsButton href={NEW_PROJECT_PATH} variant="primary" iconLeft={Plus}>
                  Project
                </DsButton>
              }
            >
              No projects yet.
            </DsEmptyState>
          )
        ) : (
          <div className="flex flex-col gap-ds-4 px-5 pb-5">
            {/* The brain's milestones stand on their own: they show when a search finds them even if no project matches. */}
            {showBrain && (
              <BrainMilestones
                state={brain.state}
                busy={brain.busy}
                projects={projects}
                query={query}
                onOpenProject={(slug) => openProject(slug, current)}
                onNow={brain.setNow}
                onMove={brain.move}
                onRetry={brain.reload}
              />
            )}
            {showProjects && sections.map(({ group, items: inSection }) =>
              group === null ? (
                // Above the groups: projects in none. Dropping here takes a project out of its group.
                (inSection.length > 0 || drag?.kind === "project") && (
                  <div key="ungrouped" {...dropZone({ groupId: null })} className="min-h-12 pb-ds-20">
                    {items(inSection, null)}
                  </div>
                )
              ) : filtering && inSection.length === 0 ? null : (
                <section
                  key={group.id}
                  draggable={!filtering}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    setDrag({ kind: "group", id: group.id });
                  }}
                  onDragEnd={() => setDrag(null)}
                  {...dropZone({ groupId: group.id })}
                  className={cn("flex flex-col", drag?.kind === "group" && drag.id === group.id && "opacity-40")}
                >
                  {/* One row across the page that lights up under the pointer, as in Linear: the row folds the
                      group, and its + and ⋮ sit at the right end, centred on it. */}
                  <div className="flex h-10 items-center gap-ds-4 rounded-ds-control px-ds-8 transition-colors hover:bg-ds-surface/40">
                    <button
                      type="button"
                      aria-expanded={!group.collapsed}
                      onClick={() => fold(group)}
                      className="flex h-full min-w-0 flex-1 items-center gap-ds-8 text-left text-p text-ds-fg ds-focus"
                    >
                      <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-ds-fg-subtle transition-transform", group.collapsed && "-rotate-90")} />
                      <span className="truncate">{group.name}</span>
                      <span className="text-ds-fg-subtle">{inSection.length}</span>
                    </button>
                    <DsTooltip content="New project here">
                      <DsButton variant="text" size="small" iconLeft={Plus} aria-label={`New project in ${group.name}`} href={`${NEW_PROJECT_PATH}?group=${group.id}`} />
                    </DsTooltip>
                    <DsDropdown>
                      <DsDropdownTrigger asChild>
                        <DsButton variant="text" size="small" iconLeft={MoreVertical} aria-label={`Actions for ${group.name}`} />
                      </DsDropdownTrigger>
                      <DsDropdownContent>
                        <DsDropdownItem iconLeft={Pencil} onSelect={() => setNaming({ id: group.id, name: group.name })}>
                          Rename
                        </DsDropdownItem>
                        <DsDropdownSeparator />
                        <DsDropdownItem tone="danger" iconLeft={Trash2} onSelect={() => deleteGroup(group)}>
                          Remove group
                        </DsDropdownItem>
                      </DsDropdownContent>
                    </DsDropdown>
                  </div>
                  {!group.collapsed && (
                    <div className="pt-ds-8 pb-ds-20">
                      {inSection.length > 0 ? (
                        items(inSection, group.id)
                      ) : (
                        <p className="px-ds-8 py-3 text-small text-ds-fg-subtle">Drag a project here.</p>
                      )}
                    </div>
                  )}
                </section>
              )
            )}
          </div>
        )}
      </div>

      {list && layout && (
        <PlannerPanel
          projects={projects}
          layout={layout}
          filter={filter}
          onFilter={setFilter}
          onFold={fold}
          onNewGroup={() => setNaming({ id: null, name: "" })}
        />
      )}
      </div>

      <DsDialog open={naming !== null} onOpenChange={(open) => !open && setNaming(null)} title={naming?.id ? "Rename group" : "New group"}>
        {naming && (
          <form
            className="flex flex-col gap-5"
            onSubmit={(e) => {
              e.preventDefault();
              saveGroupName();
            }}
          >
            <DsField label="Name">
              <DsInput
                value={naming.name}
                onChange={(e) => setNaming({ ...naming, name: e.target.value })}
                maxLength={PLANNER_GROUP_NAME_MAX}
                autoFocus
              />
            </DsField>
            <DsDialogActions>
              <DsButton type="submit" variant="primary" disabled={!naming.name.trim()}>
                Save
              </DsButton>
              <DsDialogCancel asChild>
                <DsButton>Cancel</DsButton>
              </DsDialogCancel>
            </DsDialogActions>
          </form>
        )}
      </DsDialog>

      <DsDialog open={renaming !== null} onOpenChange={(open) => !open && !savingName && setRenaming(null)} title="Rename project">
        {renaming && (
          <form
            className="flex flex-col gap-5"
            onSubmit={(e) => {
              e.preventDefault();
              saveName();
            }}
          >
            <DsField label="Name" description="It's the site's name too.">
              <DsInput
                value={renaming.name}
                onChange={(e) => setRenaming({ ...renaming, name: e.target.value })}
                maxLength={PROJECT_NAME_MAX}
                autoFocus
              />
            </DsField>
            <DsDialogActions>
              <DsButton type="submit" variant="primary" loading={savingName} disabled={!renaming.name.trim()}>
                Save
              </DsButton>
              <DsDialogCancel asChild>
                <DsButton disabled={savingName}>Cancel</DsButton>
              </DsDialogCancel>
            </DsDialogActions>
          </form>
        )}
      </DsDialog>
      {confirmDialog}
    </div>
  );
}

export default function HomePage() {
  // The search comes from the address, which needs a Suspense boundary.
  return (
    <Suspense fallback={null}>
      <HomeProjects />
    </Suspense>
  );
}

"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpRight, CalendarDays, ExternalLink, Flag, Minus, Pencil, Plus } from "lucide-react";
import {
  cn,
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
  DsField,
  DsInput,
} from "@beltechi/parabola";
import { BRAIN_NOW_MAX, matchName, stepNow, type BrainMilestone, type BrainMove } from "@/lib/brain/milestones";
import type { ProjectSummary } from "@/lib/cms/projects";
import { shortDay } from "./milestone";
import type { BrainState } from "./use-brain";

const SETTINGS_PATH = "/admin/settings";

/** The milestones a search finds: by the project's name or the sentence. */
function brainMatches(milestones: BrainMilestone[], query: string): BrainMilestone[] {
  return milestones.filter((m) => !query || m.title.toLowerCase().includes(query) || m.top.toLowerCase().includes(query));
}

/** Whether the brain's section has anything to show for this search: a milestone it finds, or an error to read. */
export function brainHasResults(state: BrainState, query: string): boolean {
  if (state.kind === "error" || state.kind === "rejected") return true;
  return state.kind === "ready" && brainMatches(state.milestones, query).length > 0;
}

/**
 * The brain's top milestones on Home, a section above the projects, in Rank
 * order: one card per brain project, its name large as a project's, then
 * three chips, as the project milestone chip is: the top milestone (the
 * sentence), Now (where it stands; its tray moves the number or edits it) and
 * By (the date). A Rank chip moves it up or down. A card whose name matches a
 * Darmio project's opens that project; any other opens the milestone on GitHub.
 * Every change is written back to the repo by the server.
 */
export function BrainMilestones({
  state,
  busy,
  projects,
  query,
  onOpenProject,
  onNow,
  onMove,
  onRetry,
}: {
  state: BrainState;
  busy: number | null;
  projects: ProjectSummary[];
  query: string;
  onOpenProject: (slug: string) => void;
  onNow: (number: number, now: string) => void;
  onMove: (number: number, move: BrainMove) => void;
  onRetry: () => void;
}) {
  const [editing, setEditing] = useState<BrainMilestone | null>(null);
  if (state.kind === "off" || state.kind === "loading") return null;

  const header = (
    <div className="flex h-10 items-center gap-ds-8 px-ds-8 text-p text-ds-fg">
      <span>Brain</span>
      {state.kind === "ready" && (
        <a
          href={`https://github.com/${state.repo}/milestones`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-w-0 items-center gap-1 truncate text-small text-ds-fg-subtle hover:opacity-70"
        >
          {state.repo}
          <ExternalLink aria-hidden className="size-3 shrink-0" />
        </a>
      )}
    </div>
  );

  if (state.kind === "error" || state.kind === "rejected") {
    return (
      <section className="flex flex-col pb-ds-20">
        {header}
        <div className="flex flex-wrap items-center gap-ds-8 px-ds-8 py-3 text-small text-ds-highlight">
          <span>Couldn&apos;t read the brain: {state.error}</span>
          {/* A refused token is fixed in Settings; anything else may pass on its own. */}
          {state.kind === "rejected" ? (
            <DsButton size="small" href={`${SETTINGS_PATH}#brain`}>
              Settings › Integrations › Brain
            </DsButton>
          ) : (
            <DsButton size="small" onClick={onRetry}>
              Try again
            </DsButton>
          )}
        </div>
      </section>
    );
  }

  const byName = new Map(projects.map((project) => [matchName(project.name), project]));
  const list = brainMatches(state.milestones, query);
  if (list.length === 0) return null;
  const all = state.milestones;
  const { canWrite } = state;

  return (
    <section className="flex flex-col pb-ds-20">
      {header}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-5 pt-ds-8">
        {list.map((milestone) => {
          const project = byName.get(matchName(milestone.title));
          // A Now without a leading number ("not reported") is only retyped, so its note is never written over.
          const up = stepNow(milestone.now, 1);
          const down = stepNow(milestone.now, -1);
          const place = all.findIndex((m) => m.number === milestone.number);
          const saving = busy === milestone.number;
          return (
            <li
              key={milestone.number}
              className={cn(
                "relative flex min-h-48 flex-col justify-between gap-ds-40 rounded-ds-lg bg-ds-surface-subtle p-5 transition-colors hover:bg-ds-surface/50",
                saving && "opacity-60"
              )}
            >
              <div className="flex min-w-0 flex-col gap-1">
                {project ? (
                  <button
                    type="button"
                    onClick={() => onOpenProject(project.slug)}
                    className="min-w-0 break-words text-left text-h2 text-ds-fg ds-focus-stretched after:absolute after:inset-0 after:rounded-ds-lg"
                  >
                    {milestone.title}
                  </button>
                ) : (
                  <a
                    href={milestone.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-w-0 break-words text-h2 text-ds-fg ds-focus-stretched after:absolute after:inset-0 after:rounded-ds-lg"
                  >
                    {milestone.title}
                  </a>
                )}
                <p className="truncate text-small text-ds-fg-subtle">{project ? "Opens the project" : "From the brain"}</p>
              </div>

              <div className="relative z-10 flex min-w-0 flex-col items-start gap-ds-8">
                {/* The sentence: whole in the tray, with a way to the milestone on GitHub. */}
                <DsDropdown>
                  <DsDropdownTrigger asChild>
                    <DsButton iconLeft={Flag} className="max-w-full min-w-0">
                      <span className="min-w-0 truncate">{milestone.top}</span>
                    </DsButton>
                  </DsDropdownTrigger>
                  <DsDropdownContent align="start">
                    <DsDropdownLabel>{milestone.top}</DsDropdownLabel>
                    <DsDropdownItem iconLeft={ExternalLink} onSelect={() => window.open(milestone.url, "_blank", "noopener")}>
                      Open in the brain
                    </DsDropdownItem>
                  </DsDropdownContent>
                </DsDropdown>

                <div className="flex max-w-full min-w-0 flex-wrap items-center gap-ds-8">
                  {/* Now: the number moves on from the tray, and the note after it is kept. Read-only without a token that writes. */}
                  {canWrite ? (
                    <DsDropdown>
                      <DsDropdownTrigger asChild>{nowChip(milestone, saving)}</DsDropdownTrigger>
                      <DsDropdownContent align="start">
                        {milestone.now && <DsDropdownLabel>{milestone.now}</DsDropdownLabel>}
                        {up !== null && down !== null && (
                          <>
                            <DsDropdownItem iconLeft={Plus} onSelect={() => onNow(milestone.number, up)}>
                              Add one
                            </DsDropdownItem>
                            <DsDropdownItem iconLeft={Minus} disabled={down === milestone.now} onSelect={() => onNow(milestone.number, down)}>
                              Take one away
                            </DsDropdownItem>
                            <DsDropdownSeparator />
                          </>
                        )}
                        <DsDropdownItem iconLeft={Pencil} onSelect={() => setEditing(milestone)}>
                          Edit Now
                        </DsDropdownItem>
                      </DsDropdownContent>
                    </DsDropdown>
                  ) : (
                    nowChip(milestone, false, true)
                  )}

                  {milestone.by && (
                    <DsButton iconLeft={CalendarDays} href={milestone.url} target="_blank" rel="noopener noreferrer" aria-label={`Due ${milestone.by}`}>
                      {shortDay(milestone.by)}
                    </DsButton>
                  )}

                  {canWrite ? (
                    <DsDropdown>
                      <DsDropdownTrigger asChild>{rankChip(milestone, saving)}</DsDropdownTrigger>
                      <DsDropdownContent align="start">
                        <DsDropdownItem iconLeft={ArrowUp} disabled={place <= 0} onSelect={() => onMove(milestone.number, "up")}>
                          Move up
                        </DsDropdownItem>
                        <DsDropdownItem iconLeft={ArrowDown} disabled={place >= all.length - 1} onSelect={() => onMove(milestone.number, "down")}>
                          Move down
                        </DsDropdownItem>
                        {project && (
                          <>
                            <DsDropdownSeparator />
                            <DsDropdownItem iconLeft={ArrowUpRight} onSelect={() => window.open(milestone.url, "_blank", "noopener")}>
                              Open in the brain
                            </DsDropdownItem>
                          </>
                        )}
                      </DsDropdownContent>
                    </DsDropdown>
                  ) : (
                    rankChip(milestone, false, true)
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {editing && (
        <NowDialog
          milestone={editing}
          onClose={() => setEditing(null)}
          onSave={(now) => {
            onNow(editing.number, now);
            setEditing(null);
          }}
        />
      )}
    </section>
  );
}

/** The Now chip. Read-only (the token can't write), it says so on hover and opens nothing. */
function nowChip(milestone: BrainMilestone, saving: boolean, readOnly = false) {
  return (
    <DsButton
      className={cn("max-w-full min-w-0", !milestone.now && "text-ds-fg-subtle")}
      disabled={saving}
      title={readOnly ? "Read-only: GitHub refuses writes unless the token has Issues: read and write" : undefined}
    >
      <span className="shrink-0 text-ds-fg-subtle">Now</span>
      <span className="min-w-0 truncate">{milestone.now ?? "Not set"}</span>
    </DsButton>
  );
}

function rankChip(milestone: BrainMilestone, saving: boolean, readOnly = false) {
  return (
    <DsButton
      disabled={saving}
      aria-label={`Rank of ${milestone.title}`}
      title={readOnly ? "Read-only: GitHub refuses writes unless the token has Issues: read and write" : undefined}
    >
      <span className="text-ds-fg-subtle">Rank</span>
      {milestone.rank ?? "–"}
    </DsButton>
  );
}

/** Now as text, typed by hand: the number, then any note ("3 paid · 1 application"). */
function NowDialog({ milestone, onClose, onSave }: { milestone: BrainMilestone; onClose: () => void; onSave: (now: string) => void }) {
  const [now, setNow] = useState(milestone.now ?? "");
  return (
    <DsDialog open onOpenChange={(open) => !open && onClose()} title={milestone.title}>
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (now.trim()) onSave(now.trim());
        }}
      >
        <DsField label="Now" description={milestone.top}>
          <DsInput value={now} onChange={(e) => setNow(e.target.value)} maxLength={BRAIN_NOW_MAX} placeholder="3 paid" autoFocus />
        </DsField>
        <DsDialogActions>
          <DsButton type="submit" variant="primary" disabled={!now.trim()}>
            Save
          </DsButton>
          <DsDialogCancel asChild>
            <DsButton>Cancel</DsButton>
          </DsDialogCancel>
        </DsDialogActions>
      </form>
    </DsDialog>
  );
}

"use client";

import { useEffect, useState } from "react";
import { Check, Minus, Pencil, Plus } from "lucide-react";
import {
  cn,
  DsButton,
  DsDatePicker,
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
  DsNumberInput,
  DsSelect,
} from "@beltechi/parabola";
import {
  PLAN_MILESTONE_MAX,
  PLAN_SOURCE_LABELS,
  planCurrent,
  planProgress,
  planReading,
  type PlanSource,
  type ProjectPlan,
} from "@/lib/cms/planner";
import type { KitOption } from "@/lib/newsletter/types";

const COUNT_MAX = 1_000_000_000;

/** `YYYY-MM-DD` as a day in this time zone, and back. */
const toDate = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const toDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
export const shortDay = (day: string) => toDate(day).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** How far a milestone is: a short line that fills left to right. Faint with nothing to count against. */
export function MilestoneLine({ plan, className }: { plan: ProjectPlan | undefined; className?: string }) {
  const progress = planProgress(plan);
  const share = progress ? progress.value / progress.max : 0;
  return (
    <span aria-hidden className={cn("relative h-1 w-5 shrink-0 overflow-hidden rounded-ds-pill bg-ds-fg/15", className)}>
      <span className="absolute inset-y-0 left-0 bg-ds-fg" style={{ width: `${share * 100}%` }} />
    </span>
  );
}

/** A milestone in a line: its sentence, then where its number stands. */
export function milestoneText(plan: ProjectPlan | undefined): string {
  return [plan?.milestone, plan?.target ? `${planCurrent(plan)}/${plan.target}` : null].filter(Boolean).join(" · ");
}

/** Where a read number came from and when: "from Kit · 14:05" (a day before the time when it isn't today). Null for a hand number. */
export function readingNote(plan: ProjectPlan | undefined, now = new Date()): string | null {
  const reading = planReading(plan);
  if (!reading || !plan?.source) return null;
  const at = new Date(reading.readAt);
  const time = at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const day = at.toDateString() === now.toDateString() ? "" : `${at.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} `;
  return `from ${PLAN_SOURCE_LABELS[plan.source.from]} · ${day}${time}`;
}

/**
 * A milestone as a chip, as Linear's are: a line that fills, the sentence,
 * the count and the date. Pressing it opens a tray to move the number on
 * (the tray stays open, so several steps are several clicks), mark it
 * reached, or edit it. With none, the chip adds one.
 */
export function MilestoneChip({
  project,
  plan,
  onPlan,
  className,
}: {
  /** The project's slug: its own Kit lists the tags a milestone can count. */
  project: string;
  plan: ProjectPlan | undefined;
  onPlan: (plan: ProjectPlan) => Promise<void>;
  className?: string;
}) {
  const [editing, setEditing] = useState(false);
  const text = milestoneText(plan);
  const note = readingNote(plan);
  const target = plan?.target ?? 0;
  const current = plan?.current ?? 0;
  const step = (by: number) => onPlan({ ...plan, current: Math.min(target, Math.max(0, current + by)) });

  // Parabola's default button, as + Group and + Project are: the line, the sentence (cut short, whole in the tray) and the date.
  const chip = (
    <DsButton
      onClick={(e) => {
        e.stopPropagation();
        if (!plan?.milestone) setEditing(true);
      }}
      className={cn("relative z-10 max-w-full min-w-0 self-start", !text && "text-ds-fg-subtle", className)}
    >
      <MilestoneLine plan={plan} />
      <span className="min-w-0 truncate">{text || "Add a milestone"}</span>
      {note && <span className="shrink-0 text-small text-ds-fg-subtle">{note}</span>}
      {plan?.date && <span className="shrink-0 text-ds-fg-subtle">{shortDay(plan.date)}</span>}
    </DsButton>
  );

  return (
    <>
      {plan?.milestone ? (
        <DsDropdown>
          <DsDropdownTrigger asChild>{chip}</DsDropdownTrigger>
          <DsDropdownContent align="start" onClick={(e) => e.stopPropagation()}>
            <DsDropdownLabel>{text}</DsDropdownLabel>
            {note && <DsDropdownLabel className="pt-0 text-ds-fg-subtle">{note}</DsDropdownLabel>}
            {/* A number read from a source isn't moved by hand. */}
            {target > 0 && !note && (
              <>
                {/* Moving the number keeps the tray open: three steps are three clicks. */}
                <DsDropdownItem iconLeft={Plus} disabled={current >= target} onSelect={(e) => (e.preventDefault(), step(1))}>
                  Add one
                </DsDropdownItem>
                <DsDropdownItem iconLeft={Minus} disabled={current <= 0} onSelect={(e) => (e.preventDefault(), step(-1))}>
                  Take one away
                </DsDropdownItem>
                <DsDropdownItem iconLeft={Check} disabled={current >= target} onSelect={() => onPlan({ ...plan, current: target })}>
                  Mark reached
                </DsDropdownItem>
                <DsDropdownSeparator />
              </>
            )}
            <DsDropdownItem iconLeft={Pencil} onSelect={() => setEditing(true)}>
              Edit milestone
            </DsDropdownItem>
          </DsDropdownContent>
        </DsDropdown>
      ) : (
        chip
      )}
      {editing && <MilestoneDialog project={project} plan={plan} onClose={() => setEditing(false)} onSave={onPlan} />}
    </>
  );
}

/** The milestone's sentence, where it stands, its target and its date, typed by hand. Saving sends the whole plan back. */
function MilestoneDialog({
  project,
  plan,
  onClose,
  onSave,
}: {
  project: string;
  plan: ProjectPlan | undefined;
  onClose: () => void;
  onSave: (plan: ProjectPlan) => Promise<void>;
}) {
  const [draft, setDraft] = useState({
    text: plan?.milestone ?? "",
    current: plan?.current ?? 0,
    target: plan?.target ?? 0,
    date: plan?.date ?? "",
    source: plan?.source ?? null,
  });
  const [saving, setSaving] = useState(false);
  const tags = useKitTags(project);

  async function save() {
    if (saving) return;
    setSaving(true);
    await onSave({
      ...plan,
      milestone: draft.text.trim() || undefined,
      current: draft.target ? draft.current : undefined,
      target: draft.target || undefined,
      date: draft.date || undefined,
      source: draft.source ?? undefined,
    });
    setSaving(false);
    onClose();
  }

  return (
    <DsDialog open onOpenChange={(open) => !open && !saving && onClose()} title="Milestone">
      <form
        className="flex flex-col gap-5"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <DsField label="Milestone">
          <DsInput
            value={draft.text}
            onChange={(e) => setDraft({ ...draft, text: e.target.value })}
            maxLength={PLAN_MILESTONE_MAX}
            placeholder="10 paid seats"
            autoFocus
          />
        </DsField>
        <DsField label="Number from" description={draft.source ? "Read when Home opens; the number below shows when it can't be." : undefined}>
          <DsSelect
            options={sourceOptions(tags, draft.source)}
            value={sourceValue(draft.source)}
            onValueChange={(value) => setDraft({ ...draft, source: toSource(value, tags, draft.source) })}
          />
        </DsField>
        <DsField label={draft.source ? "So far, by hand" : "So far"}>
          <DsNumberInput value={draft.current} onValueChange={(current) => setDraft({ ...draft, current })} max={COUNT_MAX} />
        </DsField>
        <DsField label="Target">
          <DsNumberInput value={draft.target} onValueChange={(target) => setDraft({ ...draft, target })} max={COUNT_MAX} />
        </DsField>
        <DsField label="By">
          <DsDatePicker
            placeholder="Add a date"
            value={draft.date ? toDate(draft.date) : null}
            onValueChange={(date) => setDraft({ ...draft, date: date ? toDay(date) : "" })}
          />
        </DsField>
        <DsDialogActions>
          <DsButton type="submit" variant="primary" loading={saving}>
            Save
          </DsButton>
          <DsDialogCancel asChild>
            <DsButton disabled={saving}>Cancel</DsButton>
          </DsDialogCancel>
        </DsDialogActions>
      </form>
    </DsDialog>
  );
}

const BY_HAND = "hand";
const KIT_ALL = "kit";

/** The project's own Kit tags, to count one (not the open project's); empty when its Kit isn't connected or can't be read. */
function useKitTags(project: string): KitOption[] {
  const [tags, setTags] = useState<KitOption[]>([]);
  useEffect(() => {
    let live = true;
    fetch(`/api/admin/projects/${encodeURIComponent(project)}/kit-tags`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => live && setTags(json?.data?.tags ?? []))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [project]);
  return tags;
}

const sourceValue = (source: PlanSource | null) => (!source ? BY_HAND : source.tag ? `kit:${source.tag.id}` : KIT_ALL);

function sourceOptions(tags: KitOption[], source: PlanSource | null) {
  // The chosen tag stays listed while the tags load, or when Kit can't be read.
  const listed = source?.tag && !tags.some((t) => t.id === source.tag?.id) ? [source.tag, ...tags] : tags;
  return [
    { value: BY_HAND, label: "Typed by hand" },
    { value: KIT_ALL, label: "Kit: all subscribers" },
    ...listed.map((tag) => ({ value: `kit:${tag.id}`, label: `Kit: tagged ${tag.name}` })),
  ];
}

function toSource(value: string, tags: KitOption[], was: PlanSource | null): PlanSource | null {
  if (value === BY_HAND) return null;
  if (value === KIT_ALL) return { from: "kit" };
  const id = Number(value.slice("kit:".length));
  const tag = tags.find((t) => t.id === id) ?? (was?.tag?.id === id ? was.tag : undefined);
  return tag ? { from: "kit", tag: { id: tag.id, name: tag.name } } : { from: "kit" };
}

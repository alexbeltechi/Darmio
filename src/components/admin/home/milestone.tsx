"use client";

import { useState } from "react";
import { createSaveQueue } from "@/lib/save-queue";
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
} from "@beltechi/parabola";
import { PLAN_MILESTONE_MAX, planProgress, type ProjectPlan } from "@/lib/cms/planner";

const COUNT_MAX = 1_000_000_000;

/** `YYYY-MM-DD` as a day in this time zone, and back. */
const toDate = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const toDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const shortDay = (day: string) => toDate(day).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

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
  return [plan?.milestone, plan?.target ? `${plan.current ?? 0}/${plan.target}` : null].filter(Boolean).join(" · ");
}

/**
 * A milestone as a chip, as Linear's are: a line that fills, the sentence,
 * the count and the date. Pressing it opens a tray to move the number on
 * (the tray stays open, so several steps are several clicks), mark it
 * reached, or edit it. With none, the chip adds one.
 */
export function MilestoneChip({
  plan,
  onPlan,
  className,
}: {
  plan: ProjectPlan | undefined;
  /** Only the parts that change; they land on the newest plan. */
  onPlan: (patch: ProjectPlan) => Promise<void>;
  className?: string;
}) {
  const [editing, setEditing] = useState(false);
  // The count shown while saves are out: several quick steps each build on the
  // last, and saves go one at a time, newest wins. Once they're all in, the
  // saved plan shows again.
  const [shown, setShown] = useState<number | null>(null);
  const [queue] = useState(() => createSaveQueue<() => Promise<void>>((save) => save()));
  const target = plan?.target ?? 0;
  const current = shown ?? plan?.current ?? 0;
  const text = milestoneText(plan && { ...plan, current });
  const save = (next: ProjectPlan) => {
    setShown(next.current ?? null);
    return queue.push(() => onPlan(next)).finally(() => setShown(null));
  };
  const step = (by: number) => void save({ current: Math.min(target, Math.max(0, current + by)) });

  // Parabola's default button, as + Group and + Project are: the line, the sentence (cut short, whole in the tray) and the date.
  const chip = (
    <DsButton
      onClick={(e) => {
        e.stopPropagation();
        if (!plan?.milestone) setEditing(true);
      }}
      className={cn("relative z-10 max-w-full min-w-0 self-start", !text && "text-ds-fg-subtle", className)}
    >
      <MilestoneLine plan={plan && { ...plan, current }} />
      <span className="min-w-0 truncate">{text || "Add a milestone"}</span>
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
            {target > 0 && (
              <>
                {/* Moving the number keeps the tray open: three steps are three clicks. */}
                <DsDropdownItem iconLeft={Plus} disabled={current >= target} onSelect={(e) => (e.preventDefault(), step(1))}>
                  Add one
                </DsDropdownItem>
                <DsDropdownItem iconLeft={Minus} disabled={current <= 0} onSelect={(e) => (e.preventDefault(), step(-1))}>
                  Take one away
                </DsDropdownItem>
                <DsDropdownItem iconLeft={Check} disabled={current >= target} onSelect={() => save({ current: target })}>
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
      {editing && <MilestoneDialog plan={plan} onClose={() => setEditing(false)} onSave={save} />}
    </>
  );
}

/** The milestone's sentence, where it stands, its target and its date, typed by hand. Saving sends the whole plan back. */
function MilestoneDialog({
  plan,
  onClose,
  onSave,
}: {
  plan: ProjectPlan | undefined;
  onClose: () => void;
  onSave: (plan: ProjectPlan) => Promise<void>;
}) {
  const [draft, setDraft] = useState({
    text: plan?.milestone ?? "",
    current: plan?.current ?? 0,
    target: plan?.target ?? 0,
    date: plan?.date ?? "",
  });
  const [saving, setSaving] = useState(false);

  async function save() {
    if (saving) return;
    setSaving(true);
    await onSave({
      milestone: draft.text.trim() || undefined,
      current: draft.target ? draft.current : undefined,
      target: draft.target || undefined,
      date: draft.date || undefined,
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
        <DsField label="So far">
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

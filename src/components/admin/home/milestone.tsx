"use client";

import { useState } from "react";
import { DsButton, DsDialog, DsDialogActions, DsDialogCancel, DsField, DsInput, DsNumberInput, cn } from "@beltechi/parabola";
import { PLAN_MILESTONE_MAX, planProgress, type ProjectPlan } from "@/lib/cms/planner";

const COUNT_MAX = 1_000_000_000;

/**
 * How far a milestone is, as a small ring that fills like a pie (as Linear
 * shows a project's progress): dashed with no target to count against,
 * full when it's reached. In the text colour.
 */
export function MilestoneRing({ plan, className }: { plan: ProjectPlan | undefined; className?: string }) {
  const progress = planProgress(plan);
  const share = progress ? progress.value / progress.max : 0;
  const angle = share * 2 * Math.PI;
  const x = 7 + 4 * Math.sin(angle);
  const y = 7 - 4 * Math.cos(angle);
  return (
    <svg viewBox="0 0 14 14" aria-hidden className={cn("size-3.5 shrink-0", className)}>
      <circle cx="7" cy="7" r="6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray={progress ? undefined : "2 2"} />
      {share >= 1 ? (
        <circle cx="7" cy="7" r="4" fill="currentColor" />
      ) : share > 0 ? (
        <path d={`M7 7 L7 3 A4 4 0 ${share > 0.5 ? 1 : 0} 1 ${x} ${y} Z`} fill="currentColor" />
      ) : null}
    </svg>
  );
}

/** A milestone in a line: its sentence, then where its number stands. */
export function milestoneText(plan: ProjectPlan | undefined): string {
  return [plan?.milestone, plan?.target ? `${plan.current ?? 0}/${plan.target}` : null].filter(Boolean).join(" · ");
}

/** A milestone as a chip that opens it: the ring, the sentence and the count. With none, an invitation to add one. */
export function MilestoneChip({ plan, onClick, className }: { plan: ProjectPlan | undefined; onClick: () => void; className?: string }) {
  const text = milestoneText(plan);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(
        // A long milestone wraps rather than being cut: on a card it's the one line that says where things stand.
        "relative z-10 inline-flex min-h-7 max-w-full min-w-0 items-start gap-ds-8 self-start rounded-ds-control px-ds-8 py-1 text-left text-small ds-focus transition-colors hover:bg-ds-surface",
        text ? "text-ds-fg" : "text-ds-fg-subtle",
        className
      )}
    >
      {/* On the first line, when the sentence wraps. */}
      <MilestoneRing plan={plan} className="mt-0.5" />
      <span className="min-w-0">{text || "Add a milestone"}</span>
    </button>
  );
}

/** The milestone's sentence, where it stands and its target, typed by hand. Saving sends the whole plan back. */
export function MilestoneDialog({
  plan,
  open,
  onOpenChange,
  onSave,
}: {
  plan: ProjectPlan | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (plan: ProjectPlan) => Promise<void>;
}) {
  const [draft, setDraft] = useState({ text: plan?.milestone ?? "", current: plan?.current ?? 0, target: plan?.target ?? 0 });
  const [saving, setSaving] = useState(false);

  async function save() {
    if (saving) return;
    setSaving(true);
    await onSave({
      ...plan,
      milestone: draft.text.trim() || undefined,
      current: draft.target ? draft.current : undefined,
      target: draft.target || undefined,
    });
    setSaving(false);
    onOpenChange(false);
  }

  return (
    <DsDialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)} title="Milestone">
      <form
        className="flex flex-col gap-5"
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

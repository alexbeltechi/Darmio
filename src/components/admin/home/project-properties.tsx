"use client";

import { useState } from "react";
import {
  Circle,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CirclePause,
  Flag,
  Folder,
  Minus,
  Signal,
  SignalHigh,
  SignalLow,
  SignalMedium,
  type LucideIcon,
} from "lucide-react";
import {
  DsButton,
  DsDatePicker,
  DsDialog,
  DsDialogActions,
  DsDialogCancel,
  DsDropdown,
  DsDropdownContent,
  DsDropdownRadioGroup,
  DsDropdownRadioItem,
  DsDropdownTrigger,
  DsField,
  DsInput,
  DsNumberInput,
  DsProgress,
} from "@beltechi/parabola";
import {
  PLAN_MILESTONE_MAX,
  PLAN_PRIORITIES,
  PLAN_PRIORITY_LABELS,
  PLAN_STATUSES,
  PLAN_STATUS_LABELS,
  planProgress,
  type PlannerGroup,
  type PlanPriority,
  type PlanStatus,
  type ProjectPlan,
} from "@/lib/cms/planner";
import type { ProjectSummary } from "@/lib/cms/projects";

export const STATUS_ICONS: Record<PlanStatus, LucideIcon> = {
  planned: CircleDashed,
  "in-progress": CircleDot,
  paused: CirclePause,
  done: CircleCheck,
};

const PRIORITY_ICONS: Record<PlanPriority, LucideIcon> = {
  none: Minus,
  low: SignalLow,
  medium: SignalMedium,
  high: SignalHigh,
  urgent: Signal,
};

const NO_GROUP = "none";
const COUNT_MAX = 1_000_000_000;

/** `YYYY-MM-DD` as a day in this time zone, and back. */
const toDate = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const toDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** A small muted title over a set of properties. */
function Heading({ children }: { children: React.ReactNode }) {
  return <h3 className="px-3 text-small text-ds-fg-subtle">{children}</h3>;
}

/** One property: a quiet button showing its value, which opens the choices. */
function Choice<T extends string>({
  label,
  icon,
  value,
  shown,
  options,
  onChange,
}: {
  label: string;
  icon: LucideIcon;
  value: T;
  shown: string;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <DsDropdown>
      <DsDropdownTrigger asChild>
        <DsButton variant="text" iconLeft={icon} aria-label={`${label}: ${shown}`} className="justify-start">
          {shown}
        </DsButton>
      </DsDropdownTrigger>
      <DsDropdownContent align="start">
        <DsDropdownRadioGroup value={value} onValueChange={(next) => onChange(next as T)}>
          {options.map((option) => (
            <DsDropdownRadioItem key={option.value} value={option.value}>
              {option.label}
            </DsDropdownRadioItem>
          ))}
        </DsDropdownRadioGroup>
      </DsDropdownContent>
    </DsDropdown>
  );
}

/**
 * A project's properties, beside Home's projects: no box and no line, only
 * space between it and the cards. Each property is a quiet button showing
 * its value; pressing one opens its choices. The milestone is a sentence and
 * a number against a target, typed by hand.
 */
export function ProjectProperties({
  project,
  groups,
  groupId,
  onPlan,
  onGroup,
  onOpen,
}: {
  project: ProjectSummary;
  groups: PlannerGroup[];
  groupId: string | null;
  onPlan: (plan: ProjectPlan) => Promise<void>;
  onGroup: (groupId: string | null) => void;
  onOpen: () => void;
}) {
  const plan = project.plan ?? {};
  const status = plan.status ?? "planned";
  const priority = plan.priority ?? "none";
  const progress = planProgress(plan);
  const set = (change: Partial<ProjectPlan>) => onPlan({ ...plan, ...change });

  const [milestone, setMilestone] = useState<{ text: string; current: number; target: number } | null>(null);
  const [saving, setSaving] = useState(false);
  async function saveMilestone() {
    if (!milestone || saving) return;
    setSaving(true);
    await set({
      milestone: milestone.text.trim() || undefined,
      current: milestone.target ? milestone.current : undefined,
      target: milestone.target || undefined,
    });
    setSaving(false);
    setMilestone(null);
  }

  return (
    <aside aria-label={`${project.name}: properties`} className="hidden w-72 shrink-0 lg:block">
      <div className="sticky top-0 flex flex-col gap-ds-20 py-3 pr-5">
        <div className="flex items-center justify-between gap-2 pl-3">
          <h2 className="min-w-0 truncate text-p text-ds-fg">{project.name}</h2>
          <DsButton onClick={onOpen}>Open</DsButton>
        </div>

        <div className="flex flex-col items-start gap-1">
          <Heading>Properties</Heading>
          <Choice
            label="Status"
            icon={STATUS_ICONS[status]}
            value={status}
            shown={PLAN_STATUS_LABELS[status]}
            options={PLAN_STATUSES.map((value) => ({ value, label: PLAN_STATUS_LABELS[value] }))}
            onChange={(value) => set({ status: value })}
          />
          <Choice
            label="Priority"
            icon={PRIORITY_ICONS[priority]}
            value={priority}
            shown={PLAN_PRIORITY_LABELS[priority]}
            options={PLAN_PRIORITIES.map((value) => ({ value, label: PLAN_PRIORITY_LABELS[value] }))}
            onChange={(value) => set({ priority: value })}
          />
          <div className="w-full pl-3 ds-fields-fill">
            <DsDatePicker
              aria-label="Date"
              placeholder="Add a date"
              value={plan.date ? toDate(plan.date) : null}
              onValueChange={(date) => set({ date: date ? toDay(date) : undefined })}
            />
          </div>
        </div>

        <div className="flex flex-col items-start gap-1">
          <Heading>Milestone</Heading>
          <DsButton
            variant="text"
            iconLeft={plan.milestone ? Flag : Circle}
            className="h-auto min-h-9 max-w-full justify-start py-2 text-left whitespace-normal"
            onClick={() => setMilestone({ text: plan.milestone ?? "", current: plan.current ?? 0, target: plan.target ?? 0 })}
          >
            {plan.milestone ?? "Add a milestone"}
          </DsButton>
          {progress && (
            <div className="w-full pl-3">
              <DsProgress
                value={progress.value}
                max={progress.max}
                label={plan.milestone ?? "Milestone"}
                description={`${plan.current ?? 0} of ${plan.target}`}
              />
            </div>
          )}
        </div>

        {groups.length > 0 && (
          <div className="flex flex-col items-start gap-1">
            <Heading>Group</Heading>
            <Choice
              label="Group"
              icon={Folder}
              value={groupId ?? NO_GROUP}
              shown={groups.find((group) => group.id === groupId)?.name ?? "No group"}
              options={[{ value: NO_GROUP, label: "No group" }, ...groups.map((group) => ({ value: group.id, label: group.name }))]}
              onChange={(value) => onGroup(value === NO_GROUP ? null : value)}
            />
          </div>
        )}
      </div>

      <DsDialog open={milestone !== null} onOpenChange={(open) => !open && !saving && setMilestone(null)} title="Milestone">
        {milestone && (
          <form
            className="flex flex-col gap-5"
            onSubmit={(e) => {
              e.preventDefault();
              saveMilestone();
            }}
          >
            <DsField label="Milestone">
              <DsInput
                value={milestone.text}
                onChange={(e) => setMilestone({ ...milestone, text: e.target.value })}
                maxLength={PLAN_MILESTONE_MAX}
                placeholder="10 paid seats"
                autoFocus
              />
            </DsField>
            <DsField label="So far">
              <DsNumberInput value={milestone.current} onValueChange={(current) => setMilestone({ ...milestone, current })} max={COUNT_MAX} />
            </DsField>
            <DsField label="Target">
              <DsNumberInput value={milestone.target} onValueChange={(target) => setMilestone({ ...milestone, target })} max={COUNT_MAX} />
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
        )}
      </DsDialog>
    </aside>
  );
}

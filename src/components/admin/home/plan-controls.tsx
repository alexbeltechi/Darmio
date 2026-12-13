"use client";

import {
  CircleCheck,
  CircleDashed,
  CircleDot,
  Globe,
  Lock,
  CirclePause,
  Minus,
  Signal,
  SignalHigh,
  SignalLow,
  SignalMedium,
  type LucideIcon,
} from "lucide-react";
import {
  DsButton,
  DsDropdown,
  DsDropdownContent,
  DsDropdownRadioGroup,
  DsDropdownRadioItem,
  DsDropdownTrigger,
  DsTooltip,
} from "@beltechi/parabola";
import {
  PLAN_PRIORITIES,
  PLAN_PRIORITY_LABELS,
  PLAN_STATUSES,
  PLAN_STATUS_LABELS,
  type PlanPriority,
  type PlanStatus,
} from "@/lib/cms/planner";
import { VISIBILITIES, VISIBILITY_LABELS, type Visibility } from "@/lib/cms/projects";

export const STATUS_ICONS: Record<PlanStatus, LucideIcon> = {
  planned: CircleDashed,
  "in-progress": CircleDot,
  paused: CirclePause,
  done: CircleCheck,
};

export const VISIBILITY_ICONS: Record<Visibility, LucideIcon> = { public: Globe, private: Lock };

export const PRIORITY_ICONS: Record<PlanPriority, LucideIcon> = {
  none: Minus,
  low: SignalLow,
  medium: SignalMedium,
  high: SignalHigh,
  urgent: Signal,
};

/** An icon button that shows a value and opens its choices, its name in a tooltip, as Linear's row icons do. */
function IconChoice<T extends string>({
  label,
  value,
  icons,
  labels,
  values,
  onChange,
}: {
  label: string;
  value: T;
  icons: Record<T, LucideIcon>;
  labels: Record<T, string>;
  values: readonly T[];
  onChange: (value: T) => void;
}) {
  return (
    <DsDropdown>
      <DsTooltip content={`${label}: ${labels[value]}`}>
        <DsDropdownTrigger asChild>
          <DsButton
            variant="text"
            size="small"
            iconLeft={icons[value]}
            aria-label={`${label}: ${labels[value]}`}
            className="relative z-10"
            onClick={(e) => e.stopPropagation()}
          />
        </DsDropdownTrigger>
      </DsTooltip>
      <DsDropdownContent align="start" onClick={(e) => e.stopPropagation()}>
        <DsDropdownRadioGroup value={value} onValueChange={(next) => onChange(next as T)}>
          {values.map((option) => (
            <DsDropdownRadioItem key={option} value={option}>
              {labels[option]}
            </DsDropdownRadioItem>
          ))}
        </DsDropdownRadioGroup>
      </DsDropdownContent>
    </DsDropdown>
  );
}

export function StatusButton({ value, onChange }: { value: PlanStatus; onChange: (value: PlanStatus) => void }) {
  return <IconChoice label="Status" value={value} icons={STATUS_ICONS} labels={PLAN_STATUS_LABELS} values={PLAN_STATUSES} onChange={onChange} />;
}

export function PriorityButton({ value, onChange }: { value: PlanPriority; onChange: (value: PlanPriority) => void }) {
  return (
    <IconChoice label="Priority" value={value} icons={PRIORITY_ICONS} labels={PLAN_PRIORITY_LABELS} values={PLAN_PRIORITIES} onChange={onChange} />
  );
}

/** Whether the site shows the project. Private projects never appear on it. */
export function VisibilityButton({ value, onChange }: { value: Visibility; onChange: (value: Visibility) => void }) {
  return <IconChoice label="Visibility" value={value} icons={VISIBILITY_ICONS} labels={VISIBILITY_LABELS} values={VISIBILITIES} onChange={onChange} />;
}

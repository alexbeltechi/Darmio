"use client";

import { Folder, FolderClosed, Plus } from "lucide-react";
import { cn, DsButton } from "@beltechi/parabola";
import {
  PLAN_PRIORITIES,
  PLAN_PRIORITY_LABELS,
  PLAN_STATUSES,
  PLAN_STATUS_LABELS,
  type PlannerGroup,
  type PlannerLayout,
  type PlanPriority,
  type PlanStatus,
} from "@/lib/cms/planner";
import type { ProjectSummary } from "@/lib/cms/projects";
import { PRIORITY_ICONS, STATUS_ICONS } from "./plan-controls";

export type PlannerFilter = { status: PlanStatus | null; priority: PlanPriority | null };

function Heading({ children }: { children: React.ReactNode }) {
  return <h3 className="px-3 text-small text-ds-fg-subtle">{children}</h3>;
}

/** A row in the panel: a quiet button, its count at the right end. */
function Row({
  icon: Icon,
  label,
  count,
  current,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  count: number;
  current?: boolean;
  onClick: () => void;
}) {
  return (
    <DsButton variant="text" current={current} onClick={onClick} className="w-full justify-start">
      <Icon className="size-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate text-left">{label}</span>
      <span className={cn("tabular-nums", !current && "text-ds-fg-subtle")}>{count}</span>
    </DsButton>
  );
}

/**
 * The panel beside Home's projects, about all of them, always there: under
 * the top bar, with only space between it and the cards, and it scrolls on
 * its own (on a phone it sits under the projects, full width). The groups (pressing one folds or opens it), then how many
 * projects have each status and priority (pressing one shows only those;
 * pressing it again shows all).
 */
export function PlannerPanel({
  projects,
  layout,
  filter,
  onFilter,
  onFold,
  onNewGroup,
}: {
  projects: ProjectSummary[];
  layout: PlannerLayout;
  filter: PlannerFilter;
  onFilter: (filter: PlannerFilter) => void;
  onFold: (group: PlannerGroup) => void;
  onNewGroup: () => void;
}) {
  const inGroup = (id: string) => projects.filter((project) => layout.placement[project.slug] === id).length;
  const statusOf = (project: ProjectSummary) => project.plan?.status ?? "planned";
  const priorityOf = (project: ProjectSummary) => project.plan?.priority ?? "none";

  return (
    <aside
      aria-label="All projects"
      className="px-5 pb-8 lg:sticky lg:top-[76px] lg:max-h-[calc(100dvh-76px)] lg:w-64 lg:shrink-0 lg:self-start lg:overflow-y-auto lg:pr-5 lg:pl-0 lg:pb-5"
    >
      <div className="flex flex-col gap-ds-20">
        <div className="flex flex-col gap-1">
          <Heading>Groups</Heading>
          {layout.groups.map((group) => (
            <Row
              key={group.id}
              icon={group.collapsed ? FolderClosed : Folder}
              label={group.name}
              count={inGroup(group.id)}
              onClick={() => onFold(group)}
            />
          ))}
          <DsButton variant="text" iconLeft={Plus} onClick={onNewGroup} className="justify-start text-ds-fg-subtle">
            New group
          </DsButton>
        </div>

        <div className="flex flex-col gap-1">
          <Heading>Status</Heading>
          {PLAN_STATUSES.map((status) => (
            <Row
              key={status}
              icon={STATUS_ICONS[status]}
              label={PLAN_STATUS_LABELS[status]}
              count={projects.filter((project) => statusOf(project) === status).length}
              current={filter.status === status}
              onClick={() => onFilter({ ...filter, status: filter.status === status ? null : status })}
            />
          ))}
        </div>

        <div className="flex flex-col gap-1">
          <Heading>Priority</Heading>
          {PLAN_PRIORITIES.filter((priority) => priority !== "none").map((priority) => (
            <Row
              key={priority}
              icon={PRIORITY_ICONS[priority]}
              label={PLAN_PRIORITY_LABELS[priority]}
              count={projects.filter((project) => priorityOf(project) === priority).length}
              current={filter.priority === priority}
              onClick={() => onFilter({ ...filter, priority: filter.priority === priority ? null : priority })}
            />
          ))}
        </div>
      </div>
    </aside>
  );
}

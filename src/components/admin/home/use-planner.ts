"use client";

import { useCallback, useEffect, useState } from "react";
import { dsToast } from "@beltechi/parabola";
import { EMPTY_PLANNER, type PlannerLayout } from "@/lib/cms/planner";

/**
 * How Home lays the projects out (null while loading), and a way to change
 * it: the page shows the change at once and the save follows; a save that
 * fails puts the old layout back and says so.
 */
export function usePlanner(): { layout: PlannerLayout | null; change: (next: PlannerLayout) => void } {
  const [layout, setLayout] = useState<PlannerLayout | null>(null);
  useEffect(() => {
    fetch("/api/admin/planner")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => setLayout(json?.data ?? EMPTY_PLANNER))
      .catch(() => setLayout(EMPTY_PLANNER));
  }, []);

  const change = useCallback(
    (next: PlannerLayout) => {
      const before = layout;
      setLayout(next);
      fetch("/api/admin/planner", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      })
        .then(async (res) => {
          if (!res.ok) throw new Error((await res.json()).error);
        })
        .catch((error) => {
          setLayout(before);
          dsToast.error("Couldn't save the layout", { description: error instanceof Error ? error.message : undefined });
        });
    },
    [layout]
  );
  return { layout, change };
}

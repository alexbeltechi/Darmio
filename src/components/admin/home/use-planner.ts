"use client";

import { useCallback, useEffect, useState } from "react";
import { dsToast } from "@beltechi/parabola";
import type { PlannerLayout } from "@/lib/cms/planner";
import { createSaveQueue } from "@/lib/save-queue";

async function putLayout(layout: PlannerLayout) {
  const res = await fetch("/api/admin/planner", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(layout),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "The server said no");
}

/**
 * How Home lays the projects out, and a way to change it: the page shows the
 * change at once and the save follows. Saves go one at a time, newest wins;
 * a save that fails puts the last saved layout back, unless a newer change
 * has replaced it. `layout` stays null until the stored one was read, so
 * nothing can save over it; a failed read sets `error` and `retry` reads again.
 */
export function usePlanner(): {
  layout: PlannerLayout | null;
  change: (next: PlannerLayout) => void;
  error: string | null;
  retry: () => void;
} {
  const [layout, setLayout] = useState<PlannerLayout | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // The last layout the server holds (null until it was read), and the saves on their way to it.
  const [{ saved, queue }] = useState(() => {
    const saved: { current: PlannerLayout | null } = { current: null };
    const queue = createSaveQueue<PlannerLayout>(
      async (next) => {
        await putLayout(next);
        saved.current = next;
      },
      (failure, _next, isLatest) => {
        if (isLatest) setLayout(saved.current);
        dsToast.error("Couldn't save the layout", { description: failure instanceof Error ? failure.message : undefined });
      }
    );
    return { saved, queue };
  });

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/planner")
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.data) throw new Error(json?.error ?? "Couldn't read the layout");
        return json.data as PlannerLayout;
      })
      .then((data) => {
        if (cancelled) return;
        saved.current = data;
        setLayout(data);
      })
      .catch((failure) => {
        if (!cancelled) setError(failure instanceof Error ? failure.message : "Couldn't read the layout");
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, saved]);

  const retry = useCallback(() => {
    setError(null);
    setAttempt((n) => n + 1);
  }, []);

  const change = useCallback(
    (next: PlannerLayout) => {
      if (saved.current === null) return;
      setLayout(next);
      void queue.push(next);
    },
    [saved, queue]
  );
  return { layout, change, error, retry };
}

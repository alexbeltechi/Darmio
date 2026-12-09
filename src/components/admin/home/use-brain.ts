"use client";

import { useCallback, useEffect, useState } from "react";
import { dsToast } from "@beltechi/parabola";
import type { BrainMilestone, BrainMove } from "@/lib/brain/milestones";

export type BrainState =
  | { kind: "loading" }
  /** No brain set up: Home shows projects only. */
  | { kind: "off" }
  | { kind: "error"; error: string }
  | { kind: "ready"; repo: string; milestones: BrainMilestone[] };

async function readBrain(res: Response): Promise<BrainState> {
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return { kind: "error", error: json.error || `GitHub didn't answer (${res.status})` };
  return json.data ? { kind: "ready", repo: json.data.repo, milestones: json.data.milestones } : { kind: "off" };
}

/**
 * The brain's top milestones for Home, read through the server (which holds
 * the token), and the two changes Home can make: a milestone's Now, and its
 * place in the Rank order. A change waits for GitHub, then shows the fresh list.
 */
export function useBrain() {
  const [state, setState] = useState<BrainState>({ kind: "loading" });
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(async (fresh = false) => {
    try {
      setState(await readBrain(await fetch(`/api/admin/brain/milestones${fresh ? "?fresh=1" : ""}`)));
    } catch (error) {
      setState({ kind: "error", error: error instanceof Error ? error.message : "Couldn't reach Darmio" });
    }
  }, []);
  useEffect(() => {
    // Deferred, so the first read doesn't set state in the effect's own pass.
    const id = window.setTimeout(() => load());
    return () => window.clearTimeout(id);
  }, [load]);

  const patch = useCallback(async (number: number, body: { now: string } | { move: BrainMove }) => {
    setBusy(number);
    try {
      const res = await fetch(`/api/admin/brain/milestones/${number}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const next = await readBrain(res);
      if (next.kind === "error") throw new Error(next.error);
      setState(next);
    } catch (error) {
      dsToast.error("Couldn't save to the brain", { description: error instanceof Error ? error.message : undefined });
    } finally {
      setBusy(null);
    }
  }, []);

  return {
    state,
    busy,
    reload: () => load(true),
    setNow: (number: number, now: string) => patch(number, { now }),
    move: (number: number, move: BrainMove) => patch(number, { move }),
  };
}

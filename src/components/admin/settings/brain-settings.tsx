"use client";

import { useEffect, useState } from "react";
import { BrainCircuit, ExternalLink } from "lucide-react";
import { DS_FIELDS_CLASS, DsButton, DsConfirmDialog, DsField, DsInput, DsPill, dsToast } from "@beltechi/parabola";
import type { BrainStatus } from "@/lib/brain/milestones";
import { AiInstructions } from "./settings-section";

const STATE_PILL: Record<BrainStatus["state"], { label: string; variant: "dark" | "light" | "highlight" }> = {
  connected: { label: "Connected", variant: "dark" },
  rejected: { label: "Token rejected", variant: "highlight" },
  unconfigured: { label: "Not set up", variant: "light" },
};

/** Where on GitHub a fine-grained token is made. */
const GITHUB_TOKENS_URL = "https://github.com/settings/personal-access-tokens/new";

async function readJson(res: Response) {
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
  return json;
}

/**
 * Settings → Integrations → Brain (anchored `#brain`): the GitHub repo that
 * holds the maker's brain. With it, Home shows the brain's top milestones by
 * Rank, and changing Now or the order there writes back to the repo. The
 * token is stored encrypted and never comes back to the browser. Without
 * one, Home is projects only.
 */
export function BrainSection() {
  const [status, setStatus] = useState<BrainStatus | null>(null);
  const [repo, setRepo] = useState("");
  const [token, setToken] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<"save" | "disconnect" | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  useEffect(() => {
    fetch("/api/admin/integrations/brain")
      .then(readJson)
      .then(({ data }) => setStatus(data))
      .catch((error) => console.error("Failed to load the brain's settings:", error));
  }, []);

  const save = async () => {
    setBusy("save");
    try {
      const { data } = await readJson(
        await fetch("/api/admin/integrations/brain", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ repo, token }),
        })
      );
      setStatus(data);
      setToken("");
      setEditing(false);
      dsToast("Brain connected", {
        description: `Home reads ${data.repo}. GitHub checks write access on the first change.`,
      });
    } catch (error) {
      dsToast("Couldn't connect the brain", { description: error instanceof Error ? error.message : undefined });
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async () => {
    setBusy("disconnect");
    try {
      await readJson(await fetch("/api/admin/integrations/brain", { method: "DELETE" }));
      setStatus({ state: "unconfigured" });
      dsToast("Brain disconnected");
    } catch (error) {
      dsToast("Couldn't disconnect the brain", { description: error instanceof Error ? error.message : undefined });
    } finally {
      setBusy(null);
      setConfirmDisconnect(false);
    }
  };

  const state = status?.state;
  const showFields = state === "unconfigured" || state === "rejected" || editing;

  return (
    <section id="brain" className="flex scroll-mt-6 flex-col gap-3">
      <div className="flex items-center gap-3">
        <BrainCircuit className="size-5 shrink-0 text-ds-fg" />
        <h3 className="flex min-w-0 flex-1 flex-col text-h3 text-ds-fg">
          Brain
          {state !== "unconfigured" && status?.repo && (
            <a
              href={`https://github.com/${status.repo}/milestones`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 self-start truncate text-small text-ds-fg-muted hover:opacity-70"
            >
              {status.repo}
              <ExternalLink aria-hidden className="size-3" />
            </a>
          )}
        </h3>
        {state && <DsPill variant={STATE_PILL[state].variant}>{STATE_PILL[state].label}</DsPill>}
      </div>

      <div className="flex flex-col gap-1 text-p text-ds-fg-muted">
        <p>
          A GitHub repo that holds your brain. Home shows the milestones there that carry a <code className="text-ds-fg">Top milestone:</code> line,
          ordered by <code className="text-ds-fg">Rank:</code>, with <code className="text-ds-fg">Now:</code> and <code className="text-ds-fg">By:</code>.
          Changing Now or the order on Home writes that one line back to the milestone.
        </p>
        {state === "rejected" && <p className="text-ds-highlight">{status?.error} Paste a token again.</p>}
        {state === "connected" && status?.canWrite === undefined && (
          <p>GitHub checks write access on the first change: the token&apos;s own permission isn&apos;t something it shows beforehand.</p>
        )}
        {state === "connected" && status?.canWrite === false && (
          <p className="text-ds-highlight">Read-only: GitHub refused a change, and it refuses writes unless the token has Issues: read and write. Replace the token to change Now and Rank from Home.</p>
        )}
      </div>

      {showFields && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className={DS_FIELDS_CLASS}>
            <DsField label="Repo">
              <DsInput value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/brain" autoComplete="off" />
            </DsField>
            <DsField label="Token" description="Stored encrypted, never shown again.">
              <DsInput type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="github_pat_…" autoComplete="off" />
            </DsField>
          </div>
          <div className="flex gap-2">
            <DsButton type="submit" variant="primary" disabled={!repo.trim() || !token.trim()} loading={busy === "save"}>
              {state === "connected" ? "Replace" : "Connect brain"}
            </DsButton>
            {editing && <DsButton onClick={() => setEditing(false)}>Cancel</DsButton>}
          </div>
        </form>
      )}

      {state && state !== "unconfigured" && (
        <div className="flex flex-wrap gap-2">
          {state === "connected" && !editing && (
            <DsButton
              onClick={() => {
                setRepo(status?.repo ?? "");
                setEditing(true);
              }}
            >
              Change repo or token
            </DsButton>
          )}
          <DsButton onClick={() => setConfirmDisconnect(true)} loading={busy === "disconnect"}>
            Disconnect
          </DsButton>
        </div>
      )}

      <AiInstructions prompts={[{ prompt: "Connect my brain repo to Darmio's planner: walk me through making a fine-grained GitHub token for it." }]}>
        <div className="flex flex-col gap-ds-8 text-p text-ds-fg-muted">
          <span>Or by hand:</span>
          <ol className="flex list-decimal flex-col gap-2 pl-5">
            <li>
              On GitHub, make a{" "}
              <a href={GITHUB_TOKENS_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-ds-fg underline underline-offset-2 hover:opacity-70">
                fine-grained token <ExternalLink className="size-3" />
              </a>{" "}
              for that one repo. Give it <strong className="text-ds-fg">Contents: read</strong> (the brain pages are read from the repo) and{" "}
              <strong className="text-ds-fg">Issues: read and write</strong> (milestones live there; GitHub refuses writes without it, and with read only
              Home shows the milestones but can&apos;t change them).
            </li>
            <li>Paste the repo as owner/name and the token here.</li>
          </ol>
        </div>
      </AiInstructions>

      <DsConfirmDialog
        open={confirmDisconnect}
        onOpenChange={(open) => !open && setConfirmDisconnect(false)}
        title="Disconnect the brain?"
        description="Home goes back to your projects only. Nothing in the repo changes; to revoke the token fully, delete it on GitHub."
        confirmLabel="Disconnect"
        destructive
        loading={busy === "disconnect"}
        onConfirm={disconnect}
      />
    </section>
  );
}

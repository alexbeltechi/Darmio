/**
 * MongoDB storage for the `integrations` collection: one document per
 * cross-posting platform (tokens encrypted) and one for the newsletter list
 * provider (its API key encrypted). Server only; the admin UI only ever sees
 * `ConnectionStatus` and `KitStatus`.
 */

import { getDb, getHubDb, getMongoClient, Collections } from "@/lib/db/mongodb";
import { decrypt, encrypt } from "@/lib/integrations/crypto";
import { AuthError, getCredentials, providers, type Account, type TokenSet } from "@/lib/integrations/providers";
import { PLATFORMS, type ConnectionStatus, type Platform } from "@/lib/integrations/types";
import type { KitOption, KitStatus } from "@/lib/newsletter/types";
import type { BrainStatus } from "@/lib/brain/milestones";
import type { BrainConfig } from "@/lib/brain/github";

interface ConnectionDoc {
  platform: Platform;
  accessToken: string; // encrypted
  refreshToken: string | null; // encrypted
  expiresAt: string | null;
  account: Account;
  connectedAt: string;
  checkedAt?: string;
  /** Set when the platform rejected the token or a refresh failed. */
  invalidAt?: string | null;
  error?: string | null;
}

// Refresh a little early, so a token doesn't run out mid-request.
const EXPIRY_MARGIN_MS = 5 * 60 * 1000;

async function collection() {
  const db = await getDb();
  return db.collection<ConnectionDoc>(Collections.INTEGRATIONS);
}

async function getDoc(platform: Platform): Promise<ConnectionDoc | null> {
  return (await collection()).findOne({ platform }, { projection: { _id: 0 } });
}

function isPastExpiry(doc: ConnectionDoc): boolean {
  return !!doc.expiresAt && new Date(doc.expiresAt).getTime() - EXPIRY_MARGIN_MS < Date.now();
}

function toStatus(platform: Platform, doc: ConnectionDoc | null): ConnectionStatus {
  if (!getCredentials(platform)) return { platform, state: "unconfigured" };
  if (!doc) return { platform, state: "disconnected" };

  const expired = !!doc.invalidAt || (isPastExpiry(doc) && !doc.refreshToken);
  return {
    platform,
    state: expired ? "expired" : "connected",
    account: { name: doc.account.name, handle: doc.account.handle, url: doc.account.url },
    connectedAt: doc.connectedAt,
    // A token with a refresh token renews itself; only show a date when it won't.
    expiresAt: doc.refreshToken ? null : doc.expiresAt,
    checkedAt: doc.checkedAt,
    error: expired ? doc.error || (doc.invalidAt ? "The platform rejected the token" : "The token expired") : undefined,
  };
}

export async function markExpired(platform: Platform, error: string): Promise<void> {
  const now = new Date().toISOString();
  await (await collection()).updateOne({ platform }, { $set: { invalidAt: now, checkedAt: now, error } });
}

export async function saveConnection(platform: Platform, tokens: TokenSet, account: Account): Promise<void> {
  const now = new Date().toISOString();
  const doc: ConnectionDoc = {
    platform,
    accessToken: encrypt(tokens.accessToken),
    refreshToken: tokens.refreshToken ? encrypt(tokens.refreshToken) : null,
    expiresAt: tokens.expiresAt,
    account,
    connectedAt: now,
    checkedAt: now,
    invalidAt: null,
    error: null,
  };
  await (await collection()).replaceOne({ platform }, doc, { upsert: true });
}

export async function deleteConnection(platform: Platform): Promise<void> {
  await (await collection()).deleteOne({ platform });
}

/**
 * A usable access token and the account it belongs to, refreshing it first
 * if it's about to run out. Null (and the connection marked expired) when
 * there's no way to get one without reconnecting.
 */
export async function getAccessToken(platform: Platform): Promise<{ accessToken: string; account: Account } | null> {
  const doc = await getDoc(platform);
  if (!doc || doc.invalidAt || !getCredentials(platform)) return null;

  let accessToken: string;
  let refreshToken: string | null;
  try {
    accessToken = decrypt(doc.accessToken);
    refreshToken = doc.refreshToken ? decrypt(doc.refreshToken) : null;
  } catch {
    // The secret the tokens were sealed with changed.
    await markExpired(platform, "Stored token can't be read; reconnect");
    return null;
  }

  if (!isPastExpiry(doc)) return { accessToken, account: doc.account };

  if (!refreshToken) {
    await markExpired(platform, "The token expired");
    return null;
  }

  try {
    const fresh = await providers[platform].refresh(refreshToken);
    await (await collection()).updateOne(
      { platform },
      {
        $set: {
          accessToken: encrypt(fresh.accessToken),
          // X rotates the refresh token; keep the old one if none came back.
          refreshToken: encrypt(fresh.refreshToken ?? refreshToken),
          expiresAt: fresh.expiresAt,
          checkedAt: new Date().toISOString(),
        },
      }
    );
    return { accessToken: fresh.accessToken, account: doc.account };
  } catch (error) {
    await markExpired(platform, error instanceof Error ? error.message : "Refreshing the token failed");
    return null;
  }
}

/** Every platform's status, from what's stored (no calls out). */
export async function getConnectionStatuses(): Promise<ConnectionStatus[]> {
  const docs = await (await collection()).find({}, { projection: { _id: 0 } }).toArray();
  return PLATFORMS.map((p) => toStatus(p, docs.find((d) => d.platform === p) ?? null));
}

/**
 * Check each connected token against its platform, so one revoked on the
 * platform's side shows as expired. Network trouble leaves it as it was.
 */
export async function verifyConnections(): Promise<ConnectionStatus[]> {
  await Promise.all(
    PLATFORMS.map(async (platform) => {
      const token = await getAccessToken(platform);
      if (!token) return;
      try {
        const account = await providers[platform].account(token.accessToken);
        await (await collection()).updateOne(
          { platform },
          { $set: { account: { ...token.account, ...account }, checkedAt: new Date().toISOString() } }
        );
      } catch (error) {
        if (error instanceof AuthError) await markExpired(platform, error.message);
      }
    })
  );
  return getConnectionStatuses();
}

// ─── Newsletter list provider (Kit) ─────────────────────────────────────────
// One document, keyed by `provider` rather than `platform`, so the platform
// queries above never see it.

interface KitDoc {
  provider: "kit";
  apiKey: string; // encrypted
  account: { name: string; email?: string };
  form: KitOption | null;
  tag: KitOption | null;
  connectedAt: string;
  checkedAt?: string;
  /** Set when Kit rejected the key. */
  invalidAt?: string | null;
  error?: string | null;
}

/** Kit's row in the current project's database, or in a named project's (`dbName`). */
async function kitCollection(dbName?: string) {
  const db = dbName ? (await getMongoClient()).db(dbName) : await getDb();
  return db.collection<KitDoc>(Collections.INTEGRATIONS);
}

async function getKitDoc(): Promise<KitDoc | null> {
  return (await kitCollection()).findOne({ provider: "kit" }, { projection: { _id: 0 } });
}

function toKitStatus(doc: KitDoc | null): KitStatus {
  if (!doc) return { state: "unconfigured" };
  return {
    state: doc.invalidAt ? "rejected" : "connected",
    account: doc.account,
    form: doc.form,
    tag: doc.tag,
    connectedAt: doc.connectedAt,
    checkedAt: doc.checkedAt,
    error: doc.invalidAt ? doc.error || "Kit rejected the API key" : undefined,
  };
}

export async function getKitStatus(): Promise<KitStatus> {
  return toKitStatus(await getKitDoc());
}

/** Store a key that `kitAccount` has just checked. A form and tag chosen before are kept. */
export async function saveKitKey(apiKey: string, account: KitDoc["account"]): Promise<KitStatus> {
  const now = new Date().toISOString();
  const previous = await getKitDoc();
  const doc: KitDoc = {
    provider: "kit",
    apiKey: encrypt(apiKey),
    account,
    form: previous?.form ?? null,
    tag: previous?.tag ?? null,
    connectedAt: now,
    checkedAt: now,
    invalidAt: null,
    error: null,
  };
  await (await kitCollection()).replaceOne({ provider: "kit" }, doc, { upsert: true });
  return toKitStatus(doc);
}

/** Which form sign-ups join and which tag they get. `null` clears one. */
export async function saveKitChoice(choice: { form?: KitOption | null; tag?: KitOption | null }): Promise<KitStatus> {
  const $set: Partial<KitDoc> = {};
  if (choice.form !== undefined) $set.form = choice.form;
  if (choice.tag !== undefined) $set.tag = choice.tag;
  const result = await (await kitCollection()).findOneAndUpdate(
    { provider: "kit" },
    { $set },
    { returnDocument: "after", projection: { _id: 0 } }
  );
  if (!result) throw new Error("Paste a Kit API key first");
  return toKitStatus(result);
}

/** Mark the current project's Kit key rejected, or a named project's (`dbName`). */
export async function markKitRejected(error: string, dbName?: string): Promise<void> {
  const now = new Date().toISOString();
  await (await kitCollection(dbName)).updateOne({ provider: "kit" }, { $set: { invalidAt: now, checkedAt: now, error } });
}

export async function deleteKit(): Promise<void> {
  await (await kitCollection()).deleteOne({ provider: "kit" });
}

/**
 * The stored key, decrypted, with the chosen form and tag. Null when there's
 * no usable key (none stored, rejected, or sealed with a secret that changed,
 * which marks it rejected).
 */
export async function getKitConfig(): Promise<{ apiKey: string; form: KitOption | null; tag: KitOption | null } | null> {
  const doc = await getKitDoc();
  if (!doc || doc.invalidAt) return null;
  try {
    return { apiKey: decrypt(doc.apiKey), form: doc.form, tag: doc.tag };
  } catch {
    await markKitRejected("Stored key can't be read; paste it again");
    return null;
  }
}

/**
 * A given project's Kit key, for reading its counts on Home whichever project
 * is open, with what names that connection (the project and when its key was
 * pasted), so a reading is never taken for one connection and kept for another.
 */
export async function getKitKeyIn(dbName: string): Promise<{ apiKey: string; connection: string } | null> {
  const doc = await (await kitCollection(dbName)).findOne({ provider: "kit" }, { projection: { _id: 0 } });
  if (!doc || doc.invalidAt) return null;
  try {
    return { apiKey: decrypt(doc.apiKey), connection: `${dbName}@${doc.connectedAt}` };
  } catch {
    await markKitRejected("Stored key can't be read; paste it again", dbName);
    return null;
  }
}

// ─── The brain (a GitHub repo the planner reads) ────────────────────────────
// In the hub, not a project's database: the planner is about every project,
// so one brain serves them all. Its own collection, which the hub keeps when
// the project sharing its database is deleted (`hub-only.ts`).

interface BrainDoc {
  provider: "brain";
  repo: string;
  token: string; // encrypted
  /** Whether the token may write: missing until the first change, then what GitHub answered to the latest one. */
  canWrite?: boolean;
  connectedAt: string;
  /** Set when GitHub rejected the token, or it can't be read. */
  invalidAt?: string | null;
  error?: string | null;
}

async function brainCollection() {
  return (await getHubDb()).collection<BrainDoc>(Collections.BRAIN);
}

async function getBrainDoc(): Promise<BrainDoc | null> {
  return (await brainCollection()).findOne({ provider: "brain" }, { projection: { _id: 0 } });
}

function toBrainStatus(doc: BrainDoc | null): BrainStatus {
  if (!doc) return { state: "unconfigured" };
  return {
    state: doc.invalidAt ? "rejected" : "connected",
    repo: doc.repo,
    connectedAt: doc.connectedAt,
    canWrite: doc.canWrite,
    error: doc.invalidAt ? doc.error || "GitHub rejected the token" : undefined,
  };
}

export async function getBrainStatus(): Promise<BrainStatus> {
  return toBrainStatus(await getBrainDoc());
}

/** Store a repo and token that `checkBrainRepo` has just opened. Whether it may write is found out by the first change. */
export async function saveBrain(repo: string, token: string): Promise<BrainStatus> {
  const doc: BrainDoc = { provider: "brain", repo, token: encrypt(token), connectedAt: new Date().toISOString(), invalidAt: null, error: null };
  await (await brainCollection()).replaceOne({ provider: "brain" }, doc, { upsert: true });
  return toBrainStatus(doc);
}

/** What GitHub answered to the latest change: false shows Home read-only until a change goes through (by an agent, or after a new token). */
export async function setBrainCanWrite(canWrite: boolean): Promise<void> {
  await (await brainCollection()).updateOne({ provider: "brain", canWrite: { $ne: canWrite } }, { $set: { canWrite } });
}

export async function markBrainRejected(error: string): Promise<void> {
  await (await brainCollection()).updateOne({ provider: "brain" }, { $set: { invalidAt: new Date().toISOString(), error } });
}

export async function deleteBrain(): Promise<void> {
  await (await brainCollection()).deleteOne({ provider: "brain" });
}

/** The repo and the token, decrypted, and whether it may write. Null when the brain isn't set up or its token was rejected (`getBrainStatus` says which). */
export async function getBrainConfig(): Promise<(BrainConfig & { canWrite?: boolean }) | null> {
  const doc = await getBrainDoc();
  if (!doc || doc.invalidAt) return null;
  try {
    return { repo: doc.repo, token: decrypt(doc.token), canWrite: doc.canWrite };
  } catch {
    await markBrainRejected("The stored token can't be read; paste it again");
    return null;
  }
}

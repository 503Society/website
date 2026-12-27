import { toAsciiDigits } from "./jalali.ts";

const ADMIN_CONFIG_KV_KEY = "config:admins";

interface AdminConfigRecord {
  admins: string[];
  seedSignature: string;
  updatedAt: string;
}

export type AddAdminResult =
  | { status: "added"; id: string; admins: string[] }
  | { status: "exists"; id: string; admins: string[] }
  | { status: "invalid" };

export type RemoveAdminResult =
  | { status: "removed"; id: string; admins: string[] }
  | { status: "protected_head_admin"; id: string; admins: string[] }
  | { status: "not_found"; id: string; admins: string[] }
  | { status: "invalid" };

/**
 * Parses whitespace-, comma-, or semicolon-separated Telegram numeric user IDs.
 */
export function parseUserIdList(raw?: string): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  for (const part of raw.split(/[\s,;]+/)) {
    const normalized = toAsciiDigits(part).trim();
    if (/^[1-9]\d{0,19}$/.test(normalized)) {
      seen.add(normalized);
    }
  }
  return Array.from(seen);
}

/**
 * Normalizes and validates a single Telegram numeric user ID (supports Persian/Arabic digits).
 */
export function normalizeTelegramUserId(raw?: string | number | null): string | null {
  if (raw === undefined || raw === null) return null;
  const ascii = toAsciiDigits(String(raw)).trim();
  if (!/^[1-9]\d{0,19}$/.test(ascii)) return null;
  return ascii;
}

export function getHeadAdminIds(env: Pick<Env, "HEAD_ADMIN_USER_IDS">): string[] {
  return parseUserIdList(env.HEAD_ADMIN_USER_IDS);
}

export function isHeadAdminUser(env: Pick<Env, "HEAD_ADMIN_USER_IDS">, userId?: number | string): boolean {
  const normalized = normalizeTelegramUserId(userId);
  if (!normalized) return false;
  return getHeadAdminIds(env).includes(normalized);
}

function buildSeedSignature(
  env: Pick<Env, "ADMIN_USER_IDS" | "HEAD_ADMIN_USER_IDS">
): { seedAdmins: string[]; headAdmins: string[]; signature: string } {
  const headAdmins = getHeadAdminIds(env);
  const seedAdmins = parseUserIdList(env.ADMIN_USER_IDS);
  const sortedSeeds = [...seedAdmins].sort().join(",");
  const sortedHeads = [...headAdmins].sort().join(",");
  return {
    seedAdmins,
    headAdmins,
    signature: `admins:${sortedSeeds}|heads:${sortedHeads}`
  };
}

function uniqueMerge(primary: string[], secondary: string[]): string[] {
  return Array.from(new Set([...primary, ...secondary]));
}

type AdminEnv = Pick<Env, "BOT_STATE_KV" | "ADMIN_USER_IDS" | "HEAD_ADMIN_USER_IDS">;

async function loadOrInitAdminConfig(env: AdminEnv): Promise<AdminConfigRecord> {
  const { seedAdmins, headAdmins, signature } = buildSeedSignature(env);
  const stored = await env.BOT_STATE_KV.get<AdminConfigRecord>(ADMIN_CONFIG_KV_KEY, "json");

  if (stored && Array.isArray(stored.admins) && stored.seedSignature === signature) {
    return {
      admins: uniqueMerge(headAdmins, stored.admins),
      seedSignature: signature,
      updatedAt: stored.updatedAt || new Date().toISOString()
    };
  }

  const initial: AdminConfigRecord = {
    admins: uniqueMerge(headAdmins, seedAdmins),
    seedSignature: signature,
    updatedAt: new Date().toISOString()
  };
  await env.BOT_STATE_KV.put(ADMIN_CONFIG_KV_KEY, JSON.stringify(initial));
  return initial;
}

export async function getAdminList(env: AdminEnv): Promise<string[]> {
  const record = await loadOrInitAdminConfig(env);
  return record.admins;
}

export async function isAdminUser(env: AdminEnv, userId?: number | string): Promise<boolean> {
  const normalized = normalizeTelegramUserId(userId);
  if (!normalized) return false;
  if (isHeadAdminUser(env, normalized)) return true;
  const admins = await getAdminList(env);
  return admins.includes(normalized);
}

export async function addAdminUser(env: AdminEnv, rawId: string | number): Promise<AddAdminResult> {
  const id = normalizeTelegramUserId(rawId);
  if (!id) return { status: "invalid" };

  const record = await loadOrInitAdminConfig(env);
  if (record.admins.includes(id)) {
    return { status: "exists", id, admins: record.admins };
  }

  const nextAdmins = [...record.admins, id];
  const updated: AdminConfigRecord = {
    admins: nextAdmins,
    seedSignature: record.seedSignature,
    updatedAt: new Date().toISOString()
  };
  await env.BOT_STATE_KV.put(ADMIN_CONFIG_KV_KEY, JSON.stringify(updated));
  return { status: "added", id, admins: nextAdmins };
}

export async function removeAdminUser(env: AdminEnv, rawId: string | number): Promise<RemoveAdminResult> {
  const id = normalizeTelegramUserId(rawId);
  if (!id) return { status: "invalid" };

  const record = await loadOrInitAdminConfig(env);
  if (isHeadAdminUser(env, id)) {
    return { status: "protected_head_admin", id, admins: record.admins };
  }

  if (!record.admins.includes(id)) {
    return { status: "not_found", id, admins: record.admins };
  }

  const nextAdmins = record.admins.filter((item) => item !== id);
  const updated: AdminConfigRecord = {
    admins: nextAdmins,
    seedSignature: record.seedSignature,
    updatedAt: new Date().toISOString()
  };
  await env.BOT_STATE_KV.put(ADMIN_CONFIG_KV_KEY, JSON.stringify(updated));
  return { status: "removed", id, admins: nextAdmins };
}

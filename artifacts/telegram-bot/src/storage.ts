import type { Env, UserSettings, Language, SummaryLength } from "./types.ts";
import { DEFAULT_USER_SETTINGS } from "./types.ts";

const KEY_SETTINGS = (userId: number) => `user:${userId}:settings`;
const KEY_HISTORY = (userId: number, ts: number) => `user:${userId}:history:${ts}`;

// ── User Settings ─────────────────────────────────────────────────────────────

export async function getUserSettings(env: Env, userId: number): Promise<UserSettings> {
  try {
    const raw = await env.BOT_KV.get(KEY_SETTINGS(userId), "json");
    if (!raw) return { ...DEFAULT_USER_SETTINGS };
    return { ...DEFAULT_USER_SETTINGS, ...(raw as Partial<UserSettings>) };
  } catch {
    return { ...DEFAULT_USER_SETTINGS };
  }
}

export async function saveUserSettings(env: Env, userId: number, settings: UserSettings): Promise<void> {
  await env.BOT_KV.put(KEY_SETTINGS(userId), JSON.stringify(settings), {
    expirationTtl: 60 * 60 * 24 * 365, // 1 year
  });
}

export async function updateUserLanguage(env: Env, userId: number, language: Language): Promise<void> {
  const settings = await getUserSettings(env, userId);
  settings.language = language;
  await saveUserSettings(env, userId, settings);
}

export async function updateSummaryLength(env: Env, userId: number, length: SummaryLength): Promise<void> {
  const settings = await getUserSettings(env, userId);
  settings.summaryLength = length;
  await saveUserSettings(env, userId, settings);
}

export async function updateStoreHistory(env: Env, userId: number, store: boolean): Promise<void> {
  const settings = await getUserSettings(env, userId);
  settings.storeHistory = store;
  await saveUserSettings(env, userId, settings);
}

// ── Usage Tracking ────────────────────────────────────────────────────────────

export async function incrementUsage(env: Env, userId: number): Promise<void> {
  const settings = await getUserSettings(env, userId);
  settings.usageCount = (settings.usageCount || 0) + 1;
  settings.lastUsage = Math.floor(Date.now() / 1000);
  await saveUserSettings(env, userId, settings);
}

// ── Rate Limiting ─────────────────────────────────────────────────────────────

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetInSeconds: number;
}

export async function checkRateLimit(
  env: Env,
  userId: number,
  maxRequests: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const now = Math.floor(Date.now() / 1000);
  const settings = await getUserSettings(env, userId);

  // Reset window if expired
  if (now >= settings.rateLimitReset) {
    settings.rateLimitCount = 0;
    settings.rateLimitReset = now + windowSeconds;
  }

  const remaining = Math.max(0, maxRequests - settings.rateLimitCount);
  const resetInSeconds = Math.max(0, settings.rateLimitReset - now);

  if (settings.rateLimitCount >= maxRequests) {
    await saveUserSettings(env, userId, settings);
    return { allowed: false, remaining: 0, resetInSeconds };
  }

  settings.rateLimitCount += 1;
  await saveUserSettings(env, userId, settings);

  return {
    allowed: true,
    remaining: remaining - 1,
    resetInSeconds,
  };
}

// ── History Storage ───────────────────────────────────────────────────────────

export interface HistoryEntry {
  ts: number;
  input: string;
  summary: string;
  language: Language;
}

export async function saveHistory(env: Env, userId: number, entry: HistoryEntry): Promise<void> {
  await env.BOT_KV.put(KEY_HISTORY(userId, entry.ts), JSON.stringify(entry), {
    expirationTtl: 60 * 60 * 24 * 30, // 30 days
  });
}

export async function getRecentHistory(env: Env, userId: number): Promise<HistoryEntry[]> {
  const list = await env.BOT_KV.list({ prefix: `user:${userId}:history:` });
  const entries: HistoryEntry[] = [];
  for (const key of list.keys.slice(-10)) {
    const raw = await env.BOT_KV.get(key.name, "json");
    if (raw) entries.push(raw as HistoryEntry);
  }
  return entries.reverse();
}

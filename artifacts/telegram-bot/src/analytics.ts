import type { Env, Language } from "./types.ts";

// ── KV Key Constants ──────────────────────────────────────────────────────────
const KEY_TOTALS = "analytics:totals";
const KEY_USERS = "analytics:users";
const KEY_RECENT_SUMMARIES = "analytics:recent_summaries";
const KEY_RATE_LIMIT_EVENTS = "analytics:rate_limit_events";

// ── Analytics Shapes ──────────────────────────────────────────────────────────
export interface AnalyticsTotals {
  requests: number;
  rateLimitEvents: number;
  urlFetches: number;
  commandsHandled: number;
}

export interface TrackedUser {
  id: number;
  name: string;
  username?: string;
  usageCount: number;
  lastUsage: number;
  language: Language;
}

export interface RecentSummary {
  ts: number;
  userId: number;
  userName: string;
  inputSnippet: string;
  overview: string;
  language: Language;
  summaryLength: string;
  isUrl: boolean;
  readingTimeMin: number;
}

export interface RateLimitEvent {
  ts: number;
  userId: number;
  userName: string;
  resetInSeconds: number;
}

// ── Totals ────────────────────────────────────────────────────────────────────
async function getTotals(env: Env): Promise<AnalyticsTotals> {
  const raw = await env.BOT_KV.get(KEY_TOTALS, "json");
  return (raw as AnalyticsTotals | null) ?? { requests: 0, rateLimitEvents: 0, urlFetches: 0, commandsHandled: 0 };
}

async function saveTotals(env: Env, totals: AnalyticsTotals): Promise<void> {
  await env.BOT_KV.put(KEY_TOTALS, JSON.stringify(totals));
}

// ── Track Events ──────────────────────────────────────────────────────────────
export async function trackRequest(env: Env): Promise<void> {
  try {
    const totals = await getTotals(env);
    totals.requests += 1;
    await saveTotals(env, totals);
  } catch { /* non-critical */ }
}

export async function trackUrlFetch(env: Env): Promise<void> {
  try {
    const totals = await getTotals(env);
    totals.urlFetches += 1;
    await saveTotals(env, totals);
  } catch { /* non-critical */ }
}

export async function trackCommand(env: Env): Promise<void> {
  try {
    const totals = await getTotals(env);
    totals.commandsHandled += 1;
    await saveTotals(env, totals);
  } catch { /* non-critical */ }
}

export async function trackRateLimitEvent(
  env: Env,
  userId: number,
  userName: string,
  resetInSeconds: number
): Promise<void> {
  try {
    const totals = await getTotals(env);
    totals.rateLimitEvents += 1;
    await saveTotals(env, totals);

    const events = await getRateLimitEvents(env);
    events.unshift({ ts: Math.floor(Date.now() / 1000), userId, userName, resetInSeconds });
    await env.BOT_KV.put(KEY_RATE_LIMIT_EVENTS, JSON.stringify(events.slice(0, 50)));
  } catch { /* non-critical */ }
}

export async function trackSummary(env: Env, entry: RecentSummary): Promise<void> {
  try {
    const summaries = await getRecentSummaries(env);
    summaries.unshift(entry);
    await env.BOT_KV.put(KEY_RECENT_SUMMARIES, JSON.stringify(summaries.slice(0, 50)));
  } catch { /* non-critical */ }
}

export async function upsertTrackedUser(env: Env, user: TrackedUser): Promise<void> {
  try {
    const users = await getTrackedUsers(env);
    const idx = users.findIndex((u) => u.id === user.id);
    if (idx >= 0) {
      users[idx] = user;
    } else {
      users.push(user);
    }
    // Sort by lastUsage desc, keep top 200
    users.sort((a, b) => b.lastUsage - a.lastUsage);
    await env.BOT_KV.put(KEY_USERS, JSON.stringify(users.slice(0, 200)));
  } catch { /* non-critical */ }
}

// ── Readers ───────────────────────────────────────────────────────────────────
export async function getAnalyticsTotals(env: Env): Promise<AnalyticsTotals> {
  return getTotals(env);
}

export async function getTrackedUsers(env: Env): Promise<TrackedUser[]> {
  const raw = await env.BOT_KV.get(KEY_USERS, "json");
  return (raw as TrackedUser[] | null) ?? [];
}

export async function getRecentSummaries(env: Env): Promise<RecentSummary[]> {
  const raw = await env.BOT_KV.get(KEY_RECENT_SUMMARIES, "json");
  return (raw as RecentSummary[] | null) ?? [];
}

export async function getRateLimitEvents(env: Env): Promise<RateLimitEvent[]> {
  const raw = await env.BOT_KV.get(KEY_RATE_LIMIT_EVENTS, "json");
  return (raw as RateLimitEvent[] | null) ?? [];
}

// ── Computed Stats ────────────────────────────────────────────────────────────
export function countActiveUsers(users: TrackedUser[], withinSeconds = 86400): number {
  const cutoff = Math.floor(Date.now() / 1000) - withinSeconds;
  return users.filter((u) => u.lastUsage >= cutoff).length;
}

export function countTodaySummaries(summaries: RecentSummary[]): number {
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const cutoff = Math.floor(startOfDay.getTime() / 1000);
  return summaries.filter((s) => s.ts >= cutoff).length;
}

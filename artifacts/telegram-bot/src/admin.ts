import type { Env, LogContext } from "./types.ts";
import { log } from "./utils.ts";
import {
  getAnalyticsTotals,
  getTrackedUsers,
  getRecentSummaries,
  getRateLimitEvents,
  countActiveUsers,
  countTodaySummaries,
} from "./analytics.ts";

// ── Auth ──────────────────────────────────────────────────────────────────────
function isAuthorized(request: Request, env: Env): boolean {
  if (!env.ADMIN_KEY) return false;
  // Accept via query param or Authorization header
  const url = new URL(request.url);
  const queryKey = url.searchParams.get("key");
  const headerKey = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  return queryKey === env.ADMIN_KEY || headerKey === env.ADMIN_KEY;
}

// ── Handler ───────────────────────────────────────────────────────────────────
export async function handleAdmin(request: Request, env: Env, ctx: LogContext): Promise<Response> {
  if (!isAuthorized(request, env)) {
    log(ctx, "WARN", "Admin access denied — invalid or missing key");
    return new Response(unauthorizedPage(), {
      status: 401,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  // JSON API endpoint for live refresh
  const url = new URL(request.url);
  if (url.pathname === "/admin/api") {
    return handleAdminApi(env, ctx);
  }

  log(ctx, "INFO", "Admin dashboard accessed");

  try {
    const [totals, users, summaries, rateLimitEvents] = await Promise.all([
      getAnalyticsTotals(env),
      getTrackedUsers(env),
      getRecentSummaries(env),
      getRateLimitEvents(env),
    ]);

    const activeUsers24h = countActiveUsers(users, 86400);
    const activeUsers1h = countActiveUsers(users, 3600);
    const todaySummaries = countTodaySummaries(summaries);

    const html = dashboardPage({
      totals,
      users: users.slice(0, 25),
      summaries: summaries.slice(0, 20),
      rateLimitEvents: rateLimitEvents.slice(0, 20),
      activeUsers24h,
      activeUsers1h,
      todaySummaries,
      generatedAt: new Date().toUTCString(),
    });

    return new Response(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch (err) {
    log(ctx, "ERROR", "Admin dashboard render failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    return new Response("Dashboard error — check Worker logs.", { status: 500 });
  }
}

async function handleAdminApi(env: Env, ctx: LogContext): Promise<Response> {
  try {
    const [totals, users, summaries, rateLimitEvents] = await Promise.all([
      getAnalyticsTotals(env),
      getTrackedUsers(env),
      getRecentSummaries(env),
      getRateLimitEvents(env),
    ]);
    return new Response(JSON.stringify({
      totals,
      activeUsers24h: countActiveUsers(users, 86400),
      activeUsers1h: countActiveUsers(users, 3600),
      todaySummaries: countTodaySummaries(summaries),
      users: users.slice(0, 25),
      summaries: summaries.slice(0, 20),
      rateLimitEvents: rateLimitEvents.slice(0, 20),
      generatedAt: Date.now(),
    }), {
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch (err) {
    log(ctx, "ERROR", "Admin API failed", { error: err instanceof Error ? err.message : String(err) });
    return new Response(JSON.stringify({ error: "Failed to load analytics" }), { status: 500 });
  }
}

// ── HTML Templates ────────────────────────────────────────────────────────────
function unauthorizedPage(): string {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
<title>401 — Unauthorized</title>
<style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:system-ui,sans-serif;background:#0f1117;color:#e2e8f0;display:flex;align-items:center;justify-content:center;min-height:100vh}.box{text-align:center;padding:2rem}.box h1{font-size:3rem;color:#f56565;margin-bottom:.5rem}.box p{color:#718096;margin-bottom:1.5rem}.box small{color:#4a5568;font-family:monospace}</style>
</head><body><div class="box"><h1>401</h1><p>Admin access requires a valid key.</p>
<small>Pass it as ?key=YOUR_ADMIN_KEY or Authorization: Bearer YOUR_ADMIN_KEY</small></div></body></html>`;
}

interface DashboardData {
  totals: { requests: number; rateLimitEvents: number; urlFetches: number; commandsHandled: number };
  users: Array<{ id: number; name: string; username?: string; usageCount: number; lastUsage: number; language: string }>;
  summaries: Array<{ ts: number; userId: number; userName: string; inputSnippet: string; overview: string; language: string; summaryLength: string; isUrl: boolean; readingTimeMin: number }>;
  rateLimitEvents: Array<{ ts: number; userId: number; userName: string; resetInSeconds: number }>;
  activeUsers24h: number;
  activeUsers1h: number;
  todaySummaries: number;
  generatedAt: string;
}

function fmtTs(unixSec: number): string {
  return new Date(unixSec * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

function dashboardPage(d: DashboardData): string {
  const statCards = [
    { label: "Total Requests", value: d.totals.requests, icon: "📨", color: "#4299e1" },
    { label: "Total Users", value: d.users.length, icon: "👥", color: "#48bb78" },
    { label: "Active (24h)", value: d.activeUsers24h, icon: "🟢", color: "#38b2ac" },
    { label: "Active (1h)", value: d.activeUsers1h, icon: "⚡", color: "#9f7aea" },
    { label: "Summaries Today", value: d.todaySummaries, icon: "📝", color: "#ed8936" },
    { label: "Rate Limit Hits", value: d.totals.rateLimitEvents, icon: "🚫", color: "#f56565" },
    { label: "URL Fetches", value: d.totals.urlFetches, icon: "🔗", color: "#667eea" },
    { label: "Commands Handled", value: d.totals.commandsHandled, icon: "⌨️", color: "#68d391" },
  ].map(c => `
    <div class="stat-card" style="border-top:3px solid ${c.color}">
      <div class="stat-icon">${c.icon}</div>
      <div class="stat-value" style="color:${c.color}">${c.value.toLocaleString()}</div>
      <div class="stat-label">${c.label}</div>
    </div>`).join("");

  const summaryRows = d.summaries.length === 0
    ? `<tr><td colspan="6" class="empty">No summaries recorded yet</td></tr>`
    : d.summaries.map(s => `
    <tr>
      <td class="mono dim">${fmtTs(s.ts)}</td>
      <td><span class="chip">${escHtml(s.userName)}</span></td>
      <td class="dim">${s.isUrl ? "🔗 URL" : "📝 Text"}</td>
      <td class="lang-badge ${s.language}">${s.language.toUpperCase()}</td>
      <td class="dim">${escHtml(s.summaryLength)}</td>
      <td class="overview">${escHtml(s.overview.slice(0, 120))}${s.overview.length > 120 ? "…" : ""}</td>
    </tr>`).join("");

  const userRows = d.users.length === 0
    ? `<tr><td colspan="5" class="empty">No users tracked yet</td></tr>`
    : d.users.map((u, i) => `
    <tr>
      <td class="dim rank">#${i + 1}</td>
      <td><strong>${escHtml(u.name)}</strong>${u.username ? `<span class="dim"> @${escHtml(u.username)}</span>` : ""}</td>
      <td class="mono dim">${u.id}</td>
      <td><span class="usage-bar-wrap"><span class="usage-bar" style="width:${Math.min(100, (u.usageCount / (d.users[0]?.usageCount || 1)) * 100)}%"></span></span> ${u.usageCount}</td>
      <td class="mono dim">${fmtTs(u.lastUsage)}</td>
    </tr>`).join("");

  const rlRows = d.rateLimitEvents.length === 0
    ? `<tr><td colspan="4" class="empty">No rate limit events</td></tr>`
    : d.rateLimitEvents.map(e => `
    <tr>
      <td class="mono dim">${fmtTs(e.ts)}</td>
      <td><span class="chip">${escHtml(e.userName)}</span></td>
      <td class="mono dim">${e.userId}</td>
      <td class="dim">${Math.ceil(e.resetInSeconds / 60)} min</td>
    </tr>`).join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Bot Admin Dashboard</title>
<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  :root {
    --bg: #0f1117;
    --surface: #1a1d2e;
    --surface2: #242740;
    --border: #2d3148;
    --text: #e2e8f0;
    --muted: #718096;
    --accent: #4299e1;
  }
  body { font-family: system-ui,-apple-system,sans-serif; background: var(--bg); color: var(--text); font-size: 14px; line-height: 1.5; }
  a { color: var(--accent); text-decoration: none; }

  /* Layout */
  .shell { max-width: 1300px; margin: 0 auto; padding: 1.5rem; }

  /* Header */
  .header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 2rem; flex-wrap: wrap; gap: 1rem; }
  .header h1 { font-size: 1.4rem; font-weight: 700; display: flex; align-items: center; gap: .5rem; }
  .header-meta { color: var(--muted); font-size: 12px; text-align: right; }
  .refresh-btn { background: var(--surface2); border: 1px solid var(--border); color: var(--text); padding: .4rem 1rem; border-radius: 6px; cursor: pointer; font-size: 13px; transition: background .2s; }
  .refresh-btn:hover { background: var(--border); }

  /* Stat cards */
  .stats-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 1rem; margin-bottom: 2rem; }
  .stat-card { background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 1.2rem 1rem; text-align: center; }
  .stat-icon { font-size: 1.4rem; margin-bottom: .4rem; }
  .stat-value { font-size: 1.8rem; font-weight: 700; line-height: 1; margin-bottom: .3rem; }
  .stat-label { font-size: 11px; text-transform: uppercase; letter-spacing: .05em; color: var(--muted); }

  /* Tables */
  .section { margin-bottom: 2.5rem; }
  .section-title { font-size: 1rem; font-weight: 600; margin-bottom: .75rem; display: flex; align-items: center; gap: .4rem; color: var(--text); }
  .section-title .badge { font-size: 11px; background: var(--surface2); border: 1px solid var(--border); border-radius: 99px; padding: .1rem .5rem; color: var(--muted); font-weight: 400; }
  .table-wrap { overflow-x: auto; border-radius: 10px; border: 1px solid var(--border); }
  table { width: 100%; border-collapse: collapse; }
  thead th { background: var(--surface2); padding: .6rem .9rem; text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); font-weight: 600; white-space: nowrap; }
  tbody tr { border-top: 1px solid var(--border); transition: background .15s; }
  tbody tr:hover { background: var(--surface2); }
  td { padding: .55rem .9rem; vertical-align: middle; }
  .empty { text-align: center; color: var(--muted); padding: 2rem !important; font-style: italic; }
  .mono { font-family: 'SF Mono','Fira Code',monospace; font-size: 12px; }
  .dim { color: var(--muted); }
  .rank { color: var(--muted); font-size: 12px; min-width: 40px; }
  .overview { color: #a0aec0; font-size: 13px; max-width: 400px; }

  /* Chips & badges */
  .chip { background: var(--surface2); border: 1px solid var(--border); border-radius: 99px; padding: .15rem .6rem; font-size: 12px; white-space: nowrap; }
  .lang-badge { font-size: 11px; font-weight: 700; border-radius: 4px; padding: .1rem .4rem; display: inline-block; }
  .lang-badge.en { background: #2b4c7e22; color: #63b3ed; border: 1px solid #63b3ed44; }
  .lang-badge.fa { background: #2d4a3e22; color: #68d391; border: 1px solid #68d39144; }

  /* Usage bar */
  .usage-bar-wrap { display: inline-block; width: 60px; height: 6px; background: var(--border); border-radius: 99px; vertical-align: middle; margin-right: .4rem; overflow: hidden; }
  .usage-bar { display: block; height: 100%; background: var(--accent); border-radius: 99px; min-width: 3px; }

  /* Footer */
  .footer { border-top: 1px solid var(--border); padding-top: 1rem; color: var(--muted); font-size: 12px; display: flex; justify-content: space-between; flex-wrap: wrap; gap: .5rem; }

  /* Auto-refresh indicator */
  .live-dot { display: inline-block; width: 7px; height: 7px; background: #48bb78; border-radius: 50%; margin-right: .3rem; animation: pulse 2s infinite; }
  @keyframes pulse { 0%,100%{opacity:1}50%{opacity:.3} }

  /* Responsive */
  @media (max-width: 600px) { .stats-grid { grid-template-columns: repeat(2, 1fr); } }
</style>
</head>
<body>
<div class="shell">

  <!-- Header -->
  <div class="header">
    <h1>🤖 Bot Admin Dashboard</h1>
    <div class="header-meta">
      <div><span class="live-dot"></span>Live data · Auto-refreshes every 60s</div>
      <div>Generated: ${escHtml(d.generatedAt)}</div>
    </div>
    <button class="refresh-btn" onclick="location.reload()">↻ Refresh</button>
  </div>

  <!-- Stat Cards -->
  <div class="stats-grid">${statCards}</div>

  <!-- Recent Summaries -->
  <div class="section">
    <div class="section-title">📝 Recent Summaries <span class="badge">${d.summaries.length} shown</span></div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Time (UTC)</th><th>User</th><th>Type</th><th>Lang</th><th>Length</th><th>Overview</th></tr></thead>
        <tbody>${summaryRows}</tbody>
      </table>
    </div>
  </div>

  <!-- Per-User Activity -->
  <div class="section">
    <div class="section-title">👥 Per-User Activity <span class="badge">${d.users.length} users</span></div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>#</th><th>Name</th><th>User ID</th><th>Summaries</th><th>Last Active</th></tr></thead>
        <tbody>${userRows}</tbody>
      </table>
    </div>
  </div>

  <!-- Rate Limit Events -->
  <div class="section">
    <div class="section-title">🚫 Rate Limit Events <span class="badge">${d.rateLimitEvents.length} shown</span></div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Time (UTC)</th><th>User</th><th>User ID</th><th>Reset In</th></tr></thead>
        <tbody>${rlRows}</tbody>
      </table>
    </div>
  </div>

  <!-- Footer -->
  <div class="footer">
    <span>Telegram AI Summarizer Bot · Admin Dashboard</span>
    <span>Access protected by ADMIN_KEY secret</span>
  </div>
</div>

<script>
  // Auto-refresh every 60 seconds
  setTimeout(() => location.reload(), 60000);
</script>
</body>
</html>`;
}

function escHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

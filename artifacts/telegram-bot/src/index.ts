import type { Env, TelegramUpdate, TelegramMessage, LogContext } from "./types.ts";
import {
  createRequestId,
  log,
  extractUrls,
  isValidUrl,
  extractReadableContent,
  truncateContent,
  detectLanguage,
  escapeMd,
} from "./utils.ts";
import { getUserSettings, checkRateLimit, incrementUsage, saveHistory } from "./storage.ts";
import { summarizeContent } from "./ai.ts";
import { sendMessage, sendTypingAction, fetchUrl, formatSummary } from "./telegram.ts";
import {
  handleStart,
  handleHelp,
  handleSummaryHelp,
  handleLanguage,
  handleStore,
  handleSettings,
  handleLengthChange,
} from "./commands.ts";
import { handleAdmin } from "./admin.ts";
import {
  trackRequest,
  trackUrlFetch,
  trackCommand,
  trackRateLimitEvent,
  trackSummary,
  upsertTrackedUser,
} from "./analytics.ts";

// ── Main Worker Export ────────────────────────────────────────────────────────
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const ctx: LogContext = {
      requestId: createRequestId(),
      startTime: Date.now(),
    };

    try {
      return await handleRequest(request, env, ctx);
    } catch (err) {
      log(ctx, "ERROR", "Unhandled exception in fetch handler", {
        error: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack?.slice(0, 500) : undefined,
      });
      return new Response("Internal Server Error", { status: 500 });
    }
  },
};

// ── Request Router ────────────────────────────────────────────────────────────
async function handleRequest(request: Request, env: Env, ctx: LogContext): Promise<Response> {
  const url = new URL(request.url);

  // Health check
  if (url.pathname === "/health") {
    return new Response(JSON.stringify({ ok: true, ts: Date.now() }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  // Admin dashboard (GET /admin or GET /admin/api)
  if (request.method === "GET" && (url.pathname === "/admin" || url.pathname === "/admin/api")) {
    return handleAdmin(request, env, ctx);
  }

  // Webhook endpoint
  if (request.method === "POST" && url.pathname === "/webhook") {
    return handleWebhook(request, env, ctx);
  }

  return new Response("Not Found", { status: 404 });
}

// ── Webhook Security Validation ───────────────────────────────────────────────
async function handleWebhook(request: Request, env: Env, ctx: LogContext): Promise<Response> {
  const secretHeader = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
  if (!env.WEBHOOK_SECRET || secretHeader !== env.WEBHOOK_SECRET) {
    log(ctx, "WARN", "Unauthorized webhook request — invalid secret");
    return new Response("Unauthorized", { status: 401 });
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    log(ctx, "WARN", "Failed to parse webhook JSON body");
    return new Response("Bad Request", { status: 400 });
  }

  await processUpdate(update, env, ctx).catch((err) => {
    log(ctx, "ERROR", "Error processing update", {
      error: err instanceof Error ? err.message : String(err),
    });
  });

  return new Response("OK", { status: 200 });
}

// ── Update Processor ──────────────────────────────────────────────────────────
async function processUpdate(update: TelegramUpdate, env: Env, ctx: LogContext): Promise<void> {
  const msg = update.message ?? update.edited_message ?? update.channel_post;
  if (!msg || !msg.from) return;

  ctx.userId = msg.from.id;
  log(ctx, "INFO", "Processing update", { updateId: update.update_id });

  // Track every inbound request
  await trackRequest(env);

  const text = (msg.text ?? msg.caption ?? "").trim();

  if (text.startsWith("/")) {
    await trackCommand(env);
    await routeCommand(text, msg, env, ctx);
    return;
  }

  const lowerText = text.toLowerCase();
  if (lowerText === "short" || lowerText === "medium" || lowerText === "detailed") {
    await handleLengthChange(env, ctx, msg, lowerText as "short" | "medium" | "detailed");
    return;
  }

  if (text.length > 0) {
    await handleSummarize(text, msg, env, ctx);
    return;
  }
}

// ── Command Router ────────────────────────────────────────────────────────────
async function routeCommand(text: string, msg: TelegramMessage, env: Env, ctx: LogContext): Promise<void> {
  const [rawCmd] = text.split(" ");
  const cmd = rawCmd.split("@")[0].toLowerCase();

  log(ctx, "INFO", "Routing command", { cmd });

  switch (cmd) {
    case "/start":
      return handleStart(env, ctx, msg);
    case "/help":
      return handleHelp(env, ctx, msg);
    case "/summary":
      return handleSummaryHelp(env, ctx, msg);
    case "/language":
      return handleLanguage(env, ctx, msg);
    case "/store":
      return handleStore(env, ctx, msg);
    case "/settings":
      return handleSettings(env, ctx, msg);
    default:
      await sendMessage(
        env,
        ctx,
        msg.chat.id,
        `❓ Unknown command\\. Type /help to see available commands\\.`
      );
  }
}

// ── Summarization Handler ─────────────────────────────────────────────────────
async function handleSummarize(
  text: string,
  msg: TelegramMessage,
  env: Env,
  ctx: LogContext
): Promise<void> {
  const userId = msg.from!.id;
  const chatId = msg.chat.id;

  const maxRequests = parseInt(env.RATE_LIMIT_MAX ?? "20", 10);
  const windowSeconds = parseInt(env.RATE_LIMIT_WINDOW_SECONDS ?? "3600", 10);
  const rateResult = await checkRateLimit(env, userId, maxRequests, windowSeconds);

  if (!rateResult.allowed) {
    const resetMin = Math.ceil(rateResult.resetInSeconds / 60);
    const userName = [msg.from!.first_name, msg.from!.last_name].filter(Boolean).join(" ");

    // Track rate limit event
    await trackRateLimitEvent(env, userId, userName, rateResult.resetInSeconds);

    await sendMessage(
      env,
      ctx,
      chatId,
      [
        "⏳ *Rate Limit Reached*",
        "",
        `You've used all ${escapeMd(String(maxRequests))} summaries for this hour\\.`,
        `Please try again in *${escapeMd(String(resetMin))} minute${resetMin !== 1 ? "s" : ""}*\\.`,
      ].join("\n"),
      msg.message_id
    );
    return;
  }

  const settings = await getUserSettings(env, userId);
  const maxInputChars = parseInt(env.MAX_INPUT_CHARS ?? "15000", 10);

  await sendTypingAction(env, chatId);

  let contentToSummarize = text;
  let sourceHint: string | undefined;
  let isUrl = false;

  const urls = extractUrls(text);
  const firstUrl = urls.find(isValidUrl);

  if (firstUrl) {
    isUrl = true;
    sourceHint = firstUrl;
    log(ctx, "INFO", "Fetching URL for summarization", { url: firstUrl });
    await trackUrlFetch(env);

    await sendMessage(env, ctx, chatId, `🔗 Fetching article\\.\\.\\. Please wait\\.`);

    const html = await fetchUrl(ctx, firstUrl);
    if (!html) {
      await sendMessage(
        env,
        ctx,
        chatId,
        [
          "❌ *Could not fetch the URL*",
          "",
          "This may be because:",
          "• The website blocks automated requests",
          "• The URL returned an error",
          "• The connection timed out",
          "",
          "You can *paste the article text directly* instead\\.",
        ].join("\n"),
        msg.message_id
      );
      return;
    }

    const extracted = extractReadableContent(html);
    if (extracted.length < 100) {
      await sendMessage(
        env,
        ctx,
        chatId,
        [
          "❌ *Could not extract article content*",
          "",
          "The page doesn't contain enough readable text\\.",
          "Try pasting the article text directly\\.",
        ].join("\n"),
        msg.message_id
      );
      return;
    }

    contentToSummarize = extracted;
  }

  if (msg.forward_from || msg.forward_from_chat) {
    sourceHint = msg.forward_from_chat?.title ?? msg.forward_from?.first_name ?? "Forwarded";
  }

  if (contentToSummarize.length > maxInputChars) {
    contentToSummarize = truncateContent(contentToSummarize, maxInputChars);
    log(ctx, "WARN", "Input truncated to max chars", { maxInputChars });
  }

  if (contentToSummarize.trim().length < 30) {
    await sendMessage(
      env,
      ctx,
      chatId,
      "⚠️ The content is too short to summarize\\. Please send at least a few sentences\\.",
      msg.message_id
    );
    return;
  }

  const detectedLang = detectLanguage(contentToSummarize);
  const summaryLang = settings.language ?? detectedLang;

  log(ctx, "INFO", "Starting summarization", {
    length: settings.summaryLength,
    language: summaryLang,
    contentLength: contentToSummarize.length,
    isUrl,
  });

  await sendMessage(env, ctx, chatId, `✨ Generating your summary\\.\\.\\. ⏳`);

  let summaryResult;
  try {
    summaryResult = await summarizeContent(env, ctx, contentToSummarize, settings.summaryLength, summaryLang);
  } catch (err) {
    log(ctx, "ERROR", "AI summarization failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    await sendMessage(
      env,
      ctx,
      chatId,
      [
        "❌ *AI Summarization Failed*",
        "",
        "Something went wrong while generating your summary\\.",
        "Please try again in a moment\\.",
      ].join("\n"),
      msg.message_id
    );
    return;
  }

  const formattedSummary = formatSummary(summaryResult, sourceHint, summaryLang);
  await sendMessage(env, ctx, chatId, formattedSummary, msg.message_id);

  // Track usage + analytics
  await incrementUsage(env, userId);

  const userName = [msg.from!.first_name, msg.from!.last_name].filter(Boolean).join(" ");

  // Record summary in analytics log
  await trackSummary(env, {
    ts: Math.floor(Date.now() / 1000),
    userId,
    userName,
    inputSnippet: text.slice(0, 120),
    overview: summaryResult.overview,
    language: summaryLang,
    summaryLength: settings.summaryLength,
    isUrl,
    readingTimeMin: summaryResult.readingTimeMin,
  });

  // Upsert user profile in analytics
  await upsertTrackedUser(env, {
    id: userId,
    name: userName,
    username: msg.from!.username,
    usageCount: (settings.usageCount || 0) + 1,
    lastUsage: Math.floor(Date.now() / 1000),
    language: summaryLang,
  });

  if (settings.storeHistory) {
    await saveHistory(env, userId, {
      ts: Math.floor(Date.now() / 1000),
      input: text.slice(0, 500),
      summary: summaryResult.overview,
      language: summaryLang,
    });
  }

  log(ctx, "INFO", "Summary sent successfully", { elapsed: Date.now() - ctx.startTime });
}

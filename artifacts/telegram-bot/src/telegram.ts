import type { Env, SendMessageParams, SummaryResult, Language, LogContext } from "./types.ts";
import { escapeMd, boldMd, codeMd, log } from "./utils.ts";

const TG_API_BASE = "https://api.telegram.org/bot";

// ── Core Send ─────────────────────────────────────────────────────────────────
export async function sendMessage(
  env: Env,
  ctx: LogContext,
  chatId: number,
  text: string,
  replyToMessageId?: number
): Promise<void> {
  const params: SendMessageParams = {
    chat_id: chatId,
    text,
    parse_mode: "MarkdownV2",
    disable_web_page_preview: true,
    ...(replyToMessageId ? { reply_to_message_id: replyToMessageId } : {}),
  };

  try {
    const res = await fetch(`${TG_API_BASE}${env.BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });

    if (!res.ok) {
      const body = await res.text();
      log(ctx, "ERROR", "Telegram sendMessage failed", { status: res.status, body: body.slice(0, 300) });

      // If MarkdownV2 parse error, retry as plain text
      if (body.includes("can't parse entities") || body.includes("parse error")) {
        await sendPlainMessage(env, ctx, chatId, stripMarkdown(text), replyToMessageId);
      }
    }
  } catch (err) {
    log(ctx, "ERROR", "Network error sending Telegram message", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

async function sendPlainMessage(
  env: Env,
  ctx: LogContext,
  chatId: number,
  text: string,
  replyToMessageId?: number
): Promise<void> {
  const params = {
    chat_id: chatId,
    text: text.slice(0, 4096),
    ...(replyToMessageId ? { reply_to_message_id: replyToMessageId } : {}),
    disable_web_page_preview: true,
  };

  try {
    const res = await fetch(`${TG_API_BASE}${env.BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
    if (!res.ok) {
      const body = await res.text();
      log(ctx, "ERROR", "Plain sendMessage also failed", { status: res.status, body: body.slice(0, 200) });
    }
  } catch (err) {
    log(ctx, "ERROR", "Plain sendMessage network error", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

function stripMarkdown(text: string): string {
  return text.replace(/[*_`[\]()~>#+\-=|{}.!\\]/g, "");
}

// ── Send Typing Action ────────────────────────────────────────────────────────
export async function sendTypingAction(env: Env, chatId: number): Promise<void> {
  try {
    await fetch(`${TG_API_BASE}${env.BOT_TOKEN}/sendChatAction`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, action: "typing" }),
    });
  } catch {
    // Non-critical, ignore
  }
}

// ── Format Summary for Telegram ───────────────────────────────────────────────
export function formatSummary(result: SummaryResult, sourceHint?: string, lang?: Language): string {
  const isRtl = (result.language ?? lang) === "fa";
  const lines: string[] = [];

  // Title
  if (result.title) {
    lines.push(`🔖 ${boldMd(result.title)}`);
    lines.push("");
  }

  // Source hint
  if (sourceHint) {
    lines.push(`📌 ${escapeMd(sourceHint.slice(0, 80))}`);
    lines.push("");
  }

  // TL;DR
  if (result.tldr) {
    lines.push(boldMd(isRtl ? "⚡ خلاصه" : "⚡ TL;DR"));
    lines.push(escapeMd(result.tldr));
    lines.push("");
  }

  // Overview
  lines.push(boldMd(isRtl ? "📋 مرور کلی" : "📋 Overview"));
  lines.push(escapeMd(result.overview));
  lines.push("");

  // Key Points
  if (result.bullets.length > 0) {
    lines.push(boldMd(isRtl ? "🔑 نکات کلیدی" : "🔑 Key Points"));
    for (const bullet of result.bullets) {
      lines.push(`• ${escapeMd(bullet)}`);
    }
    lines.push("");
  }

  // Important Facts
  if (result.facts.length > 0) {
    lines.push(boldMd(isRtl ? "📊 حقایق مهم" : "📊 Important Facts"));
    for (const fact of result.facts) {
      lines.push(`▸ ${escapeMd(fact)}`);
    }
    lines.push("");
  }

  // Takeaway
  if (result.takeaway) {
    lines.push(boldMd(isRtl ? "💡 نتیجه‌گیری" : "💡 Takeaway"));
    lines.push(escapeMd(result.takeaway));
    lines.push("");
  }

  // Keywords
  if (result.keywords.length > 0) {
    const kw = result.keywords.map((k) => codeMd(k)).join(" ");
    lines.push(boldMd(isRtl ? "🏷️ کلیدواژه‌ها" : "🏷️ Keywords"));
    lines.push(kw);
    lines.push("");
  }

  // Hashtags
  if (result.hashtags.length > 0) {
    lines.push(result.hashtags.map((h) => escapeMd(h)).join(" "));
    lines.push("");
  }

  // Reading time
  lines.push(
    `⏱ ${escapeMd(isRtl ? `زمان مطالعه: ~${result.readingTimeMin} دقیقه` : `Reading time: ~${result.readingTimeMin} min`)}`
  );

  // Detected language note
  if (result.detectedLanguage) {
    lines.push(`🌐 ${escapeMd(result.detectedLanguage)}`);
  }

  return lines.join("\n");
}

// ── URL Fetcher ───────────────────────────────────────────────────────────────
export async function fetchUrl(ctx: LogContext, url: string): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; TelegramBot/1.0; +https://core.telegram.org/bots)",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
    });

    clearTimeout(timeoutId);

    if (!res.ok) {
      log(ctx, "WARN", "URL fetch failed", { status: res.status, url });
      return null;
    }

    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.includes("text/html") && !contentType.includes("text/plain")) {
      log(ctx, "WARN", "URL content type not supported", { contentType });
      return null;
    }

    const html = await res.text();
    return html;
  } catch (err) {
    log(ctx, "WARN", "URL fetch error", {
      url,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

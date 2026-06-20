import type { LogContext } from "./types.ts";

// ── MarkdownV2 Escaping ───────────────────────────────────────────────────────
// Telegram MarkdownV2 requires escaping these characters outside code/pre blocks
const MD2_SPECIAL_CHARS = /[_*[\]()~`>#+\-=|{}.!\\]/g;

export function escapeMd(text: string): string {
  return text.replace(MD2_SPECIAL_CHARS, "\\$&");
}

export function boldMd(text: string): string {
  return `*${escapeMd(text)}*`;
}

export function italicMd(text: string): string {
  return `_${escapeMd(text)}_`;
}

export function codeMd(text: string): string {
  // Inside inline code, only ` and \ need escaping
  return `\`${text.replace(/[`\\]/g, "\\$&")}\``;
}

export function linkMd(text: string, url: string): string {
  return `[${escapeMd(text)}](${url.replace(/[)\\]/g, "\\$&")})`;
}

// ── URL Extraction ────────────────────────────────────────────────────────────
const URL_PATTERN =
  /https?:\/\/(www\.)?[-a-zA-Z0-9@:%._+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_+.~#?&/=]*)/gi;

export function extractUrls(text: string): string[] {
  const matches = text.match(URL_PATTERN);
  return matches ? [...new Set(matches)] : [];
}

export function isValidUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function isYouTubeUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === "www.youtube.com" ||
      parsed.hostname === "youtube.com" ||
      parsed.hostname === "youtu.be" ||
      parsed.hostname === "m.youtube.com"
    );
  } catch {
    return false;
  }
}

export function extractYouTubeVideoId(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.hostname === "youtu.be") {
      return parsed.pathname.slice(1);
    }
    return parsed.searchParams.get("v");
  } catch {
    return null;
  }
}

// ── Content Extraction ────────────────────────────────────────────────────────
// Strip HTML tags, scripts, styles, navigation boilerplate
export function extractReadableContent(html: string): string {
  // Remove script/style/nav/header/footer blocks
  let text = html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<nav[^>]*>[\s\S]*?<\/nav>/gi, " ")
    .replace(/<header[^>]*>[\s\S]*?<\/header>/gi, " ")
    .replace(/<footer[^>]*>[\s\S]*?<\/footer>/gi, " ")
    .replace(/<aside[^>]*>[\s\S]*?<\/aside>/gi, " ")
    .replace(/<form[^>]*>[\s\S]*?<\/form>/gi, " ")
    .replace(/<iframe[^>]*>[\s\S]*?<\/iframe>/gi, " ")
    .replace(/<noscript[^>]*>[\s\S]*?<\/noscript>/gi, " ");

  // Convert block elements to newlines before stripping
  text = text
    .replace(/<\/?(p|div|section|article|h[1-6]|li|br|tr|blockquote)[^>]*>/gi, "\n")
    .replace(/<\/?(ul|ol)[^>]*>/gi, "\n");

  // Strip all remaining HTML tags
  text = text.replace(/<[^>]+>/g, " ");

  // Decode common HTML entities
  text = text
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));

  // Collapse whitespace
  text = text
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return text;
}

export function truncateContent(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return text.slice(0, maxChars) + "…";
}

// ── Reading Time Estimation ───────────────────────────────────────────────────
const WORDS_PER_MINUTE = 200;

export function estimateReadingTime(text: string): number {
  const wordCount = text.trim().split(/\s+/).length;
  return Math.max(1, Math.round(wordCount / WORDS_PER_MINUTE));
}

// ── Language Detection ────────────────────────────────────────────────────────
// Simple heuristic: check if text contains Persian/Arabic Unicode characters
export function detectLanguage(text: string): "fa" | "en" {
  const persianArabicRange = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
  const persianMatches = (text.match(persianArabicRange) || []).length;
  const total = text.replace(/\s/g, "").length;
  return total > 0 && persianMatches / total > 0.2 ? "fa" : "en";
}

// ── Logging ───────────────────────────────────────────────────────────────────
export function createRequestId(): string {
  return Math.random().toString(36).slice(2, 10).toUpperCase();
}

export function log(ctx: LogContext, level: "INFO" | "WARN" | "ERROR", message: string, extra?: Record<string, unknown>): void {
  const elapsed = Date.now() - ctx.startTime;
  const entry: Record<string, unknown> = {
    level,
    requestId: ctx.requestId,
    userId: ctx.userId,
    elapsed,
    message,
    ...extra,
  };
  if (level === "ERROR") {
    console.error(JSON.stringify(entry));
  } else if (level === "WARN") {
    console.warn(JSON.stringify(entry));
  } else {
    console.log(JSON.stringify(entry));
  }
}

// ── Misc ──────────────────────────────────────────────────────────────────────
export function formatUnixTimestamp(ts: number): string {
  return new Date(ts * 1000).toISOString();
}

export function getUserDisplayName(from: { first_name: string; last_name?: string; username?: string }): string {
  const full = [from.first_name, from.last_name].filter(Boolean).join(" ");
  return from.username ? `${full} (@${from.username})` : full;
}

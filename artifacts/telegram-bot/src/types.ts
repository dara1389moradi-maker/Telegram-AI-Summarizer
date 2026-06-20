// ── Cloudflare Workers Env ────────────────────────────────────────────────────
export interface Env {
  BOT_KV: KVNamespace;
  AI: Ai;
  BOT_TOKEN: string;
  WEBHOOK_SECRET: string;
  ADMIN_KEY: string;
  RATE_LIMIT_MAX?: string;
  RATE_LIMIT_WINDOW_SECONDS?: string;
  MAX_INPUT_CHARS?: string;
  DEFAULT_LANGUAGE?: string;
  DEFAULT_SUMMARY_LENGTH?: string;
}

// ── Telegram Types ────────────────────────────────────────────────────────────
export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  edited_message?: TelegramMessage;
  channel_post?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

export interface TelegramMessage {
  message_id: number;
  from?: TelegramUser;
  chat: TelegramChat;
  date: number;
  text?: string;
  caption?: string;
  forward_from?: TelegramUser;
  forward_from_chat?: TelegramChat;
  forward_date?: number;
  reply_to_message?: TelegramMessage;
  document?: TelegramDocument;
  entities?: TelegramEntity[];
}

export interface TelegramUser {
  id: number;
  is_bot: boolean;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

export interface TelegramChat {
  id: number;
  type: "private" | "group" | "supergroup" | "channel";
  title?: string;
  username?: string;
  first_name?: string;
}

export interface TelegramDocument {
  file_id: string;
  file_name?: string;
  mime_type?: string;
  file_size?: number;
}

export interface TelegramEntity {
  type: string;
  offset: number;
  length: number;
  url?: string;
}

export interface TelegramCallbackQuery {
  id: string;
  from: TelegramUser;
  message?: TelegramMessage;
  data?: string;
}

export interface SendMessageParams {
  chat_id: number;
  text: string;
  parse_mode?: "MarkdownV2" | "HTML" | "Markdown";
  reply_to_message_id?: number;
  reply_markup?: InlineKeyboardMarkup;
  disable_web_page_preview?: boolean;
}

export interface InlineKeyboardMarkup {
  inline_keyboard: InlineKeyboardButton[][];
}

export interface InlineKeyboardButton {
  text: string;
  callback_data?: string;
  url?: string;
}

// ── User Settings ─────────────────────────────────────────────────────────────
export type Language = "en" | "fa";
export type SummaryLength = "short" | "medium" | "detailed";

export interface UserSettings {
  language: Language;
  summaryLength: SummaryLength;
  storeHistory: boolean;
  usageCount: number;
  lastUsage: number;
  rateLimitReset: number;
  rateLimitCount: number;
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  language: "en",
  summaryLength: "medium",
  storeHistory: false,
  usageCount: 0,
  lastUsage: 0,
  rateLimitReset: 0,
  rateLimitCount: 0,
};

// ── Summary Result ────────────────────────────────────────────────────────────
export interface SummaryResult {
  overview: string;
  bullets: string[];
  facts: string[];
  takeaway: string;
  tldr: string;
  title?: string;
  keywords: string[];
  hashtags: string[];
  readingTimeMin: number;
  language: Language;
  detectedLanguage?: string;
}

// ── Logger Context ────────────────────────────────────────────────────────────
export interface LogContext {
  requestId: string;
  userId?: number;
  startTime: number;
}

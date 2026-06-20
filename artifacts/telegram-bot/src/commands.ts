import type { Env, TelegramMessage, Language, SummaryLength } from "./types.ts";
import type { LogContext } from "./types.ts";
import {
  escapeMd,
  boldMd,
  codeMd,
  log,
} from "./utils.ts";
import {
  getUserSettings,
  updateUserLanguage,
  updateSummaryLength,
  updateStoreHistory,
} from "./storage.ts";
import { sendMessage } from "./telegram.ts";

// ── /start ────────────────────────────────────────────────────────────────────
export async function handleStart(env: Env, ctx: LogContext, msg: TelegramMessage): Promise<void> {
  const name = msg.from?.first_name ? escapeMd(msg.from.first_name) : "there";
  const text = [
    `👋 Hello, ${boldMd(msg.from?.first_name ?? "there")}\\!`,
    "",
    "I'm your *AI Summarizer Bot* — I can summarize any text, article, or URL into a clean, structured digest\\.",
    "",
    "*What I can do:*",
    `• Send me any *text* or *forwarded message* to summarize`,
    `• Share a *URL* and I'll fetch and summarize the article`,
    `• Summarize in *English or Persian \\(Farsi\\)*`,
    `• Customize summary *length* \\(short / medium / detailed\\)`,
    "",
    `Type /help to see all commands\\.`,
    `Type /summary to learn how to use summarization\\.`,
  ].join("\n");

  await sendMessage(env, ctx, msg.chat.id, text.replace(
    new RegExp(`Hello, ${boldMd(msg.from?.first_name ?? "there")}`, "g"),
    `Hello, ${name}`
  ));
}

// ── /help ─────────────────────────────────────────────────────────────────────
export async function handleHelp(env: Env, ctx: LogContext, msg: TelegramMessage): Promise<void> {
  const text = [
    boldMd("📋 Available Commands"),
    "",
    `${codeMd("/start")} — Welcome message and overview`,
    `${codeMd("/help")} — Show this command list`,
    `${codeMd("/summary")} — How to use summarization`,
    `${codeMd("/language")} — Switch language \\(English / Persian\\)`,
    `${codeMd("/store on")} or ${codeMd("/store off")} — Toggle history storage`,
    `${codeMd("/settings")} — View your current preferences`,
    "",
    boldMd("🚀 Quick Start"),
    "Just send me any text or URL and I'll summarize it right away\\!",
    "",
    boldMd("💡 Tip"),
    "Forward any message to me and I'll summarize it for you\\.",
  ].join("\n");

  await sendMessage(env, ctx, msg.chat.id, text);
}

// ── /summary ──────────────────────────────────────────────────────────────────
export async function handleSummaryHelp(env: Env, ctx: LogContext, msg: TelegramMessage): Promise<void> {
  const text = [
    boldMd("📝 How to Get a Summary"),
    "",
    "*Method 1 — Send Text*",
    "Just paste any text directly in the chat\\.",
    "",
    "*Method 2 — Share a URL*",
    "Send a URL \\(starting with https://\\) and I'll fetch and summarize the article\\.",
    "",
    "*Method 3 — Forward a Message*",
    "Forward any message to this chat and I'll summarize it\\.",
    "",
    boldMd("📏 Summary Lengths"),
    `${codeMd("short")} — 2\\-3 bullet points, quick overview`,
    `${codeMd("medium")} — 4\\-6 bullet points, balanced \\(default\\)`,
    `${codeMd("detailed")} — 7\\-10 bullet points, comprehensive`,
    "",
    "Change length via /settings\\.",
    "",
    boldMd("⚡ Rate Limit"),
    "You can summarize up to *20 times per hour*\\.",
  ].join("\n");

  await sendMessage(env, ctx, msg.chat.id, text);
}

// ── /language ─────────────────────────────────────────────────────────────────
export async function handleLanguage(env: Env, ctx: LogContext, msg: TelegramMessage): Promise<void> {
  const settings = await getUserSettings(env, msg.from!.id);
  const args = (msg.text ?? "").split(" ").slice(1).join(" ").trim().toLowerCase();

  if (args === "en" || args === "english") {
    await updateUserLanguage(env, msg.from!.id, "en");
    log(ctx, "INFO", "Language updated to en");
    await sendMessage(env, ctx, msg.chat.id, "✅ Language set to *English*\\.");
    return;
  }

  if (args === "fa" || args === "persian" || args === "farsi" || args === "فارسی") {
    await updateUserLanguage(env, msg.from!.id, "fa");
    log(ctx, "INFO", "Language updated to fa");
    await sendMessage(env, ctx, msg.chat.id, "✅ زبان به *فارسی* تغییر یافت\\.");
    return;
  }

  // Show selection menu
  const current = settings.language === "en" ? "English 🇬🇧" : "Persian 🇮🇷";
  const text = [
    boldMd("🌍 Language Selection"),
    "",
    `Current: *${escapeMd(current)}*`,
    "",
    "Choose your preferred language:",
    `• Send ${codeMd("/language en")} for English 🇬🇧`,
    `• Send ${codeMd("/language fa")} for Persian \\(Farsi\\) 🇮🇷`,
    "",
    "Summaries will be generated in your selected language\\.",
  ].join("\n");

  await sendMessage(env, ctx, msg.chat.id, text);
}

// ── /store ────────────────────────────────────────────────────────────────────
export async function handleStore(env: Env, ctx: LogContext, msg: TelegramMessage): Promise<void> {
  const args = (msg.text ?? "").split(" ").slice(1).join(" ").trim().toLowerCase();

  if (args === "on") {
    await updateStoreHistory(env, msg.from!.id, true);
    log(ctx, "INFO", "History storage enabled");
    await sendMessage(
      env,
      ctx,
      msg.chat.id,
      "✅ History storage *enabled*\\. Your summaries will be saved for 30 days\\."
    );
    return;
  }

  if (args === "off") {
    await updateStoreHistory(env, msg.from!.id, false);
    log(ctx, "INFO", "History storage disabled");
    await sendMessage(
      env,
      ctx,
      msg.chat.id,
      "✅ History storage *disabled*\\. Summaries will not be stored\\."
    );
    return;
  }

  const settings = await getUserSettings(env, msg.from!.id);
  const status = settings.storeHistory ? "on ✅" : "off ❌";
  const text = [
    boldMd("💾 History Storage"),
    "",
    `Current status: *${escapeMd(status)}*`,
    "",
    `• Send ${codeMd("/store on")} to enable`,
    `• Send ${codeMd("/store off")} to disable`,
    "",
    "When enabled, your last 10 summaries are saved for 30 days\\.",
  ].join("\n");

  await sendMessage(env, ctx, msg.chat.id, text);
}

// ── /settings ─────────────────────────────────────────────────────────────────
export async function handleSettings(env: Env, ctx: LogContext, msg: TelegramMessage): Promise<void> {
  const settings = await getUserSettings(env, msg.from!.id);

  const langDisplay: Record<Language, string> = { en: "English 🇬🇧", fa: "Persian 🇮🇷" };
  const lengthDisplay: Record<SummaryLength, string> = {
    short: "Short ⚡",
    medium: "Medium ⚖️",
    detailed: "Detailed 📖",
  };

  const lastUsageStr =
    settings.lastUsage > 0
      ? escapeMd(new Date(settings.lastUsage * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC")
      : "Never";

  const text = [
    boldMd("⚙️ Your Settings"),
    "",
    `🌍 *Language:* ${escapeMd(langDisplay[settings.language] ?? "English 🇬🇧")}`,
    `📏 *Summary Length:* ${escapeMd(lengthDisplay[settings.summaryLength] ?? "Medium ⚖️")}`,
    `💾 *History Storage:* ${settings.storeHistory ? "On ✅" : "Off ❌"}`,
    "",
    boldMd("📊 Usage Stats"),
    `🔢 *Total Summaries:* ${escapeMd(String(settings.usageCount))}`,
    `🕐 *Last Used:* ${lastUsageStr}`,
    "",
    boldMd("🛠 Change Settings"),
    `• ${codeMd("/language")} — Change language`,
    `• ${codeMd("/store on/off")} — Toggle history`,
    `• Reply with ${codeMd("short")}\\, ${codeMd("medium")}\\, or ${codeMd("detailed")} to change length`,
  ].join("\n");

  await sendMessage(env, ctx, msg.chat.id, text);
}

// ── Length Command Shortcuts ──────────────────────────────────────────────────
export async function handleLengthChange(
  env: Env,
  ctx: LogContext,
  msg: TelegramMessage,
  length: SummaryLength
): Promise<void> {
  await updateSummaryLength(env, msg.from!.id, length);
  const labels: Record<SummaryLength, string> = {
    short: "Short ⚡",
    medium: "Medium ⚖️",
    detailed: "Detailed 📖",
  };
  await sendMessage(
    env,
    ctx,
    msg.chat.id,
    `✅ Summary length set to *${escapeMd(labels[length])}*\\.`
  );
}

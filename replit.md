# Telegram AI Summarizer Bot

A production-ready Telegram bot that summarizes text, articles, and URLs using Cloudflare AI. Runs entirely on Cloudflare Workers with no external backend.

## Run & Operate

- `cd artifacts/telegram-bot && pnpm run typecheck` — typecheck the Workers project
- `cd artifacts/telegram-bot && wrangler dev` — run locally with Wrangler
- `cd artifacts/telegram-bot && wrangler deploy` — deploy to Cloudflare Workers
- See `artifacts/telegram-bot/SETUP.md` for full deployment instructions

## Stack

- **Runtime:** Cloudflare Workers (Wrangler, ES modules)
- **AI:** Cloudflare Workers AI — `@cf/meta/llama-3.1-8b-instruct`
- **Storage:** Cloudflare KV (user settings, rate limits, history)
- **Telegram:** Webhook mode (no polling), MarkdownV2 output
- **Language:** TypeScript 5.x, strict mode

## Where things live

- `artifacts/telegram-bot/src/index.ts` — main Worker entry point, webhook routing
- `artifacts/telegram-bot/src/telegram.ts` — Telegram API client, URL fetcher, summary formatter
- `artifacts/telegram-bot/src/ai.ts` — Cloudflare AI summarization module
- `artifacts/telegram-bot/src/commands.ts` — `/start`, `/help`, `/summary`, `/language`, `/store`, `/settings`
- `artifacts/telegram-bot/src/storage.ts` — KV abstraction (settings, rate limiting, history)
- `artifacts/telegram-bot/src/utils.ts` — MarkdownV2 escaping, URL extraction, logging, language detection
- `artifacts/telegram-bot/src/types.ts` — all TypeScript interfaces
- `artifacts/telegram-bot/wrangler.toml` — Cloudflare Workers config
- `artifacts/telegram-bot/SETUP.md` — full deployment guide

## Architecture decisions

- **Webhook-only mode:** No polling loop — zero idle cost, instant cold starts
- **Structured AI output:** Strict JSON schema enforced via system prompt, with a safe fallback parser
- **KV-backed rate limiting:** Per-user sliding window tracked in Cloudflare KV, resets automatically
- **MarkdownV2 safe formatting:** All dynamic text runs through `escapeMd()` before sending to Telegram
- **Language auto-detection:** Unicode range heuristic detects Persian/Arabic script for auto-routing

## Product

The bot accepts any text, forwarded message, or URL and returns a structured summary with: one-sentence overview, key bullet points, important facts, TL;DR, keywords, hashtags, reading time, and a final takeaway. Users can configure language (English/Persian), summary length (short/medium/detailed), and history storage via commands.

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- `wrangler.toml` KV namespace IDs must be filled in after `wrangler kv namespace create BOT_KV`
- Secrets (`BOT_TOKEN`, `WEBHOOK_SECRET`) must be set via `wrangler secret put` — never in `wrangler.toml`
- Telegram webhook must be registered with matching `secret_token` after each deploy URL change
- `allowImportingTsExtensions: true` required in tsconfig for `.ts` import paths (Workers convention)

## Pointers

- See `artifacts/telegram-bot/SETUP.md` for complete BotFather + Cloudflare deployment walkthrough
- See `artifacts/telegram-bot/.env.example` for environment variable reference

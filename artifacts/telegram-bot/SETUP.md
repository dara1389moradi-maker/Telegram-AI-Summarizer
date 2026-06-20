# Telegram AI Summarizer Bot — Setup Guide

## Overview

This bot runs on **Cloudflare Workers** using Wrangler. It uses:
- **Cloudflare AI** (Workers AI binding) for summarization
- **Cloudflare KV** for user settings, rate limiting, and history
- **Telegram Bot API** in webhook mode (no polling)

---

## Prerequisites

- [Cloudflare account](https://dash.cloudflare.com/sign-up) (free tier works)
- [Node.js 18+](https://nodejs.org/)
- [pnpm](https://pnpm.io/)
- A Telegram account to create a bot via BotFather

---

## Step 1 — Create Your Telegram Bot

1. Open Telegram and search for `@BotFather`
2. Send `/newbot` and follow the prompts
3. Copy the **Bot Token** (looks like `123456789:ABCdefGHIjklMNOpqrSTUvwxyz`)
4. Optionally, set bot commands via BotFather:
   ```
   /setcommands
   ```
   Then paste:
   ```
   start - Welcome message and overview
   help - Show all available commands
   summary - How to use summarization
   language - Switch language (English/Persian)
   store - Toggle history storage (/store on or /store off)
   settings - View your current preferences
   ```

---

## Step 2 — Install Dependencies

```bash
cd artifacts/telegram-bot
pnpm install
```

---

## Step 3 — Create KV Namespace

```bash
# Create production KV namespace
wrangler kv namespace create BOT_KV

# Create preview KV namespace (for local dev)
wrangler kv namespace create BOT_KV --preview
```

Copy the `id` and `preview_id` from the output and update `wrangler.toml`:

```toml
[[kv_namespaces]]
binding = "BOT_KV"
id = "PASTE_YOUR_KV_ID_HERE"
preview_id = "PASTE_YOUR_PREVIEW_ID_HERE"
```

---

## Step 4 — Set Secrets via Wrangler

Never put real secrets in `wrangler.toml` or commit them.

```bash
# Set your Telegram bot token
wrangler secret put BOT_TOKEN
# Paste your token when prompted

# Set a random webhook secret (generate one yourself)
wrangler secret put WEBHOOK_SECRET
# Example: openssl rand -hex 32
```

---

## Step 5 — Deploy to Cloudflare Workers

```bash
wrangler deploy
```

After deployment, note your Worker URL:
```
https://telegram-ai-summarizer-bot.<your-subdomain>.workers.dev
```

---

## Step 6 — Register Telegram Webhook

Replace `BOT_TOKEN` and `WORKER_URL` with your values:

```bash
curl -X POST "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://<WORKER_URL>/webhook",
    "secret_token": "<YOUR_WEBHOOK_SECRET>",
    "allowed_updates": ["message", "edited_message", "channel_post", "callback_query"],
    "drop_pending_updates": true
  }'
```

Verify the webhook is set:

```bash
curl "https://api.telegram.org/bot<BOT_TOKEN>/getWebhookInfo"
```

---

## Step 7 — Test Your Bot

1. Open Telegram, find your bot
2. Send `/start` — you should see a welcome message
3. Paste any text and the bot will summarize it
4. Send a URL (e.g., a news article) and it will fetch and summarize it

---

## Local Development

Run the Worker locally with Wrangler:

```bash
wrangler dev
```

For local testing with Telegram webhooks, use [ngrok](https://ngrok.com/) or [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-apps/):

```bash
# In one terminal
wrangler dev

# In another terminal
ngrok http 8787
# Note your ngrok URL: https://xxxx.ngrok.io

# Register ngrok URL as webhook
curl -X POST "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url": "https://xxxx.ngrok.io/webhook", "secret_token": "<WEBHOOK_SECRET>"}'
```

---

## Project Structure

```
artifacts/telegram-bot/
├── src/
│   ├── index.ts        # Main Worker entry point (webhook routing)
│   ├── telegram.ts     # Telegram API client (send messages, fetch URLs)
│   ├── ai.ts           # Cloudflare AI summarization module
│   ├── commands.ts     # Bot command handlers (/start, /help, etc.)
│   ├── storage.ts      # KV abstraction (settings, rate limits, history)
│   ├── utils.ts        # MarkdownV2 escaping, URL extraction, logging
│   └── types.ts        # TypeScript interfaces and types
├── wrangler.toml       # Cloudflare Workers configuration
├── tsconfig.json       # TypeScript config (Workers-compatible)
├── package.json        # Dependencies
├── .env.example        # Environment variable reference
└── SETUP.md            # This file
```

---

## Configuration Reference

### `wrangler.toml` Variables

| Variable | Default | Description |
|---|---|---|
| `RATE_LIMIT_MAX` | `20` | Max requests per user per hour |
| `RATE_LIMIT_WINDOW_SECONDS` | `3600` | Rate limit window in seconds |
| `MAX_INPUT_CHARS` | `15000` | Max input characters before truncation |
| `DEFAULT_LANGUAGE` | `en` | Default summary language (`en` or `fa`) |
| `DEFAULT_SUMMARY_LENGTH` | `medium` | Default length (`short`/`medium`/`detailed`) |

### Secrets (via `wrangler secret put`)

| Secret | Description |
|---|---|
| `BOT_TOKEN` | Telegram Bot API token from BotFather |
| `WEBHOOK_SECRET` | Random secret to validate webhook origin |

### Cloudflare Bindings

| Binding | Type | Purpose |
|---|---|---|
| `BOT_KV` | KV Namespace | User settings, rate limits, history |
| `AI` | Workers AI | Cloudflare AI inference |

---

## Supported Bot Commands

| Command | Description |
|---|---|
| `/start` | Welcome message and capabilities overview |
| `/help` | Full command reference |
| `/summary` | Usage guide for summarization |
| `/language en` | Switch to English |
| `/language fa` | Switch to Persian (Farsi) |
| `/store on` | Enable history storage |
| `/store off` | Disable history storage |
| `/settings` | View current preferences and usage stats |

**Shortcut commands** (just send the text):
- `short` — Set summary length to short
- `medium` — Set summary length to medium
- `detailed` — Set summary length to detailed

---

## Troubleshooting

**Bot doesn't respond:**
- Check `wrangler tail` for live logs: `wrangler tail`
- Verify webhook is registered: `curl https://api.telegram.org/bot<TOKEN>/getWebhookInfo`
- Ensure `WEBHOOK_SECRET` matches what you set in the webhook registration

**"Unauthorized" errors:**
- The `X-Telegram-Bot-Api-Secret-Token` header must match your `WEBHOOK_SECRET`

**AI errors:**
- Verify the `[ai]` binding is present in `wrangler.toml`
- Check Cloudflare Workers AI is enabled on your account

**KV errors:**
- Confirm the `id` in `[[kv_namespaces]]` matches your created namespace
- Run `wrangler kv namespace list` to see all namespaces

---

## Viewing Live Logs

```bash
wrangler tail
```

Logs include: request ID, user ID, execution time, and error details.

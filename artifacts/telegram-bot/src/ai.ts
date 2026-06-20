import type { Env, SummaryResult, SummaryLength, Language } from "./types.ts";
import type { LogContext } from "./types.ts";
import { log } from "./utils.ts";

const AI_MODEL = "@cf/meta/llama-3.1-8b-instruct";

const SUMMARY_LENGTH_INSTRUCTIONS: Record<SummaryLength, string> = {
  short: "Keep the summary concise: 2-3 bullet points, brief facts, short takeaway.",
  medium: "Provide a balanced summary: 4-6 bullet points, key facts, clear takeaway.",
  detailed: "Provide a comprehensive summary: 7-10 bullet points, all important facts, detailed takeaway.",
};

const LANGUAGE_INSTRUCTIONS: Record<Language, string> = {
  en: "Respond entirely in English.",
  fa: "پاسخ را کاملاً به فارسی بنویس. همه‌ی بخش‌ها باید به زبان فارسی باشند.",
};

function buildSystemPrompt(length: SummaryLength, language: Language): string {
  return `You are a precise, factual AI summarizer. Your task is to produce structured summaries of text, articles, or web content.

STRICT RULES:
- Never hallucinate or invent facts not present in the provided text.
- Never add opinions, speculation, or information from outside the provided text.
- If the content is insufficient to answer a field, use "N/A".
- Be factually accurate at all times.

${SUMMARY_LENGTH_INSTRUCTIONS[length]}
${LANGUAGE_INSTRUCTIONS[language]}

You MUST respond with a valid JSON object using EXACTLY this structure:
{
  "title": "Generated title for the content",
  "overview": "One-sentence overview of the entire content",
  "bullets": ["Key point 1", "Key point 2", "..."],
  "facts": ["Important fact 1", "Important fact 2", "..."],
  "takeaway": "Final takeaway or conclusion in one or two sentences",
  "tldr": "TL;DR in one punchy sentence",
  "keywords": ["keyword1", "keyword2", "keyword3", "keyword4", "keyword5"],
  "hashtags": ["#hashtag1", "#hashtag2", "#hashtag3"],
  "detectedLanguage": "language name in English (e.g. English, Persian, Spanish)"
}

Do not include any text outside the JSON object.`;
}

export async function summarizeContent(
  env: Env,
  ctx: LogContext,
  content: string,
  length: SummaryLength,
  language: Language
): Promise<SummaryResult> {
  const systemPrompt = buildSystemPrompt(length, language);

  log(ctx, "INFO", "Calling Cloudflare AI", { model: AI_MODEL, contentLength: content.length });

  const response = await env.AI.run(AI_MODEL, {
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: `Please summarize the following content:\n\n${content}` },
    ],
    max_tokens: 1024,
    temperature: 0.1,
  } as Parameters<typeof env.AI.run>[1]);

  const rawText = (response as { response?: string }).response ?? "";

  log(ctx, "INFO", "AI response received", { responseLength: rawText.length });

  return parseAiResponse(rawText, content, language);
}

function parseAiResponse(rawText: string, originalContent: string, language: Language): SummaryResult {
  const readingTimeMin = Math.max(1, Math.round(originalContent.trim().split(/\s+/).length / 200));

  try {
    // Extract JSON from the response (handle any surrounding text)
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("No JSON found in response");

    const parsed = JSON.parse(jsonMatch[0]) as Partial<SummaryResult> & {
      bullets?: unknown[];
      facts?: unknown[];
      keywords?: unknown[];
      hashtags?: unknown[];
    };

    return {
      title: typeof parsed.title === "string" ? parsed.title : undefined,
      overview: typeof parsed.overview === "string" ? parsed.overview : "Summary unavailable.",
      bullets: Array.isArray(parsed.bullets) ? parsed.bullets.map(String) : [],
      facts: Array.isArray(parsed.facts) ? parsed.facts.map(String) : [],
      takeaway: typeof parsed.takeaway === "string" ? parsed.takeaway : "",
      tldr: typeof parsed.tldr === "string" ? parsed.tldr : "",
      keywords: Array.isArray(parsed.keywords) ? parsed.keywords.map(String).slice(0, 8) : [],
      hashtags: Array.isArray(parsed.hashtags) ? parsed.hashtags.map(String).slice(0, 5) : [],
      readingTimeMin,
      language,
      detectedLanguage: typeof parsed.detectedLanguage === "string" ? parsed.detectedLanguage : undefined,
    };
  } catch {
    // Fallback: return a basic structured response
    return {
      overview: rawText.slice(0, 200) || "Summary unavailable.",
      bullets: [],
      facts: [],
      takeaway: "",
      tldr: "",
      keywords: [],
      hashtags: [],
      readingTimeMin,
      language,
    };
  }
}

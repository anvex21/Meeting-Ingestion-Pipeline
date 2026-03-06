import { ChatOpenAI } from "@langchain/openai";
import { ChatGroq } from "@langchain/groq";
import { z } from "zod";

export type LLMProvider = "openai" | "groq";

// Output schema

export const ActionItemSchema = z.object({
  text: z.string().min(1),
  owner: z.string().nullable().default(null),
  due_date: z.string().nullable().default(null),
});

export const NextStepSchema = z.object({
  text: z.string().min(1),
  owner: z.string().nullable().default(null),
});

export const NotesSchema = z.object({
  summary: z.string().min(1),
  action_items: z.array(ActionItemSchema).default([]),
  decisions: z.array(z.string()).default([]),
  key_takeaways: z.array(z.string()).default([]),
  topics: z.array(z.string()).default([]),
  next_steps: z.array(NextStepSchema).default([]),
});

export type GeneratedNotes = z.infer<typeof NotesSchema>;


export const MIN_TRANSCRIPT_CHARS = 50;
export const MAX_TRANSCRIPT_CHARS = 50_000; // ~12,500 tokens — safe for OpenAI/Gemini
// Groq free tier hard limit is ~12,000 tokens per request (input + output).
// Cyrillic/Bulgarian text tokenizes at ~2 chars/token, so 20,000 chars ≈ 10,000 tokens.
// With ~400 prompt tokens + ~800 response tokens, total stays well under 12,000.
export const MAX_TRANSCRIPT_CHARS_GROQ = 20_000;

// Retry

export async function withRetry<T>(
  fn: () => Promise<T>,
  { maxAttempts = 3, baseDelayMs = 1_000, maxDelayMs = 15_000 } = {}
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts - 1) {
        const jitter = Math.random() * 500;
        const delay = Math.min(baseDelayMs * 2 ** attempt + jitter, maxDelayMs);
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }
  throw lastError;
}

// JSON Repair

export function extractJsonFromText(raw: string): string {
  // 1. Try to extract from ```json ... ``` blocks
  const codeBlock = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (codeBlock) return codeBlock[1].trim();

  // 2. Find the outermost { ... } block
  const firstBrace = raw.indexOf("{");
  const lastBrace = raw.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return raw.slice(firstBrace, lastBrace + 1);
  }

  return raw;
}

export function repairAndParse(raw: string): unknown {
  // Attempt 1: direct parse
  try {
    return JSON.parse(raw);
  } catch {}

  // Attempt 2: extract from markdown / find braces
  const extracted = extractJsonFromText(raw);
  try {
    return JSON.parse(extracted);
  } catch {}

  // Attempt 3: basic repair — trailing commas, single quotes
  const repaired = extracted
    .replace(/,\s*([}\]])/g, "$1") // trailing commas
    .replace(/'/g, '"'); // single → double quotes
  try {
    return JSON.parse(repaired);
  } catch {}

  throw new Error("Could not parse LLM response as JSON");
}

// Deduplication

export function deduplicateActionItems(
  items: GeneratedNotes["action_items"]
): GeneratedNotes["action_items"] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = item.text
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Prompt

export function buildPrompt(
  title: string,
  transcript: string,
  truncationNote = ""
): string {
  return `You are an expert meeting analyst. Analyse the transcript below and return structured notes as JSON.

All output values MUST be written in Bulgarian (bg). The transcript may contain sentences in other languages (English, etc.) — translate them into Bulgarian in your output.

Meeting: ${title}${truncationNote}

TRANSCRIPT:
---
${transcript}
---

Return a single JSON object with exactly these fields:
{
  "summary": "2–4 sentence overview of the meeting",
  "action_items": [{ "text": "task", "owner": "name or null", "due_date": "ISO date or null" }],
  "decisions": ["decision made"],
  "key_takeaways": ["insight"],
  "topics": ["subject discussed"],
  "next_steps": [{ "text": "follow-up", "owner": "name or null" }]
}

Rules:
- Write every string value in Bulgarian. Translate anything that is not already in Bulgarian.
- Set owner/due_date to null when not explicitly mentioned — never invent them.
- Return [] for any array when there is no data.
- Deduplicate action_items — do not repeat the same task.
- Respond with raw JSON only, no markdown, no code fences.`;
}

// Main generator

export interface GenerateNotesResult {
  notes: GeneratedNotes;
  llm_raw: string;
  truncated: boolean;
}

export async function generateNotes(
  transcript: string,
  meetingTitle: string,
  provider: LLMProvider = "openai"
): Promise<GenerateNotesResult> {
  // Edge case: transcript too short
  if (transcript.trim().length < MIN_TRANSCRIPT_CHARS) {
    const notes = NotesSchema.parse({
      summary: "Transcript too short to generate meaningful notes.",
      action_items: [],
      decisions: [],
      key_takeaways: [],
      topics: [],
      next_steps: [],
    });
    return { notes, llm_raw: "", truncated: false };
  }

  // Edge case: transcript too long — truncate with a notice in the prompt
  const maxChars = provider === "groq" ? MAX_TRANSCRIPT_CHARS_GROQ : MAX_TRANSCRIPT_CHARS;
  const truncated = transcript.length > maxChars;
  const workingTranscript = truncated
    ? transcript.slice(0, maxChars)
    : transcript;
  const truncationNote = truncated
    ? `\n\n[Note: transcript was truncated to ${maxChars.toLocaleString()} characters for processing.]`
    : "";

  let model: { invoke: (prompt: string) => Promise<{ content: unknown }> };

  if (provider === "groq") {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) throw new Error("Missing GROQ_API_KEY environment variable");
    model = new ChatGroq({
      model: "llama-3.3-70b-versatile",
      apiKey,
      temperature: 0,
      maxRetries: 0,
    });
  } else {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) throw new Error("Missing OPENAI_API_KEY environment variable");
    model = new ChatOpenAI({
      model: "gpt-4o",
      apiKey,
      temperature: 0,
      maxRetries: 0,
    });
  }

  const prompt = buildPrompt(meetingTitle, workingTranscript, truncationNote);

  // Single path: plain invoke + manual JSON repair (more reliable than withStructuredOutput)
  const TIMEOUT_MS = 60_000;
  const invokeWithTimeout = () =>
    Promise.race([
      model.invoke(prompt),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("LLM call timed out after 60s")), TIMEOUT_MS)
      ),
    ]);

  const response = await withRetry(invokeWithTimeout);
  const llm_raw =
    typeof response.content === "string"
      ? response.content
      : JSON.stringify(response.content);

  const parsed = repairAndParse(llm_raw);
  const notes: GeneratedNotes = NotesSchema.parse(parsed);

  // Post-process: deduplicate action items
  const cleaned: GeneratedNotes = {
    ...notes,
    action_items: deduplicateActionItems(notes.action_items ?? []),
  };

  return { notes: cleaned, llm_raw, truncated };
}

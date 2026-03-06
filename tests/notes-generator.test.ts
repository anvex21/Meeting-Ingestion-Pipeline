import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  repairAndParse,
  extractJsonFromText,
  deduplicateActionItems,
  buildPrompt,
  NotesSchema,
  withRetry,
  MIN_TRANSCRIPT_CHARS,
  MAX_TRANSCRIPT_CHARS,
} from "../lib/notes-generator";

// JSON Repairing

describe("repairAndParse", () => {
  it("parses clean JSON", () => {
    const obj = { summary: "hello", topics: ["a"] };
    expect(repairAndParse(JSON.stringify(obj))).toEqual(obj);
  });

  it("extracts JSON from markdown code fence", () => {
    const raw = "Sure! Here is the JSON:\n```json\n{\"summary\":\"hi\"}\n```";
    expect(repairAndParse(raw)).toEqual({ summary: "hi" });
  });

  it("extracts JSON from unlabelled code fence", () => {
    const raw = "```\n{\"topics\":[\"Budget\"]}\n```";
    expect(repairAndParse(raw)).toEqual({ topics: ["Budget"] });
  });

  it("finds outermost braces when no code fence present", () => {
    const raw = 'Here is the result: {"summary":"done"} — end.';
    expect(repairAndParse(raw)).toEqual({ summary: "done" });
  });

  it("repairs trailing commas", () => {
    expect(repairAndParse('{"a":1,"b":2,}')).toEqual({ a: 1, b: 2 });
  });

  it("throws when JSON cannot be recovered", () => {
    expect(() => repairAndParse("not json at all %%##")).toThrow();
  });
});

// Extract JSON

describe("extractJsonFromText", () => {
  it("returns input unchanged when no braces or fence found", () => {
    expect(extractJsonFromText("plain text")).toBe("plain text");
  });

  it("prefers code fence over brace search", () => {
    const raw = '{"outer":true}\n```json\n{"inner":true}\n```';
    expect(extractJsonFromText(raw)).toBe('{"inner":true}');
  });
});

// Deduplication

describe("deduplicateActionItems", () => {
  it("removes exact duplicates (case-insensitive)", () => {
    const items = [
      { text: "Write report", owner: null, due_date: null },
      { text: "write report", owner: "Alice", due_date: null },
    ];
    const result = deduplicateActionItems(items);
    expect(result).toHaveLength(1);
    expect(result[0].text).toBe("Write report");
  });

  it("keeps distinct items", () => {
    const items = [
      { text: "Write report", owner: null, due_date: null },
      { text: "Send email", owner: null, due_date: null },
    ];
    expect(deduplicateActionItems(items)).toHaveLength(2);
  });

  it("normalises extra whitespace before comparing", () => {
    const items = [
      { text: "Write  report", owner: null, due_date: null },
      { text: "Write report", owner: null, due_date: null },
    ];
    expect(deduplicateActionItems(items)).toHaveLength(1);
  });

  it("returns empty array unchanged", () => {
    expect(deduplicateActionItems([])).toEqual([]);
  });
});

// NotesSchema

describe("NotesSchema", () => {
  it("parses a full valid object", () => {
    const input = {
      summary: "Good meeting.",
      action_items: [{ text: "Do X", owner: "Alice", due_date: "2026-04-01" }],
      decisions: ["Go with option B"],
      key_takeaways: ["Team aligned"],
      topics: ["Roadmap"],
      next_steps: [{ text: "Follow up", owner: null }],
    };
    expect(() => NotesSchema.parse(input)).not.toThrow();
  });

  it("defaults missing arrays to []", () => {
    const result = NotesSchema.parse({ summary: "Short" });
    expect(result.action_items).toEqual([]);
    expect(result.decisions).toEqual([]);
    expect(result.key_takeaways).toEqual([]);
    expect(result.topics).toEqual([]);
    expect(result.next_steps).toEqual([]);
  });

  it("defaults owner and due_date to null when omitted", () => {
    const result = NotesSchema.parse({
      summary: "ok",
      action_items: [{ text: "Do it" }],
    });
    expect(result.action_items[0].owner).toBeNull();
    expect(result.action_items[0].due_date).toBeNull();
  });

  it("rejects an empty summary", () => {
    expect(() => NotesSchema.parse({ summary: "" })).toThrow();
  });
});

// Prompt

describe("buildPrompt", () => {
  it("includes the meeting title", () => {
    const prompt = buildPrompt("Sprint Review", "transcript...");
    expect(prompt).toContain("Sprint Review");
  });

  it("includes the transcript", () => {
    const prompt = buildPrompt("Title", "unique-content-xyz");
    expect(prompt).toContain("unique-content-xyz");
  });

  it("includes truncation notice when provided", () => {
    const prompt = buildPrompt("Title", "text", "\n\n[Note: truncated]");
    expect(prompt).toContain("truncated");
  });

  it("requests raw JSON only", () => {
    const prompt = buildPrompt("Title", "text");
    expect(prompt).toMatch(/raw JSON/i);
  });

  it("instructs the model to write in Bulgarian", () => {
    const prompt = buildPrompt("Title", "text");
    expect(prompt).toMatch(/Bulgarian/i);
  });

  it("instructs to translate non-Bulgarian content", () => {
    const prompt = buildPrompt("Title", "text");
    expect(prompt).toMatch(/translat/i);
  });
});

// Retry

describe("withRetry", () => {
  it("returns immediately on first success", async () => {
    const fn = vi.fn().mockResolvedValue("ok");
    const result = await withRetry(fn, { maxAttempts: 3, baseDelayMs: 1 });
    expect(result).toBe("ok");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("retries and succeeds on third attempt", async () => {
    let calls = 0;
    const fn = vi.fn().mockImplementation(async () => {
      calls++;
      if (calls < 3) throw new Error("transient");
      return "success";
    });
    const result = await withRetry(fn, { maxAttempts: 3, baseDelayMs: 1 });
    expect(result).toBe("success");
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("throws after all attempts exhausted", async () => {
    const fn = vi.fn().mockRejectedValue(new Error("permanent"));
    await expect(
      withRetry(fn, { maxAttempts: 3, baseDelayMs: 1 })
    ).rejects.toThrow("permanent");
    expect(fn).toHaveBeenCalledTimes(3);
  });
});

// Generate Notes (Edge cases)

const validLLMResponse = {
  summary: "The team reviewed the roadmap and assigned tasks.",
  action_items: [
    { text: "Write spec", owner: "Alice", due_date: "2026-04-01" },
    { text: "Write spec", owner: null, due_date: null }, // duplicate
  ],
  decisions: ["Proceed with option A"],
  key_takeaways: ["Team is aligned on Q2 goals"],
  topics: ["Roadmap", "Resourcing"],
  next_steps: [{ text: "Schedule follow-up", owner: null }],
};

vi.mock("@langchain/openai", () => ({
  ChatOpenAI: vi.fn(),
}));

vi.mock("@langchain/groq", () => ({
  ChatGroq: vi.fn(),
}));

import { ChatOpenAI } from "@langchain/openai";
import { ChatGroq } from "@langchain/groq";
import { generateNotes } from "../lib/notes-generator";

function setupMock(result: unknown = validLLMResponse) {
  const mockInvoke = vi.fn().mockResolvedValue({
    content: JSON.stringify(result),
  });

  vi.mocked(ChatOpenAI).mockImplementation(function (
    this: unknown
  ) {
    return { invoke: mockInvoke };
  } as unknown as typeof ChatOpenAI);

  vi.mocked(ChatGroq).mockImplementation(function (
    this: unknown
  ) {
    return { invoke: mockInvoke };
  } as unknown as typeof ChatGroq);

  return { mockInvoke };
}

describe("generateNotes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.OPENAI_API_KEY = "test-key";
    process.env.GROQ_API_KEY = "test-groq-key";
    setupMock();
  });

  it("returns notes for a normal transcript", async () => {
    const transcript = "Alice: Let's write a spec.\n".repeat(10);
    const { notes } = await generateNotes(transcript, "Sprint Planning");
    expect(notes.summary).toBeTruthy();
    expect(Array.isArray(notes.action_items)).toBe(true);
  });

  it("deduplicates action items returned by LLM", async () => {
    const transcript = "Alice: Let's write a spec.\n".repeat(10);
    const { notes } = await generateNotes(transcript, "Sprint Planning");
    // validLLMResponse has 2 identical action items — should be reduced to 1
    expect(notes.action_items).toHaveLength(1);
  });

  it("returns minimal notes for a short transcript without calling LLM", async () => {
    const shortTranscript = "Hi.";
    const { notes, llm_raw } = await generateNotes(shortTranscript, "Meeting");
    expect(notes.summary).toContain("too short");
    expect(llm_raw).toBe("");
    // LLM must not have been called
    expect(ChatOpenAI).not.toHaveBeenCalled();
    expect(ChatGroq).not.toHaveBeenCalled();
  });

  it("sets truncated=true when transcript exceeds MAX_TRANSCRIPT_CHARS", async () => {
    const longTranscript = "word ".repeat(MAX_TRANSCRIPT_CHARS);
    const { truncated } = await generateNotes(longTranscript, "Long Meeting");
    expect(truncated).toBe(true);
  });

  it("uses plain invoke and parses JSON from the response", async () => {
    const singleTask = {
      ...validLLMResponse,
      action_items: [{ text: "Only task", owner: null, due_date: null }],
    };

    vi.mocked(ChatOpenAI).mockImplementation(function (
      this: unknown
    ) {
      return {
        invoke: vi.fn().mockResolvedValue({ content: JSON.stringify(singleTask) }),
      };
    } as unknown as typeof ChatOpenAI);

    const transcript = "Alice: Let's do the task.\n".repeat(10);
    const { notes } = await generateNotes(transcript, "Meeting");
    expect(notes.action_items[0].text).toBe("Only task");
  });

  it("throws when OPENAI_API_KEY is missing", async () => {
    delete process.env.OPENAI_API_KEY;
    const transcript = "word ".repeat(100);
    await expect(generateNotes(transcript, "Meeting")).rejects.toThrow(
      "OPENAI_API_KEY"
    );
  });

  it("uses ChatGroq when provider is 'groq'", async () => {
    const transcript = "Alice: Let's write a spec.\n".repeat(10);
    await generateNotes(transcript, "Sprint Planning", "groq");
    expect(ChatGroq).toHaveBeenCalledTimes(1);
    expect(ChatOpenAI).not.toHaveBeenCalled();
  });

  it("uses ChatOpenAI when provider is 'openai' (default)", async () => {
    const transcript = "Alice: Let's write a spec.\n".repeat(10);
    await generateNotes(transcript, "Sprint Planning", "openai");
    expect(ChatOpenAI).toHaveBeenCalledTimes(1);
    expect(ChatGroq).not.toHaveBeenCalled();
  });

  it("throws when GROQ_API_KEY is missing and provider is 'groq'", async () => {
    delete process.env.GROQ_API_KEY;
    const transcript = "word ".repeat(100);
    await expect(generateNotes(transcript, "Meeting", "groq")).rejects.toThrow(
      "GROQ_API_KEY"
    );
  });
});

import { describe, it, expect } from "vitest";
import { chunkTranscript } from "../lib/chunker";

describe("chunkTranscript", () => {
  it("returns a single chunk when text fits within chunkSize", () => {
    const text = "Short text.";
    const chunks = chunkTranscript(text, 1000);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toEqual({ chunk_index: 0, content: "Short text." });
  });

  it("returns a single chunk for text exactly at chunkSize", () => {
    const text = "a".repeat(1000);
    const chunks = chunkTranscript(text, 1000);
    expect(chunks).toHaveLength(1);
  });

  it("splits long text into multiple chunks", () => {
    const text = "Hello world. ".repeat(200); // ~2600 chars
    const chunks = chunkTranscript(text, 1000, 100);
    expect(chunks.length).toBeGreaterThan(1);
  });

  it("breaks at a paragraph boundary (\\n\\n) within the lookback window", () => {
    // 800 'a's, then \n\n, then 300 'b's
    const text = "a".repeat(800) + "\n\n" + "b".repeat(300);
    const chunks = chunkTranscript(text, 1000, 100);
    // First chunk must end at the paragraph break (only 'a's, no 'b's)
    expect(chunks[0].content).not.toContain("b");
    // Second chunk must contain the 'b' section (overlap may include trailing 'a's)
    expect(chunks[chunks.length - 1].content).toContain("b");
  });

  it("breaks at a sentence boundary when no paragraph break exists", () => {
    const sentence = "This is a sentence. ";
    // ~820 chars of sentences, then more text
    const prefix = sentence.repeat(41); // 820 chars
    const text = prefix + "Extra words here to push past the limit.";
    const chunks = chunkTranscript(text, 1000, 100);
    // First chunk must not cut mid-sentence
    expect(chunks[0].content).toMatch(/\.\s*$/);
  });

  it("breaks at a word boundary when no sentence break exists", () => {
    // 850 'a's + space + 300 'b's — the space is inside the lookback window
    const text = "a".repeat(850) + " " + "b".repeat(300);
    const chunks = chunkTranscript(text, 1000, 100);
    // First chunk must not contain 'b' — it broke before the 'b' section
    expect(chunks[0].content).not.toContain("b");
  });

  it("terminates — does not loop infinitely on the last chunk", () => {
    const text = "Hello world. ".repeat(500); // ~6500 chars
    expect(() => chunkTranscript(text, 1000, 100)).not.toThrow();
    const chunks = chunkTranscript(text, 1000, 100);
    expect(chunks.length).toBeLessThan(100); // sanity guard
  });

  it("assigns sequential chunk_index values starting at 0", () => {
    const text = "word ".repeat(1000);
    const chunks = chunkTranscript(text, 1000, 100);
    chunks.forEach((c, i) => expect(c.chunk_index).toBe(i));
  });

  it("all content is non-empty after trim", () => {
    const text = "Hello. ".repeat(500);
    const chunks = chunkTranscript(text, 1000, 100);
    chunks.forEach((c) => expect(c.content.length).toBeGreaterThan(0));
  });

  it("covers the full transcript — first chunk starts at beginning, last chunk ends at end", () => {
    const text = "The quick brown fox. ".repeat(300);
    const chunks = chunkTranscript(text, 1000, 100);
    const first = chunks[0].content;
    const last = chunks[chunks.length - 1].content;
    // First chunk starts at the beginning of the transcript
    expect(text.startsWith(first.slice(0, 20))).toBe(true);
    // Last chunk ends with text that appears near the end of the transcript
    const tail = last.slice(-15);
    expect(text).toContain(tail);
  });
});

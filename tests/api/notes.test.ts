import { describe, it, expect, vi, beforeEach } from "vitest";

// Supabase mock

const mockFrom = vi.fn();

vi.mock("@/lib/supabase", () => ({
  supabase: { from: (...args: unknown[]) => mockFrom(...args) },
}));

// Notes generator mock

const mockGenerateNotes = vi.fn();

vi.mock("@/lib/notes-generator", () => ({
  generateNotes: (...args: unknown[]) => mockGenerateNotes(...args),
}));


const { POST: postNotes } = await import("@/app/api/notes/route");
const { POST: postGenerateAll } = await import(
  "@/app/api/notes/generate-all/route"
);

// Helpers

const VALID_UUID = "3d31f106-be82-4a7e-b3a6-36180ef7617e";

function makeRequest(body: unknown, path = "/api/notes") {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const fakeNotes = {
  summary: "Среща за проект.",
  action_items: [{ text: "Изпрати имейл", owner: "Алис", due_date: null }],
  decisions: ["Одобрен е новият дизайн"],
  key_takeaways: ["Екипът е наясно с целите"],
  topics: ["Дизайн", "Ресурси"],
  next_steps: [{ text: "Планирай следваща среща", owner: null }],
};

// POST /api/notes 

describe("POST /api/notes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 400 for missing meeting_id", async () => {
    const res = await postNotes(makeRequest({}));
    expect(res.status).toBe(400);
  });

  it("returns 400 for invalid UUID", async () => {
    const res = await postNotes(makeRequest({ meeting_id: "not-a-uuid" }));
    expect(res.status).toBe(400);
  });

  it("returns 400 for numeric meeting_id", async () => {
    const res = await postNotes(makeRequest({ meeting_id: 12345 }));
    expect(res.status).toBe(400);
  });

  it("returns 404 when meeting not found", async () => {
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({ single: async () => ({ data: null, error: { message: "not found" } }) }),
      }),
    });
    const res = await postNotes(makeRequest({ meeting_id: VALID_UUID }));
    expect(res.status).toBe(404);
  });

  it("returns 409 when notes already exist", async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === "meetings") {
        return {
          select: () => ({
            eq: () => ({
              single: async () => ({
                data: { id: VALID_UUID, title: "Test", raw_transcript: "text" },
                error: null,
              }),
            }),
          }),
        };
      }
      // notes table — existing row found
      return {
        select: () => ({
          eq: () => ({
            limit: async () => ({ data: [{ id: "existing-note-id" }], error: null }),
          }),
        }),
      };
    });

    const res = await postNotes(makeRequest({ meeting_id: VALID_UUID }));
    expect(res.status).toBe(409);
  });

  it("returns 502 when LLM fails", async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === "meetings") {
        return {
          select: () => ({
            eq: () => ({
              single: async () => ({
                data: { id: VALID_UUID, title: "Test", raw_transcript: "long text..." },
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({ limit: async () => ({ data: [], error: null }) }),
        }),
      };
    });

    mockGenerateNotes.mockRejectedValue(new Error("LLM timeout"));

    const res = await postNotes(makeRequest({ meeting_id: VALID_UUID }));
    expect(res.status).toBe(502);
  });

  it("returns 201 on success", async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === "meetings") {
        return {
          select: () => ({
            eq: () => ({
              single: async () => ({
                data: { id: VALID_UUID, title: "Test", raw_transcript: "long text..." },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "notes") {
        return {
          select: () => ({
            eq: () => ({ limit: async () => ({ data: [], error: null }) }),
          }),
          insert: () => ({
            select: () => ({
              single: async () => ({ data: { id: "new-note-id" }, error: null }),
            }),
          }),
        };
      }
    });

    mockGenerateNotes.mockResolvedValue({
      notes: fakeNotes,
      llm_raw: JSON.stringify(fakeNotes),
      truncated: false,
    });

    const res = await postNotes(makeRequest({ meeting_id: VALID_UUID }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.notes_id).toBe("new-note-id");
  });
});

// POST /api/notes/generate-all

describe("POST /api/notes/generate-all", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 200 with processed:0 when all meetings have notes", async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === "meetings") {
        return {
          select: () => ({
            order: async () => ({
              data: [{ id: VALID_UUID, title: "Test", raw_transcript: "..." }],
              error: null,
            }),
          }),
        };
      }
      // notes table — already has entry
      return {
        select: async () => ({ data: [{ meeting_id: VALID_UUID }], error: null }),
      };
    });

    const res = await postGenerateAll();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.processed).toBe(0);
  });

  it("returns 500 when meetings query fails", async () => {
    mockFrom.mockReturnValue({
      select: () => ({
        order: async () => ({ data: null, error: { message: "DB error" } }),
      }),
    });

    const res = await postGenerateAll();
    expect(res.status).toBe(500);
  });

  it("records errors per meeting without stopping batch", async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === "meetings") {
        return {
          select: () => ({
            order: async () => ({
              data: [
                { id: VALID_UUID, title: "Meeting A", raw_transcript: "..." },
              ],
              error: null,
            }),
          }),
        };
      }
      return {
        select: async () => ({ data: [], error: null }),
        insert: async () => ({ error: null }),
      };
    });

    mockGenerateNotes.mockRejectedValue(new Error("LLM failed"));

    const res = await postGenerateAll();
    const body = await res.json();
    expect(body.failed).toBe(1);
    expect(body.results[0].status).toBe("error");
  });
});

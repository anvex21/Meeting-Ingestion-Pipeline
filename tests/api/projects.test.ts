import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock the Supabase client before importing the route handler
const mockInsert = vi.fn();
const mockSelect = vi.fn();
const mockSingle = vi.fn();

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: () => ({
      select: mockSelect,
      insert: () => ({ select: () => ({ single: mockSingle }) }),
      order: () => ({ data: [], error: null }),
    }),
  },
}));

// Import after mock is set up
const { GET, POST } = await import("@/app/api/projects/route");

function postJson(body: unknown) {
  return new Request("http://localhost/api/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/projects — validation", () => {
  beforeEach(() => {
    mockSingle.mockResolvedValue({
      data: { id: "uuid-1", name: "test", org_name: "org", created_at: "" },
      error: null,
    });
    mockSelect.mockReturnValue({ order: () => ({ data: [], error: null }) });
  });

  it("returns 400 when name is missing", async () => {
    const res = await POST(postJson({ org_name: "Org" }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/required/i);
  });

  it("returns 400 when org_name is missing", async () => {
    const res = await POST(postJson({ name: "My Project" }));
    expect(res.status).toBe(400);
  });

  it("returns 400 when name is empty string", async () => {
    const res = await POST(postJson({ name: "   ", org_name: "Org" }));
    expect(res.status).toBe(400);
  });

  it("returns 400 when name exceeds 100 characters", async () => {
    const res = await POST(postJson({ name: "a".repeat(101), org_name: "Org" }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/100/);
  });

  it("returns 400 when org_name exceeds 100 characters", async () => {
    const res = await POST(postJson({ name: "Project", org_name: "o".repeat(101) }));
    expect(res.status).toBe(400);
  });

  it("trims whitespace and accepts valid input", async () => {
    const res = await POST(postJson({ name: "  My Project  ", org_name: "  Org  " }));
    expect(res.status).toBe(201);
  });

  it("returns 400 when non-string name is provided", async () => {
    const res = await POST(postJson({ name: 123, org_name: "Org" }));
    expect(res.status).toBe(400);
  });
});

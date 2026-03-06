import { describe, it, expect, vi, beforeEach } from "vitest";

const mockUpdate = vi.fn();
const mockEq = vi.fn();

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: () => ({
      update: mockUpdate,
    }),
  },
}));

const { PATCH } = await import("@/app/api/meetings/[id]/route");

function patchJson(id: string, body: unknown) {
  return {
    request: new Request(`http://localhost/api/meetings/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    params: Promise.resolve({ id }),
  };
}

describe("PATCH /api/meetings/[id] — validation", () => {
  const validUUID = "d02bd878-9d4a-44b4-8ae9-e7687637ca1e";
  const meetingId = "7ae47043-5639-4f42-a2e2-6cd90664a982";

  beforeEach(() => {
    mockEq.mockReturnValue({ data: null, error: null });
    mockUpdate.mockReturnValue({ eq: () => ({ data: null, error: null }) });
  });

  it("returns 400 for a non-UUID project_id string", async () => {
    const { request, params } = patchJson(meetingId, { project_id: "not-a-uuid" });
    const res = await PATCH(request, { params });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/invalid project_id/i);
  });

  it("returns 400 for a numeric project_id", async () => {
    const { request, params } = patchJson(meetingId, { project_id: 12345 });
    const res = await PATCH(request, { params });
    expect(res.status).toBe(400);
  });

  it("accepts null project_id (unassign)", async () => {
    const { request, params } = patchJson(meetingId, { project_id: null });
    const res = await PATCH(request, { params });
    expect(res.status).toBe(200);
  });

  it("accepts undefined project_id (treated as null)", async () => {
    const { request, params } = patchJson(meetingId, {});
    const res = await PATCH(request, { params });
    expect(res.status).toBe(200);
  });

  it("accepts a valid UUID project_id", async () => {
    const { request, params } = patchJson(meetingId, { project_id: validUUID });
    const res = await PATCH(request, { params });
    expect(res.status).toBe(200);
  });
});

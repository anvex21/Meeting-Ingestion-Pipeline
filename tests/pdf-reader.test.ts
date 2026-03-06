import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { parseFilename, detectSource } from "../lib/pdf-reader";

// ─── parseFilename ────────────────────────────────────────────────────────────

describe("parseFilename", () => {
  describe("standard Fathom filename format", () => {
    it("extracts title and date correctly", () => {
      const result = parseFilename("Gatekeeper - November 26 (33 mins).pdf");
      expect(result.title).toBe("Gatekeeper");
      expect(result.meeting_date).toMatch(/^\d{4}-11-26$/);
    });

    it("handles multi-word title", () => {
      const result = parseFilename("AI TEAM MEETING - May 15 (58 mins).pdf");
      expect(result.title).toBe("AI TEAM MEETING");
      expect(result.meeting_date).toMatch(/^\d{4}-05-15$/);
    });

    it("handles unicode in title", () => {
      const result = parseFilename(
        "InSpace - проект за интериор - May 23 (54 mins).pdf"
      );
      expect(result.title).toBe("InSpace - проект за интериор");
      expect(result.meeting_date).toMatch(/^\d{4}-05-23$/);
    });

    it('handles singular "min"', () => {
      const result = parseFilename("Standup - March 6 (1 min).pdf");
      expect(result.title).toBe("Standup");
    });
  });

  describe("year inference", () => {
    beforeEach(() => {
      // Fix "now" to 2026-03-06
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-03-06T12:00:00Z"));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("assigns current year for a past month", () => {
      const { meeting_date } = parseFilename("Meeting - January 10 (30 mins).pdf");
      expect(meeting_date).toBe("2026-01-10");
    });

    it("assigns current year for the same month + past day", () => {
      const { meeting_date } = parseFilename("Meeting - March 1 (30 mins).pdf");
      expect(meeting_date).toBe("2026-03-01");
    });

    it("assigns last year for a future month", () => {
      const { meeting_date } = parseFilename("Meeting - December 15 (30 mins).pdf");
      expect(meeting_date).toBe("2025-12-15");
    });

    it("assigns last year for same month but future day (regression)", () => {
      // Today is March 6 — March 31 is in the future → last year
      const { meeting_date } = parseFilename("Meeting - March 31 (30 mins).pdf");
      expect(meeting_date).toBe("2025-03-31");
    });
  });

  describe("unrecognised filename format", () => {
    it("returns filename as title and today's date", () => {
      const result = parseFilename("random-file.pdf");
      expect(result.title).toBe("random-file");
      expect(result.meeting_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });
  });
});

// ─── detectSource ─────────────────────────────────────────────────────────────

describe("detectSource", () => {
  it("detects fathom", () => {
    expect(detectSource("Recorded via fathom.video")).toBe("fathom");
  });

  it("detects zoom", () => {
    expect(detectSource("Join at zoom.us/j/123")).toBe("zoom");
  });

  it("detects teams", () => {
    expect(detectSource("Open in Microsoft Teams")).toBe("teams");
  });

  it("detects google_meet", () => {
    expect(detectSource("Join meet.google.com/abc-def")).toBe("google_meet");
  });

  it("falls back to other", () => {
    expect(detectSource("No recognisable platform mentioned")).toBe("other");
  });

  it("is case-insensitive", () => {
    expect(detectSource("Recorded via FATHOM.VIDEO")).toBe("fathom");
  });
});

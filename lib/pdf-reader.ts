// reads PDFs from meeting-samples/ and parses out the meeting metadata from the filename
// fathom exports filenames like: "AI TEAM MEETING - May 22 (12 mins).pdf"

import fs from "fs";
import path from "path";
import * as pdfParseModule from "pdf-parse";
const { PDFParse } = pdfParseModule;
import type { InsertMeeting } from "@/types/database";

// Month name → 1-indexed month number
const MONTH_MAP: Record<string, number> = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};

export function detectSource(text: string): InsertMeeting["source"] {
  const lower = text.toLowerCase();
  if (lower.includes("fathom.video")) return "fathom";
  if (lower.includes("zoom.us")) return "zoom";
  if (lower.includes("teams.microsoft") || lower.includes("microsoft teams")) return "teams";
  if (lower.includes("meet.google")) return "google_meet";
  return "other";
}

export function parseFilename(filename: string): { title: string; meeting_date: string } {
  const base = filename.replace(/\.pdf$/i, "");

  const dateMatch = base.match(
    /^(.*?)\s*-\s*(\w+)\s+(\d{1,2})\s+\(\d+\s+mins?\)\s*$/i
  );

  if (!dateMatch) {
    return {
      title: base,
      meeting_date: new Date().toISOString().split("T")[0],
    };
  }

  const title = dateMatch[1].trim();
  const monthName = dateMatch[2].toLowerCase();
  const day = parseInt(dateMatch[3], 10);
  const monthNum = MONTH_MAP[monthName];

  if (!monthNum) {
    return { title, meeting_date: new Date().toISOString().split("T")[0] };
  }

  // Infer year: the meeting date is the most recent past occurrence of this month/day
  const now = new Date();
  const currentYear = now.getFullYear();
  // Candidate: same year
  const candidate = new Date(currentYear, monthNum - 1, day);
  // If the candidate is in the future, the meeting was last year
  const year = candidate > now ? currentYear - 1 : currentYear;

  const meeting_date = `${year}-${String(monthNum).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  return { title, meeting_date };
}

export interface ParsedMeeting {
  filename: string;
  meeting: InsertMeeting;
  charCount: number;
}

export async function readMeetingsFromFolder(
  folderPath: string
): Promise<ParsedMeeting[]> {
  const files = fs
    .readdirSync(folderPath)
    .filter((f) => f.toLowerCase().endsWith(".pdf"))
    .sort();

  const results: ParsedMeeting[] = [];

  for (const filename of files) {
    const filePath = path.join(folderPath, filename);

    let transcript: string;
    try {
      const buffer = fs.readFileSync(filePath);
      const parser = new PDFParse({ data: new Uint8Array(buffer) });
      const result = await parser.getText();
      transcript = result.text.trim();
    } catch (err) {
      console.warn(`Skipping ${filename}: ${err instanceof Error ? err.message : err}`);
      continue;
    }

    const meta = parseFilename(filename);

    results.push({
      filename,
      charCount: transcript.length,
      meeting: {
        title: meta.title,
        meeting_date: meta.meeting_date,
        source: detectSource(transcript),
        raw_transcript: transcript,
        project_id: null,
      },
    });
  }

  return results;
}

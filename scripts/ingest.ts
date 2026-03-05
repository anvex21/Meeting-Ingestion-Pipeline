import { config } from "dotenv";
import { resolve } from "path";

config({ path: resolve(process.cwd(), ".env.local") });

import { createClient } from "@supabase/supabase-js";
import type { Database } from "../types/database";
import { readMeetingsFromFolder } from "../lib/pdf-reader";
import { chunkTranscript } from "../lib/chunker";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error(
    "ERROR: Missing env vars. Create .env.local with NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY."
  );
  process.exit(1);
}

const supabase = createClient<Database>(supabaseUrl, supabaseKey);

const SAMPLES_FOLDER = resolve(process.cwd(), "meeting-samples");

async function ingestMeetings() {
  console.log(`\nReading PDFs from: ${SAMPLES_FOLDER}\n`);

  const parsedMeetings = await readMeetingsFromFolder(SAMPLES_FOLDER);

  if (parsedMeetings.length === 0) {
    console.log("WARNING: No PDF files found in meeting-samples/.");
    return;
  }

  console.log(`Ingesting ${parsedMeetings.length} meeting(s) into Supabase...\n`);

  for (const { filename, meeting, charCount } of parsedMeetings) {
    console.log(`[${filename}] (${charCount.toLocaleString()} chars)`);

    const { data, error } = await supabase
      .from("meetings")
      .insert(meeting)
      .select("id, title")
      .single();

    if (error) {
      console.error(`   ERROR: Failed to insert: ${error.message}`);
      continue;
    }

    console.log(`   Inserted: ${data.id} -- ${data.title}`);

    const chunks = chunkTranscript(meeting.raw_transcript);

    if (chunks.length > 1) {
      const chunkRows = chunks.map((c) => ({
        meeting_id: data.id,
        chunk_index: c.chunk_index,
        content: c.content,
      }));

      const { error: chunkError } = await supabase
        .from("transcript_chunks")
        .insert(chunkRows);

      if (chunkError) {
        console.warn(`   WARNING: Chunk insert failed: ${chunkError.message}`);
      } else {
        console.log(`   Stored ${chunks.length} transcript chunk(s)`);
      }
    }
  }

  console.log("\nDone. Fetching all meetings...\n");
  await listMeetings();
}

async function listMeetings() {
  const { data, error } = await supabase
    .from("meetings")
    .select("id, title, meeting_date")
    .order("meeting_date", { ascending: false });

  if (error) {
    console.error("ERROR: Failed to fetch meetings:", error.message);
    return;
  }

  console.log("Meetings in database:");
  console.log("─".repeat(90));
  console.log("ID".padEnd(38) + "Title".padEnd(45) + "Date");
  console.log("─".repeat(90));

  for (const m of data ?? []) {
    console.log(
      m.id.padEnd(38) +
        m.title.substring(0, 43).padEnd(45) +
        m.meeting_date.split("-").reverse().join(".")
    );
  }

  console.log("─".repeat(90));
  console.log(`Total: ${data.length} meeting(s)\n`);
}

ingestMeetings().catch((err) => {
  console.error("Unexpected error:", err);
  process.exit(1);
});

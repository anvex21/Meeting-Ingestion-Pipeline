import { config } from "dotenv";
import { resolve } from "path";

config({ path: resolve(process.cwd(), ".env.local") });

import { createSupabaseClient } from "../lib/supabase-factory";
import { generateNotes } from "../lib/notes-generator";

const supabase = createSupabaseClient();

// Parse --meeting-id flag
const meetingIdArg = (() => {
  const idx = process.argv.indexOf("--meeting-id");
  return idx !== -1 ? process.argv[idx + 1] : null;
})();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function processOne(meetingId: string): Promise<void> {
  // Load meeting
  const { data: meeting, error } = await supabase
    .from("meetings")
    .select("id, title, raw_transcript")
    .eq("id", meetingId)
    .single();

  if (error || !meeting) {
    console.error(`  ERROR: Meeting not found — ${error?.message ?? "unknown"}`);
    return;
  }

  // Check if notes already exist
  const { data: existing } = await supabase
    .from("notes")
    .select("id")
    .eq("meeting_id", meetingId)
    .limit(1);

  if (existing && existing.length > 0) {
    console.log(`  Skipped: notes already exist for "${meeting.title}"`);
    return;
  }

  console.log(`  Processing: ${meeting.title} (${meeting.id})`);

  const { notes, llm_raw, truncated } = await generateNotes(
    meeting.raw_transcript,
    meeting.title
  );

  if (truncated) console.warn("  WARNING: Transcript was truncated before processing.");

  const { error: insertError } = await supabase.from("notes").insert({
    meeting_id: meeting.id,
    summary: notes.summary,
    action_items: notes.action_items,
    decisions: notes.decisions,
    key_takeaways: notes.key_takeaways,
    topics: notes.topics,
    next_steps: notes.next_steps,
    llm_raw,
  });

  if (insertError) {
    console.error(`  ERROR: Failed to store notes — ${insertError.message}`);
    return;
  }

  console.log(`  ✓ Notes stored`);
  console.log(`    Topics:       ${notes.topics.join(", ") || "(none)"}`);
  console.log(`    Action items: ${notes.action_items.length}`);
  console.log(`    Decisions:    ${notes.decisions.length}`);
}

async function processAll(): Promise<void> {
  // Fetch meetings that have no notes yet
  const { data: meetings, error } = await supabase
    .from("meetings")
    .select("id, title")
    .order("meeting_date", { ascending: true });

  if (error || !meetings) {
    console.error(`ERROR: Could not fetch meetings — ${error?.message}`);
    return;
  }

  // Filter out meetings that already have notes
  const { data: existingNotes } = await supabase
    .from("notes")
    .select("meeting_id");

  const notedIds = new Set((existingNotes ?? []).map((n) => n.meeting_id));
  const pending = meetings.filter((m) => !notedIds.has(m.id));

  if (pending.length === 0) {
    console.log("All meetings already have notes.");
    return;
  }

  console.log(`\nProcessing ${pending.length} meeting(s) without notes...\n`);

  for (const meeting of pending) {
    await processOne(meeting.id);
  }
}

async function main() {
  if (meetingIdArg) {
    if (!UUID_RE.test(meetingIdArg)) {
      console.error(`ERROR: "${meetingIdArg}" is not a valid UUID.`);
      process.exit(1);
    }
    console.log(`\nGenerating notes for meeting: ${meetingIdArg}\n`);
    await processOne(meetingIdArg);
  } else {
    await processAll();
  }
  console.log("\nDone.\n");
}

main().catch((err) => {
  console.error("Unexpected error:", err);
  process.exit(1);
});

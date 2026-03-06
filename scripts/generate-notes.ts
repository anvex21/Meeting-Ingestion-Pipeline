import { config } from "dotenv";
import { resolve } from "path";

config({ path: resolve(process.cwd(), ".env.local") });

import { createSupabaseClient } from "../lib/supabase-factory";
import { generateNotes, LLMProvider } from "../lib/notes-generator";

const supabase = createSupabaseClient();

const PROVIDERS: LLMProvider[] = ["openai", "groq"];

// Groq free tier: 12,000 TPM. Each request uses ~10,000+ tokens, so we need
// at least 30 seconds between Groq calls to avoid the TPM rate limit.
const GROQ_INTER_REQUEST_DELAY_MS = 32_000;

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

  // Check which providers already have notes for this meeting
  const { data: existing } = await supabase
    .from("notes")
    .select("provider")
    .eq("meeting_id", meetingId);

  const existingProviders = new Set((existing ?? []).map((n) => n.provider));
  const pendingProviders = PROVIDERS.filter((p) => !existingProviders.has(p));

  if (pendingProviders.length === 0) {
    console.log(`  Skipped: notes already exist for "${meeting.title}" from all providers`);
    return;
  }

  console.log(`  Processing: ${meeting.title} (${meeting.id})`);

  for (const provider of pendingProviders) {
    console.log(`    Provider: ${provider}`);

    let notes, llm_raw, truncated;
    try {
      ({ notes, llm_raw, truncated } = await generateNotes(
        meeting.raw_transcript,
        meeting.title,
        provider
      ));
    } catch (err) {
      console.error(`    ERROR [${provider}]: ${err instanceof Error ? err.message : "Unknown error"}`);
      continue;
    }

    if (truncated) console.warn(`    WARNING [${provider}]: Transcript was truncated before processing.`);

    const { error: insertError } = await supabase.from("notes").insert({
      meeting_id: meeting.id,
      provider,
      summary: notes.summary,
      action_items: notes.action_items,
      decisions: notes.decisions,
      key_takeaways: notes.key_takeaways,
      topics: notes.topics,
      next_steps: notes.next_steps,
      llm_raw,
    });

    if (insertError) {
      console.error(`    ERROR [${provider}]: Failed to store notes — ${insertError.message}`);
      continue;
    }

    console.log(`    ✓ Notes stored [${provider}]`);
    console.log(`      Topics:       ${notes.topics.join(", ") || "(none)"}`);
    console.log(`      Action items: ${notes.action_items.length}`);
    console.log(`      Decisions:    ${notes.decisions.length}`);
  }
}

async function processAll(): Promise<void> {
  // Fetch all meetings
  const { data: meetings, error } = await supabase
    .from("meetings")
    .select("id, title")
    .order("meeting_date", { ascending: true });

  if (error || !meetings) {
    console.error(`ERROR: Could not fetch meetings — ${error?.message}`);
    return;
  }

  // Existing notes, keyed by meeting_id::provider
  const { data: existingNotes } = await supabase
    .from("notes")
    .select("meeting_id, provider");

  const notedKeys = new Set((existingNotes ?? []).map((n) => `${n.meeting_id}::${n.provider}`));

  const pending = meetings.filter((m) =>
    PROVIDERS.some((p) => !notedKeys.has(`${m.id}::${p}`))
  );

  if (pending.length === 0) {
    console.log("All meetings already have notes from all providers.");
    return;
  }

  console.log(`\nProcessing ${pending.length} meeting(s) with missing notes...\n`);

  for (let i = 0; i < pending.length; i++) {
    await processOne(pending[i].id);
    if (i < pending.length - 1) {
      console.log(`\n  Waiting ${GROQ_INTER_REQUEST_DELAY_MS / 1000}s before next meeting (Groq TPM limit)...\n`);
      await new Promise((r) => setTimeout(r, GROQ_INTER_REQUEST_DELAY_MS));
    }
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

import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { generateNotes, LLMProvider } from "@/lib/notes-generator";

const PROVIDERS: LLMProvider[] = ["openai", "groq"];

export async function POST() {
  // All meetings
  const { data: meetings, error: meetingsError } = await supabase
    .from("meetings")
    .select("id, title, raw_transcript")
    .order("meeting_date", { ascending: true });

  if (meetingsError) {
    return NextResponse.json({ error: meetingsError.message }, { status: 500 });
  }

  // Existing notes, grouped by meeting_id + provider
  const { data: existingNotes } = await supabase
    .from("notes")
    .select("meeting_id, provider");

  const notedKeys = new Set(
    (existingNotes ?? []).map((n) => `${n.meeting_id}::${n.provider}`)
  );

  const results: { meeting_id: string; title: string; provider: string; status: string; error?: string }[] = [];

  for (const meeting of meetings ?? []) {
    const pendingProviders = PROVIDERS.filter(
      (p) => !notedKeys.has(`${meeting.id}::${p}`)
    );

    if (pendingProviders.length === 0) continue;

    await Promise.allSettled(
      pendingProviders.map(async (provider) => {
        try {
          const { notes, llm_raw } = await generateNotes(
            meeting.raw_transcript,
            meeting.title,
            provider
          );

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

          results.push({
            meeting_id: meeting.id,
            title: meeting.title,
            provider,
            status: insertError ? "error" : "ok",
            ...(insertError && { error: insertError.message }),
          });
        } catch (err) {
          results.push({
            meeting_id: meeting.id,
            title: meeting.title,
            provider,
            status: "error",
            error: err instanceof Error ? err.message : "Unknown error",
          });
        }
      })
    );
  }

  if (results.length === 0) {
    return NextResponse.json({ message: "All meetings already have notes from all providers", processed: 0 });
  }

  const succeeded = results.filter((r) => r.status === "ok").length;
  const failed = results.filter((r) => r.status === "error").length;

  return NextResponse.json({ processed: succeeded, failed, results });
}

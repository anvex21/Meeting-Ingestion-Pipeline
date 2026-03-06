import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { generateNotes } from "@/lib/notes-generator";

export async function POST() {
  // All meetings
  const { data: meetings, error: meetingsError } = await supabase
    .from("meetings")
    .select("id, title, raw_transcript")
    .order("meeting_date", { ascending: true });

  if (meetingsError) {
    return NextResponse.json({ error: meetingsError.message }, { status: 500 });
  }

  // Meetings that already have notes
  const { data: existingNotes } = await supabase
    .from("notes")
    .select("meeting_id");

  const notedIds = new Set((existingNotes ?? []).map((n) => n.meeting_id));
  const pending = (meetings ?? []).filter((m) => !notedIds.has(m.id));

  if (pending.length === 0) {
    return NextResponse.json({ message: "All meetings already have notes", processed: 0 });
  }

  const results: { meeting_id: string; title: string; status: string; error?: string }[] = [];

  for (const meeting of pending) {
    try {
      const { notes, llm_raw } = await generateNotes(
        meeting.raw_transcript,
        meeting.title
      );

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

      results.push({
        meeting_id: meeting.id,
        title: meeting.title,
        status: insertError ? "error" : "ok",
        ...(insertError && { error: insertError.message }),
      });
    } catch (err) {
      results.push({
        meeting_id: meeting.id,
        title: meeting.title,
        status: "error",
        error: err instanceof Error ? err.message : "Unknown error",
      });
    }
  }

  const succeeded = results.filter((r) => r.status === "ok").length;
  const failed = results.filter((r) => r.status === "error").length;

  return NextResponse.json({ processed: succeeded, failed, results });
}

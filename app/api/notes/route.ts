import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { generateNotes } from "@/lib/notes-generator";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const { meeting_id } = body;

  if (!meeting_id || !UUID_RE.test(meeting_id)) {
    return NextResponse.json({ error: "Valid meeting_id is required" }, { status: 400 });
  }

  // Load meeting
  const { data: meeting, error: meetingError } = await supabase
    .from("meetings")
    .select("id, title, raw_transcript")
    .eq("id", meeting_id)
    .single();

  if (meetingError || !meeting) {
    return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
  }

  // Check for existing notes
  const { data: existing } = await supabase
    .from("notes")
    .select("id")
    .eq("meeting_id", meeting_id)
    .limit(1);

  if (existing && existing.length > 0) {
    return NextResponse.json(
      { error: "Notes already exist for this meeting", notes_id: existing[0].id },
      { status: 409 }
    );
  }

  let result;
  try {
    result = await generateNotes(meeting.raw_transcript, meeting.title);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate notes" },
      { status: 502 }
    );
  }

  const { notes, llm_raw } = result;

  const { data, error: insertError } = await supabase
    .from("notes")
    .insert({
      meeting_id,
      summary: notes.summary,
      action_items: notes.action_items,
      decisions: notes.decisions,
      key_takeaways: notes.key_takeaways,
      topics: notes.topics,
      next_steps: notes.next_steps,
      llm_raw,
    })
    .select("id")
    .single();

  if (insertError) {
    return NextResponse.json({ error: insertError.message }, { status: 500 });
  }

  return NextResponse.json({ notes_id: data.id, notes }, { status: 201 });
}

import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { generateNotes, LLMProvider } from "@/lib/notes-generator";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROVIDERS: LLMProvider[] = ["openai", "groq"];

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

  // Check which providers already have notes for this meeting
  const { data: existing } = await supabase
    .from("notes")
    .select("provider")
    .eq("meeting_id", meeting_id);

  const existingProviders = new Set((existing ?? []).map((n) => n.provider));
  const pendingProviders = PROVIDERS.filter((p) => !existingProviders.has(p));

  if (pendingProviders.length === 0) {
    return NextResponse.json(
      { error: "Notes already exist for this meeting from all providers" },
      { status: 409 }
    );
  }

  // Generate notes for all pending providers in parallel
  const generationResults = await Promise.allSettled(
    pendingProviders.map(async (provider) => {
      const result = await generateNotes(meeting.raw_transcript, meeting.title, provider);
      return { provider, ...result };
    })
  );

  // Check if all generations failed
  const allFailed = generationResults.every((r) => r.status === "rejected");
  if (allFailed) {
    const firstError = generationResults[0] as PromiseRejectedResult;
    return NextResponse.json(
      { error: firstError.reason instanceof Error ? firstError.reason.message : "Failed to generate notes" },
      { status: 502 }
    );
  }

  // Insert successfully generated notes
  const insertedIds: Record<string, string> = {};
  const errors: Record<string, string> = {};

  for (let i = 0; i < generationResults.length; i++) {
    const result = generationResults[i];
    const provider = pendingProviders[i];

    if (result.status === "rejected") {
      errors[provider] = result.reason instanceof Error ? result.reason.message : "Unknown error";
      continue;
    }

    const { notes, llm_raw } = result.value;

    const { data, error: insertError } = await supabase
      .from("notes")
      .insert({
        meeting_id,
        provider,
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
      errors[provider] = insertError.message;
    } else {
      insertedIds[provider] = data.id;
    }
  }

  if (Object.keys(insertedIds).length === 0) {
    return NextResponse.json({ error: "Failed to store notes", errors }, { status: 500 });
  }

  return NextResponse.json({ notes_ids: insertedIds, ...(Object.keys(errors).length > 0 && { errors }) }, { status: 201 });
}

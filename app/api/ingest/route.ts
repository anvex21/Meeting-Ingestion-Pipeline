import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { readMeetingsFromFolder } from "@/lib/pdf-reader";
import { chunkTranscript } from "@/lib/chunker";
import path from "path";

const SAMPLES_FOLDER = path.resolve(process.cwd(), "meeting-samples");

export async function POST() {
  let parsedMeetings;
  try {
    parsedMeetings = await readMeetingsFromFolder(SAMPLES_FOLDER);
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to read PDFs: ${err instanceof Error ? err.message : err}` },
      { status: 500 }
    );
  }

  if (parsedMeetings.length === 0) {
    return NextResponse.json({ message: "No PDF files found in meeting-samples/", results: [] });
  }

  const results: { title: string; id?: string; error?: string; chunks: number; charCount?: number }[] = [];

  for (const { meeting, charCount } of parsedMeetings) {
    const { data, error } = await supabase
      .from("meetings")
      .insert(meeting)
      .select("id, title")
      .single();

    if (error) {
      results.push({ title: meeting.title, error: error.message, chunks: 0 });
      continue;
    }

    const chunks = chunkTranscript(meeting.raw_transcript);
    let chunksStored = 0;

    if (chunks.length > 1) {
      const { error: chunkError } = await supabase
        .from("transcript_chunks")
        .insert(
          chunks.map((c) => ({
            meeting_id: data.id,
            chunk_index: c.chunk_index,
            content: c.content,
          }))
        );
      if (!chunkError) chunksStored = chunks.length;
    }

    results.push({ title: data.title, id: data.id, charCount, chunks: chunksStored });
  }

  const succeeded = results.filter((r) => !r.error).length;
  const failed = results.filter((r) => r.error).length;

  return NextResponse.json({
    message: `Ingested ${succeeded} meeting(s), ${failed} failed.`,
    results,
  });
}

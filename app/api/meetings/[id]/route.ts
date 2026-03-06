import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await request.json();

  // Only allow updating project_id for now
  const { project_id } = body;

  if (project_id !== null && project_id !== undefined && !UUID_RE.test(project_id)) {
    return NextResponse.json({ error: "Invalid project_id" }, { status: 400 });
  }

  const { error } = await supabase
    .from("meetings")
    .update({ project_id: project_id ?? null })
    .eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}

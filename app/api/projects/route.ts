import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";

export async function GET() {
  const { data, error } = await supabase
    .from("projects")
    .select("id, name, org_name, created_at")
    .order("name");

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ projects: data });
}

export async function POST(request: Request) {
  const body = await request.json();
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const org_name = typeof body.org_name === "string" ? body.org_name.trim() : "";

  if (!name || !org_name) {
    return NextResponse.json(
      { error: "name and org_name are required" },
      { status: 400 }
    );
  }

  if (name.length > 100 || org_name.length > 100) {
    return NextResponse.json(
      { error: "name and org_name must be 100 characters or fewer" },
      { status: 400 }
    );
  }

  const { data, error } = await supabase
    .from("projects")
    .insert({ name, org_name })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ project: data }, { status: 201 });
}

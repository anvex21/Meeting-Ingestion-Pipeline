import { config } from "dotenv";
import { resolve } from "path";

config({ path: resolve(process.cwd(), ".env.local") });

import { createClient } from "@supabase/supabase-js";
import type { Database } from "../types/database";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error("ERROR: Missing env vars.");
  process.exit(1);
}

const supabase = createClient<Database>(supabaseUrl, supabaseKey);

// Project definitions — each entry lists title keywords to match meetings against
const PROJECT_DEFINITIONS = [
  {
    name: "AI Development",
    org_name: "Internal",
    matchKeywords: ["AI TEAM"],
  },
  {
    name: "Client Projects",
    org_name: "External",
    matchKeywords: ["Gatekeeper", "InSpace"],
  },
];

async function seedProjects() {
  console.log("\nCreating projects...\n");

  for (const def of PROJECT_DEFINITIONS) {
    const { data: project, error: projectError } = await supabase
      .from("projects")
      .upsert({ name: def.name, org_name: def.org_name }, { onConflict: "name" })
      .select("id, name, org_name")
      .single();

    if (projectError) {
      console.error(`  ERROR creating "${def.name}": ${projectError.message}`);
      continue;
    }

    console.log(`  Project: ${project.name} (${project.org_name}) -- ${project.id}`);

    const { data: meetings, error: meetingsError } = await supabase
      .from("meetings")
      .select("id, title")
      .or(def.matchKeywords.map((k) => `title.ilike.%${k}%`).join(","));

    if (meetingsError) {
      console.error(`  ERROR fetching meetings: ${meetingsError.message}`);
      continue;
    }

    if (!meetings || meetings.length === 0) {
      console.log(`  No matching meetings found for keywords: ${def.matchKeywords.join(", ")}`);
      continue;
    }

    for (const meeting of meetings) {
      const { error: updateError } = await supabase
        .from("meetings")
        .update({ project_id: project.id })
        .eq("id", meeting.id);

      if (updateError) {
        console.error(`    ERROR assigning "${meeting.title}": ${updateError.message}`);
      } else {
        console.log(`    Assigned: ${meeting.title}`);
      }
    }
  }

  console.log("\nDone. Current project assignments:\n");
  await listAssignments();
}

async function listAssignments() {
  const { data, error } = await supabase
    .from("meetings")
    .select("title, meeting_date, project_id, projects(name, org_name)")
    .order("meeting_date", { ascending: false });

  if (error) {
    console.error("ERROR:", error.message);
    return;
  }

  console.log("Title".padEnd(40) + "Project".padEnd(25) + "Org");
  console.log("─".repeat(75));

  for (const m of data ?? []) {
    const proj = (m.projects as { name: string; org_name: string } | null);
    console.log(
      m.title.substring(0, 38).padEnd(40) +
        (proj?.name ?? "(none)").padEnd(25) +
        (proj?.org_name ?? "")
    );
  }

  console.log("─".repeat(75) + "\n");
}

seedProjects().catch((err) => {
  console.error("Unexpected error:", err);
  process.exit(1);
});

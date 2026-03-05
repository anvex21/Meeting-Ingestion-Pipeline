import { supabase } from "@/lib/supabase";
import MeetingList from "@/app/components/MeetingList";

interface Meeting {
  id: string;
  title: string;
  meeting_date: string;
  source: string;
  project_id: string | null;
}

interface Project {
  id: string;
  name: string;
  org_name: string;
}

async function getData() {
  const [meetingsRes, projectsRes] = await Promise.all([
    supabase
      .from("meetings")
      .select("id, title, meeting_date, source, project_id")
      .order("meeting_date", { ascending: false }),
    supabase
      .from("projects")
      .select("id, name, org_name")
      .order("name"),
  ]);

  return {
    meetings: (meetingsRes.data ?? []) as Meeting[],
    projects: (projectsRes.data ?? []) as Project[],
    error: meetingsRes.error?.message ?? projectsRes.error?.message ?? null,
  };
}

export default async function MeetingsPage() {
  const { meetings, projects, error } = await getData();

  return (
    <main className="min-h-screen bg-gray-50 px-4 py-10">
      <div className="max-w-3xl mx-auto">

        {/* Header */}
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold text-gray-800">Meeting Ingestion Pipeline</h1>
          <p className="mt-1 text-gray-500 text-sm">
            {meetings.length > 0
              ? `${meetings.length} meeting${meetings.length !== 1 ? "s" : ""} loaded from Supabase`
              : "No meetings yet"}
          </p>
        </div>

        {/* Error state */}
        {error && (
          <div className="rounded-2xl bg-red-50 border border-red-200 p-5 mb-6 text-sm text-red-700">
            <p className="font-semibold mb-1">Could not load meetings</p>
            <p>{error}</p>
            <p className="mt-2 text-red-500">
              Check that{" "}
              <code className="bg-red-100 px-1 rounded">.env.local</code> is set
              up and the Supabase schema has been applied.
            </p>
          </div>
        )}

        {!error && (
          <MeetingList
            initialMeetings={meetings}
            initialProjects={projects}
          />
        )}

        {/* Footer */}
        <div className="mt-8 text-center text-xs text-gray-300 flex justify-center gap-4">
          <a href="/api/meetings" target="_blank" className="hover:text-gray-500 underline underline-offset-2">
            GET /api/meetings
          </a>
          <span>·</span>
          <a href="/api/projects" target="_blank" className="hover:text-gray-500 underline underline-offset-2">
            GET /api/projects
          </a>
        </div>

      </div>
    </main>
  );
}

"use client";

import { useState } from "react";
import type { Meeting, Project } from "@/types/database";

const SOURCE_LABELS: Record<string, string> = {
  manual: "Manual",
  zoom: "Zoom",
  teams: "Teams",
  google_meet: "Google Meet",
  fathom: "Fathom",
  other: "Other",
};

const SOURCE_COLORS: Record<string, string> = {
  zoom: "bg-blue-100 text-blue-800",
  teams: "bg-purple-100 text-purple-800",
  google_meet: "bg-green-100 text-green-800",
  fathom: "bg-orange-100 text-orange-800",
  manual: "bg-gray-100 text-gray-700",
  other: "bg-yellow-100 text-yellow-800",
};

function NewProjectForm({ onCreated }: { onCreated: (p: Project) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [orgName, setOrgName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !orgName.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), org_name: orgName.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to create project");
      onCreated(json.project);
      setName("");
      setOrgName("");
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="text-sm text-gray-400 hover:text-gray-600 underline underline-offset-2"
      >
        + New project
      </button>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
      <div className="flex flex-col gap-1">
        <label className="text-xs text-gray-500">Project name</label>
        <input
          className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-300"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Project X"
          required
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-xs text-gray-500">Organisation</label>
        <input
          className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-300"
          value={orgName}
          onChange={(e) => setOrgName(e.target.value)}
          placeholder="e.g. Ludogorie Soft"
          required
        />
      </div>
      <button
        type="submit"
        disabled={saving}
        className="px-3 py-1.5 rounded-lg bg-gray-800 text-white text-sm hover:bg-gray-700 disabled:opacity-50"
      >
        {saving ? "Saving..." : "Create"}
      </button>
      <button
        type="button"
        onClick={() => setOpen(false)}
        className="px-3 py-1.5 rounded-lg border border-gray-200 text-sm text-gray-500 hover:bg-gray-50"
      >
        Cancel
      </button>
      {error && <p className="w-full text-xs text-red-500">{error}</p>}
    </form>
  );
}

function ProjectSelector({
  meetingId,
  value,
  onChange,
  projects,
}: {
  meetingId: string;
  value: string;
  onChange: (meetingId: string, projectId: string) => void;
  projects: Project[];
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const next = e.target.value;
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/meetings/${meetingId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project_id: next || null }),
    });
    if (res.ok) {
      onChange(meetingId, next);
    } else {
      const json = await res.json().catch(() => ({}));
      setError(json.error ?? "Failed to save");
    }
    setSaving(false);
  }

  return (
    <div className="mt-2">
      <div className="flex items-center gap-1.5">
        <select
          value={value}
          onChange={handleChange}
          disabled={saving}
          className="text-xs border border-gray-200 rounded-lg px-2 py-1 bg-white text-gray-600 focus:outline-none focus:ring-2 focus:ring-gray-300 disabled:opacity-50 cursor-pointer"
        >
          <option value="">No project</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} — {p.org_name}
            </option>
          ))}
        </select>
        {saving && <span className="text-xs text-gray-400">Saving...</span>}
      </div>
      {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
    </div>
  );
}

export default function MeetingList({
  initialMeetings,
  initialProjects,
}: {
  initialMeetings: Meeting[];
  initialProjects: Project[];
}) {
  const [projects, setProjects] = useState<Project[]>(initialProjects);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);

  // Track each meeting's selected project_id locally
  const [assignments, setAssignments] = useState<Record<string, string>>(() =>
    Object.fromEntries(initialMeetings.map((m) => [m.id, m.project_id ?? ""])),
  );

  const visibleMeetings = selectedProjectId
    ? initialMeetings.filter((m) => assignments[m.id] === selectedProjectId)
    : initialMeetings;

  function handleProjectCreated(p: Project) {
    setProjects((prev) =>
      [...prev, p].sort((a, b) => a.name.localeCompare(b.name)),
    );
  }

  async function handleDeleteProject(projectId: string) {
    setDeletingId(projectId);
    setDeleteError(null);
    const res = await fetch(`/api/projects/${projectId}`, { method: "DELETE" });
    if (res.ok) {
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
      if (selectedProjectId === projectId) setSelectedProjectId(null);
      setAssignments((prev) => {
        const next = { ...prev };
        for (const mid in next) {
          if (next[mid] === projectId) next[mid] = "";
        }
        return next;
      });
    } else {
      const json = await res.json().catch(() => ({}));
      setDeleteError(json.error ?? "Failed to delete project");
    }
    setDeletingId(null);
  }

  function handleAssignmentChange(meetingId: string, projectId: string) {
    setAssignments((prev) => ({ ...prev, [meetingId]: projectId }));
  }

  function toggleProjectFilter(projectId: string) {
    setSelectedProjectId((prev) => (prev === projectId ? null : projectId));
  }

  return (
    <div>
      {/* Projects toolbar */}
      <div className="mb-5 space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-xs text-gray-400">
            {projects.length === 0
              ? "No projects yet — create one to start assigning meetings"
              : `${projects.length} project${projects.length !== 1 ? "s" : ""}${selectedProjectId ? " · click to clear filter" : " · click to filter"}`}
          </p>
          <NewProjectForm onCreated={handleProjectCreated} />
        </div>

        {deleteError && (
          <p className="text-xs text-red-500">{deleteError}</p>
        )}

        {/* Project chips — clickable for filtering */}
        {projects.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {projects.map((p) => {
              const isActive = selectedProjectId === p.id;
              return (
                <div
                  key={p.id}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs cursor-pointer transition-colors select-none ${
                    isActive
                      ? "border-gray-800 bg-gray-800 text-white"
                      : "border-gray-200 bg-white text-gray-600 hover:border-gray-400"
                  }`}
                  onClick={() => toggleProjectFilter(p.id)}
                >
                  <span className="font-medium">{p.name}</span>
                  <span
                    className={isActive ? "text-gray-400" : "text-gray-300"}
                  >
                    /
                  </span>
                  <span
                    className={isActive ? "text-gray-300" : "text-gray-400"}
                  >
                    {p.org_name}
                  </span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteProject(p.id);
                    }}
                    disabled={deletingId === p.id}
                    title={`Delete ${p.name}`}
                    className={`ml-1 disabled:opacity-40 transition-colors leading-none ${
                      isActive
                        ? "text-gray-400 hover:text-red-300"
                        : "text-gray-300 hover:text-red-400"
                    }`}
                  >
                    {deletingId === p.id ? "..." : "×"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Meeting cards */}
      {initialMeetings.length === 0 ? (
        <div className="rounded-2xl bg-white border-2 border-dashed border-gray-200 p-12 text-center">
          <p className="text-gray-600 font-medium">No meetings found</p>
          <p className="mt-1 text-gray-400 text-sm">
            Run{" "}
            <code className="bg-gray-100 px-1.5 py-0.5 rounded font-mono">
              npm run ingest
            </code>{" "}
            to load PDFs from{" "}
            <code className="bg-gray-100 px-1.5 py-0.5 rounded font-mono">
              meeting-samples/
            </code>
          </p>
        </div>
      ) : (
        <>
          {selectedProjectId && visibleMeetings.length === 0 && (
            <p className="text-sm text-gray-400 text-center py-8">
              No meetings assigned to this project yet.
            </p>
          )}
          <div className="flex flex-col gap-3">
            {visibleMeetings.map((meeting) => (
              <div
                key={meeting.id}
                className="bg-white rounded-2xl border border-gray-200 p-5 hover:shadow-md transition-shadow"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-gray-800 truncate">
                      {meeting.title}
                    </p>
                    <p className="text-sm text-gray-400 mt-0.5">
                      {new Date(
                        meeting.meeting_date + "T00:00:00",
                      ).toLocaleDateString("en-GB", {
                        year: "numeric",
                        month: "long",
                        day: "numeric",
                      })}
                    </p>

                    <ProjectSelector
                      meetingId={meeting.id}
                      value={assignments[meeting.id] ?? ""}
                      onChange={handleAssignmentChange}
                      projects={projects}
                    />
                  </div>
                  <span
                    className={`shrink-0 inline-flex items-center rounded-full px-3 py-1 text-xs font-medium ${
                      SOURCE_COLORS[meeting.source] ??
                      "bg-gray-100 text-gray-700"
                    }`}
                  >
                    {SOURCE_LABELS[meeting.source] ?? meeting.source}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

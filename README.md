# Meeting Ingestion Pipeline

A Next.js + Supabase application that ingests meeting notes into a structured database, stores transcripts with chunking support, and exposes an API and UI for querying meetings.

---

## Tech Stack

- **Next.js 15** (App Router, TypeScript)
- **Supabase** (PostgreSQL)
- **Tailwind CSS**
- **tsx** (for running ingestion scripts)
- **Vitest** (unit + API route tests)

---

## Tests

```bash
npm test                # run all tests once
npm run test:watch      # watch mode (re-runs on save)
npm run test:coverage   # with coverage report
```

| Suite | File | What it covers |
|---|---|---|
| Chunker | `tests/chunker.test.ts` | Single/multi chunk, paragraph/sentence/word boundaries, no infinite loop, sequential indices |
| PDF reader | `tests/pdf-reader.test.ts` | `parseFilename` (standard format, unicode, year inference), `detectSource` (all sources) |
| `POST /api/projects` | `tests/api/projects.test.ts` | Missing fields, empty strings, 100-char limit, non-string input, whitespace trim |
| `PATCH /api/meetings/[id]` | `tests/api/meetings.test.ts` | Invalid UUID, numeric, `null`, `undefined`, valid UUID |
| Notes generator | `tests/notes-generator.test.ts` | `repairAndParse`, `extractJsonFromText`, `deduplicateActionItems`, `buildPrompt`, `withRetry`, `generateNotes` (short transcript, truncation, dedup, fallback path, missing API key) |
| `POST /api/notes` | `tests/api/notes.test.ts` | Missing/invalid UUID, 404 meeting not found, 409 conflict, 502 LLM failure, 201 success |
| `POST /api/notes/generate-all` | `tests/api/notes.test.ts` | All meetings already noted, DB error, per-meeting error recorded without stopping batch |

## Table Schema

### `projects`
| Column | Type | Notes |
|---|---|---|
| `id` | uuid | Primary key, auto-generated |
| `name` | text | Required |
| `org_name` | text | Required |
| `created_at` | timestamptz | Default `now()` |

### `meetings`
| Column | Type | Notes |
|---|---|---|
| `id` | uuid | Primary key, auto-generated |
| `project_id` | uuid | FK → `projects.id`, nullable |
| `title` | text | Required |
| `meeting_date` | date | Required |
| `source` | text | `manual`, `zoom`, `teams`, `google_meet`, `fathom`, `other` |
| `raw_transcript` | text | Required |
| `created_at` | timestamptz | Default `now()` |

### `notes`
| Column | Type | Notes |
|---|---|---|
| `id` | uuid | Primary key |
| `meeting_id` | uuid | FK → `meetings.id` |
| `summary` | text | |
| `action_items` | jsonb | `[{ text, owner, due_date }]` |
| `decisions` | jsonb | Array of strings |
| `key_takeaways` | jsonb | Array of strings |
| `topics` | jsonb | Array of strings |
| `next_steps` | jsonb | `[{ text, owner }]` |
| `llm_raw` | text | Raw LLM response (JSON string) |
| `created_at` | timestamptz | Default `now()` |

### `transcript_chunks`
| Column | Type | Notes |
|---|---|---|
| `id` | uuid | Primary key |
| `meeting_id` | uuid | FK → `meetings.id` |
| `chunk_index` | integer | Order of chunk (0-based) |
| `content` | text | Chunk text |
| `created_at` | timestamptz | Default `now()` |

---

## Setup

### 1. Supabase — Create Project & Apply Schema

1. Go to [https://supabase.com](https://supabase.com), sign in and create a new project
2. Open the **SQL Editor** (left sidebar)
3. Click **New Query**, paste the full contents of [`supabase/schema.sql`](./supabase/schema.sql), and click **Run**
4. All four tables (`projects`, `meetings`, `notes`, `transcript_chunks`) will be created

### 2. Get API Credentials

1. Get the **Project URL** from the **Project Overview** page 
2. In your Supabase project, go to **Project Settings → API Keys -> Legacy anon, service_role API keys** and get the **anon public** key
3. Copy the **Project URL** and **anon public** key

### 3. Configure Environment Variables

```bash
cp .env.example .env.local
```

Edit `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-public-key-here
OPENAI_API_KEY=your-openai-api-key-here   # required for notes generation
```

### 4. Install Dependencies

```bash
npm install
```

### 5. Ingest Meetings from PDFs

Place your PDF transcripts in `meeting-samples/`. Any PDFs added there will be automatically picked up.

Then run the ingestion script:

```bash
npm run ingest
```

Expected output:

```
Reading PDFs from: .../meeting-samples

Ingesting 3 meeting(s) into Supabase...

[AI TEAM MEETING - May 22 (12 mins).pdf] (9,368 chars)
   Inserted: <uuid> -- AI TEAM MEETING
   Stored 11 transcript chunk(s)
[Gatekeeper - November 26 (33 mins).pdf] (25,484 chars)
   Inserted: <uuid> -- Gatekeeper
   Stored 29 transcript chunk(s)
[InSpace - проект за интериор - May 23 (54 mins).pdf] (38,883 chars)
   Inserted: <uuid> -- InSpace - проект за интериор
   Stored 44 transcript chunk(s)
```

### 6. (Optional) Seed Projects

To assign meetings to projects, run:

```bash
npm run seed-projects
```

This creates three projects (`edamame`, `gatekeeper`, `inspace`) and assigns each meeting based on title keywords. Safe to re-run — existing meetings are skipped. Expected output:

```
Creating projects...

  Project: edamame (Internal) -- <uuid>
    Assigned: AI TEAM MEETING
    Assigned: AI TEAM MEETING
  Project: gatekeeper (External) -- <uuid>
    Assigned: Gatekeeper
  Project: inspace (External) -- <uuid>
    Assigned: InSpace - проект за интериор

Done. Current project assignments:

Title                                   Project                  Org
───────────────────────────────────────────────────────────────────────────
Gatekeeper                              gatekeeper               External
InSpace - проект за интериор            inspace                  External
AI TEAM MEETING                         edamame                  Internal
AI TEAM MEETING                         edamame                  Internal
───────────────────────────────────────────────────────────────────────────
```

### 7. Generate Meeting Notes (AI)

Generate structured notes for a single meeting:

```bash
npm run generate-notes -- --meeting-id <uuid>
```

Generate notes for **all meetings that don't have notes yet**:

```bash
npm run generate-notes
```

> Requires `OPENAI_API_KEY` in `.env.local`. Get a key at [platform.openai.com](https://platform.openai.com/api-keys).

### 8. Run the App

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to see the meetings list.

---

## API

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/meetings` | Returns all meetings (id, title, date, source, project_id) |
| `GET` | `/api/projects` | Returns all projects |
| `POST` | `/api/projects` | Creates a new project (`{ name, org_name }`) |
| `POST` | `/api/ingest` | Triggers ingestion of PDFs from `meeting-samples/` via HTTP |
| `POST` | `/api/notes` | Generates notes for a single meeting (`{ meeting_id }`) |
| `POST` | `/api/notes/generate-all` | Generates notes for all meetings that don't have notes yet |

### Example: `GET /api/meetings`

```json
{
  "meetings": [
    {
      "id": "abc123...",
      "title": "Q1 Product Roadmap Planning",
      "meeting_date": "2026-01-15",
      "source": "fathom",
      "project_id": "def456...",
      "created_at": "2026-03-05T..."
    }
  ]
}
```

### Example: `GET /api/projects`

```json
{
  "projects": [
    {
      "id": "def456...",
      "name": "edamame",
      "org_name": "Internal",
      "created_at": "2026-03-05T..."
    }
  ]
}
```

---

## Project Structure

```
app/
  page.tsx                    ← Meetings list UI (server component, shows project name)
  layout.tsx
  globals.css
  api/
    meetings/route.ts         ← GET /api/meetings
    projects/route.ts         ← GET + POST /api/projects
    ingest/route.ts           ← POST /api/ingest
lib/
  supabase.ts                 ← Supabase client
  pdf-reader.ts               ← Reads PDFs from meeting-samples/, parses metadata
  chunker.ts                  ← Transcript chunking utility
types/
  database.ts                 ← TypeScript interfaces for DB schema
meeting-samples/              ← Drop Fathom PDF exports here
scripts/
  ingest.ts                   ← CLI ingestion script
  seed-projects.ts            ← CLI script to create projects and assign meetings
supabase/
  schema.sql                  ← Full SQL schema (apply in Supabase SQL Editor)
```

---

## Transcript Chunking

Long transcripts are automatically split into overlapping chunks using `lib/chunker.ts`:

- **Default chunk size:** 1000 characters
- **Overlap:** 100 characters (preserves context across chunk boundaries)
- **Smart boundaries:** chunks break at paragraph (`\n\n`), then sentence (`. ? !`), then word — never mid-word or mid-sentence
- Chunks are stored in the `transcript_chunks` table with a `chunk_index` for ordering

---

## Projects (Multi-project Support)

The `projects` table allows meetings to be organized by project. Each project has a `name` and an `org_name` (the organization it belongs to). Multiple projects can exist within the same organization.

Meetings have a nullable `project_id` FK — meetings without a project have `project_id = null`.

**To seed sample projects and assignments:**
```bash
npm run seed-projects
```

**To create a project via API:**
```bash
curl -X POST http://localhost:3000/api/projects \
  -H "Content-Type: application/json" \
  -d '{"name": "My Project", "org_name": "Acme Corp"}'
```

The UI shows each meeting's project name and org directly on the card.

---

## Migrations

If you already have the tables created and need to apply schema changes, run only the relevant migration from the **Migrations** section at the bottom of [`supabase/schema.sql`](./supabase/schema.sql) in **Supabase Dashboard → SQL Editor**.

### v2 — Add `fathom` source

Run this if you created the table before Fathom support was added:

```sql
alter table meetings drop constraint if exists meetings_source_check;
alter table meetings add constraint meetings_source_check
  check (source in ('manual', 'zoom', 'teams', 'google_meet', 'fathom', 'other'));
```

### v3 — Add unique constraint on `projects.name`

Required for `npm run seed-projects` upsert to work correctly:

```sql
alter table projects add constraint projects_name_unique unique (name);
```

### v4 — Add `decisions` and `llm_raw` to `notes`

Required for AI-generated meeting notes:

```sql
alter table notes add column if not exists decisions jsonb not null default '[]'::jsonb;
alter table notes add column if not exists llm_raw text;
alter table notes add constraint notes_meeting_id_unique unique (meeting_id);
```

---

## Notes Generation

Meeting notes are generated by `lib/notes-generator.ts` using **GPT-4o** via **LangChain** (`@langchain/openai`).

### Output schema

| Field | Type | Description |
|---|---|---|
| `summary` | string | 2–4 sentence overview of the meeting |
| `action_items` | `{ text, owner\|null, due_date\|null }[]` | Concrete tasks; owner/date only if mentioned |
| `decisions` | string[] | Clear decisions made during the meeting |
| `key_takeaways` | string[] | Most important insights or conclusions |
| `topics` | string[] | High-level subjects discussed |
| `next_steps` | `{ text, owner\|null }[]` | Broader follow-ups |
| `llm_raw` | string | Serialised LLM response (stored for debugging/auditing) |

### Prompt strategy

The prompt instructs the model to extract the six fields above from the raw transcript. It explicitly asks the model to:
- Use `null` for owner/due_date when not mentioned (no hallucination)
- Return an empty array when no data exists for a field
- Deduplicate action items

`temperature: 0` is used to maximise determinism and reduce hallucinations.

### Output validation & repair

1. **Plain invoke + JSON repair** — `model.invoke(prompt)` returns text; the response is repaired via a 3-stage process: direct `JSON.parse` → extract from markdown code fences → fix trailing commas and single quotes. The repaired JSON is validated with the Zod schema; missing nullable fields default to `null`/`[]`.
3. **Post-processing** — duplicate action items (same text, case-insensitive) are removed after parsing regardless of which path succeeded.

### Edge cases

| Scenario | Behaviour |
|---|---|
| Transcript < 50 chars | Returns canned minimal notes; no LLM call |
| Transcript > 50,000 chars | Truncated to 50,000 chars; truncation note added to prompt |
| LLM returns invalid JSON | 3-stage repair → Zod parse → error if unrecoverable |
| Missing owner / due date | Zod `.nullable().default(null)` — silently defaulted |
| Duplicate action items | Deduplication by normalised lowercase text |
| Transient API failures | Exponential backoff: 1 s, 2 s, 4 s (+≤500 ms jitter), max 15 s, 3 attempts |

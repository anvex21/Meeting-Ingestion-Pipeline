-- ============================================================
-- Meeting Ingestion Pipeline — Supabase Schema
-- Run this in: Supabase Dashboard → SQL Editor → New Query
-- ============================================================

-- Enable UUID generation
create extension if not exists "pgcrypto";

-- ------------------------------------------------------------
-- PROJECTS (stretch goal: org-level grouping of meetings)
-- ------------------------------------------------------------
create table if not exists projects (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  org_name    text not null,
  created_at  timestamptz not null default now()
);

-- ------------------------------------------------------------
-- MEETINGS
-- ------------------------------------------------------------
create table if not exists meetings (
  id              uuid primary key default gen_random_uuid(),
  project_id      uuid references projects(id) on delete set null,
  title           text not null,
  meeting_date    date not null,
  source          text not null check (source in ('manual', 'zoom', 'teams', 'google_meet', 'fathom', 'other')),
  raw_transcript  text not null,
  created_at      timestamptz not null default now()
);

create index if not exists meetings_project_id_idx on meetings(project_id);
create index if not exists meetings_meeting_date_idx on meetings(meeting_date desc);

-- ------------------------------------------------------------
-- NOTES
-- ------------------------------------------------------------
create table if not exists notes (
  id              uuid primary key default gen_random_uuid(),
  meeting_id      uuid not null references meetings(id) on delete cascade,
  provider        text not null default 'openai',
  summary         text,
  action_items    jsonb default '[]'::jsonb,
  decisions       jsonb default '[]'::jsonb,
  key_takeaways   jsonb default '[]'::jsonb,
  topics          jsonb default '[]'::jsonb,
  next_steps      jsonb default '[]'::jsonb,
  llm_raw         text,
  created_at      timestamptz not null default now()
);

create index if not exists notes_meeting_id_idx on notes(meeting_id);

-- ------------------------------------------------------------
-- TRANSCRIPT CHUNKS (stretch goal: for long transcripts)
-- ------------------------------------------------------------
create table if not exists transcript_chunks (
  id           uuid primary key default gen_random_uuid(),
  meeting_id   uuid not null references meetings(id) on delete cascade,
  chunk_index  integer not null,
  content      text not null,
  created_at   timestamptz not null default now(),
  unique (meeting_id, chunk_index)
);

create index if not exists transcript_chunks_meeting_id_idx on transcript_chunks(meeting_id);

-- ============================================================
-- MIGRATIONS
-- Run these if you already have the tables created and need
-- to apply schema changes without re-creating everything.
-- ============================================================

-- v2: Add 'fathom' to the source CHECK constraint
alter table meetings drop constraint if exists meetings_source_check;
alter table meetings add constraint meetings_source_check
  check (source in ('manual', 'zoom', 'teams', 'google_meet', 'fathom', 'other'));

-- v3 — Add unique constraint on projects.name
-- Required for seed-projects upsert to work correctly
alter table projects add constraint if not exists projects_name_unique unique (name);

-- v5 — Add provider column to notes (tracks which LLM generated the row)
alter table notes add column if not exists provider text not null default 'openai';
create unique index if not exists notes_meeting_provider_idx on notes(meeting_id, provider);

-- v6 — Drop old single-meeting unique constraint that blocks multiple providers per meeting
alter table notes drop constraint if exists notes_meeting_id_unique;

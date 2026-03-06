export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      projects: {
        Row: {
          id: string;
          name: string;
          org_name: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          org_name: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          org_name?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      meetings: {
        Row: {
          id: string;
          project_id: string | null;
          title: string;
          meeting_date: string;
          source: string;
          raw_transcript: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          project_id?: string | null;
          title: string;
          meeting_date: string;
          source: string;
          raw_transcript: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string | null;
          title?: string;
          meeting_date?: string;
          source?: string;
          raw_transcript?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "meetings_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          }
        ];
      };
      notes: {
        Row: {
          id: string;
          meeting_id: string;
          provider: string;
          summary: string | null;
          action_items: Json;
          decisions: Json;
          key_takeaways: Json;
          topics: Json;
          next_steps: Json;
          llm_raw: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          meeting_id: string;
          provider?: string;
          summary?: string | null;
          action_items?: Json;
          decisions?: Json;
          key_takeaways?: Json;
          topics?: Json;
          next_steps?: Json;
          llm_raw?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          meeting_id?: string;
          provider?: string;
          summary?: string | null;
          action_items?: Json;
          decisions?: Json;
          key_takeaways?: Json;
          topics?: Json;
          next_steps?: Json;
          llm_raw?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      transcript_chunks: {
        Row: {
          id: string;
          meeting_id: string;
          chunk_index: number;
          content: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          meeting_id: string;
          chunk_index: number;
          content: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          meeting_id?: string;
          chunk_index?: number;
          content?: string;
          created_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type Tables = Database["public"]["Tables"];

export type Project = Tables["projects"]["Row"];
export type Meeting = Tables["meetings"]["Row"] & {
  source: "manual" | "zoom" | "teams" | "google_meet" | "fathom" | "other";
};
export type Note = Tables["notes"]["Row"];
export type TranscriptChunk = Tables["transcript_chunks"]["Row"];

export type InsertMeeting = Tables["meetings"]["Insert"] & {
  source: "manual" | "zoom" | "teams" | "google_meet" | "fathom" | "other";
};
export type InsertNote = Tables["notes"]["Insert"];
export type InsertProject = Tables["projects"]["Insert"];
export type InsertTranscriptChunk = Tables["transcript_chunks"]["Insert"];

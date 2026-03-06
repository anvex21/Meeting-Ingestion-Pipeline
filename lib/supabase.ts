import { createSupabaseClient } from "./supabase-factory";

export { createSupabaseClient };

// Singleton for server components and API routes (env vars available at import time in Next.js)
export const supabase = createSupabaseClient();

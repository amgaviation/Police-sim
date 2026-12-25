import type { Database } from '@illdoit/shared';
import { createClient } from '@supabase/supabase-js';

export interface Place {
  url: string;
  /** The publishable key. Every visitor may see it. */
  key: string;
}
/**
 * For asking from the visitor's own browser. Auth counts tries by internet address, so if our server asked for everyone,
 * one person's wrong codes would use up everyone's. Nothing is kept.
 */
export const visitor = ({ url, key }: Place) =>
  createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

"use client";

import { supabase } from "@/lib/supabase";

export function supabaseReady(): boolean {
  return supabase() !== null;
}

export async function enterWithEmail(email: string, password: string): Promise<string | null> {
  const db = supabase();
  if (!db) return "Supabase no está configurado en este deploy.";
  const signIn = await db.auth.signInWithPassword({ email, password });
  if (!signIn.error) return null;
  const signUp = await db.auth.signUp({ email, password });
  if (signUp.error) return signUp.error.message;
  return null;
}

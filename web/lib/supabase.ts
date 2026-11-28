import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type MarketMeta = {
  market: string;
  question: string;
  description: string;
  category: string;
  creator: string;
  close_unix: number;
};

export type ActivityRow = {
  id: number;
  market: string;
  wallet: string;
  kind: string;
  amount: number | null;
  side: number | null;
  signature: string | null;
  created_at: string;
};

let client: SupabaseClient | null | undefined;

export function supabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  client = url && key ? createClient(url, key) : null;
  return client;
}

export async function saveMarket(meta: MarketMeta): Promise<void> {
  const db = supabase();
  if (!db) return;
  const { error } = await db.from("markets").upsert(meta);
  if (error) throw new Error(error.message);
}

export async function loadMarketMeta(
  addresses: string[],
): Promise<Map<string, MarketMeta>> {
  const map = new Map<string, MarketMeta>();
  const db = supabase();
  if (!db || addresses.length === 0) return map;
  const { data, error } = await db
    .from("markets")
    .select("market, question, description, category, creator, close_unix")
    .in("market", addresses);
  if (error) throw new Error(error.message);
  for (const row of data ?? []) map.set(row.market, row as MarketMeta);
  return map;
}

export async function logActivity(row: Omit<ActivityRow, "id" | "created_at">): Promise<void> {
  const db = supabase();
  if (!db) return;
  const { error } = await db.from("activity").insert(row);
  if (error) throw new Error(error.message);
}

export async function loadActivity(market: string): Promise<ActivityRow[]> {
  const db = supabase();
  if (!db) return [];
  const { data, error } = await db
    .from("activity")
    .select("id, market, wallet, kind, amount, side, signature, created_at")
    .eq("market", market)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new Error(error.message);
  return (data ?? []) as ActivityRow[];
}

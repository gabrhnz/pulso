import type { OrderAccount } from "@/lib/pulso";

const KEY = "pulso.tape.v1";

export function bookMid(orders: OrderAccount[], side = 1): number | null {
  const live = orders.filter((order) => order.side === side && order.sharesRemaining > 0n);
  const bids = live.filter((order) => order.isBid).map((order) => order.priceCents);
  const asks = live.filter((order) => !order.isBid).map((order) => order.priceCents);
  const bid = bids.length ? Math.max(...bids) : 0;
  const ask = asks.length ? Math.min(...asks) : 0;
  if (bid && ask) return Math.round((bid + ask) / 2);
  if (bid) return bid;
  if (ask) return ask;
  return null;
}

export function readTape(address: string): number[] {
  if (typeof window === "undefined") return [];
  try {
    const all = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Record<string, number[]>;
    return Array.isArray(all[address]) ? all[address].slice(-48) : [];
  } catch {
    return [];
  }
}

export function pushTape(address: string, price: number): number[] {
  if (typeof window === "undefined") return [price];
  const all = readAll();
  const prev = all[address] ?? [];
  const next = prev[prev.length - 1] === price ? prev : [...prev, price].slice(-48);
  all[address] = next.length > 0 ? next : [price];
  window.localStorage.setItem(KEY, JSON.stringify(all));
  return all[address];
}

function readAll(): Record<string, number[]> {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Record<string, number[]>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

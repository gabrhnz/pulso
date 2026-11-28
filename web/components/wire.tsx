"use client";

import { useEffect, useState } from "react";
import { fetchMarkets, fetchOrders, type OrderAccount } from "@/lib/pulso";

export type WireItem = { id: string; at: number; text: string };

function quote(orders: OrderAccount[]) {
  const yes = orders.filter((order) => order.side === 1);
  const bids = yes.filter((order) => order.isBid).map((order) => order.priceCents);
  const asks = yes.filter((order) => !order.isBid).map((order) => order.priceCents);
  return {
    bid: bids.length ? Math.max(...bids) : 0,
    ask: asks.length ? Math.min(...asks) : 0,
  };
}

function clip(question: string): string {
  const clean = question.replace(/\s+/g, " ").trim().replace(/\?$/, "");
  return clean.length > 72 ? `${clean.slice(0, 70)}…` : clean;
}

export function useWire(): WireItem[] {
  const [items, setItems] = useState<WireItem[]>([]);

  useEffect(() => {
    const seen = new Map<string, string>();
    let seeded = false;
    let busy = false;
    let timer = 0;

    async function tick() {
      if (busy) return;
      busy = true;
      try {
        const markets = (await fetchMarkets()).filter((market) => market.outcome === 0);
        const books = await Promise.all(markets.map((market) => fetchOrders(market.address)));
        const fresh: WireItem[] = [];
        if (markets.length === 0 && !seeded) {
          fresh.push({ id: "none", at: Date.now(), text: "No hay mercados abiertos en devnet." });
        }
        markets.forEach((market, index) => {
          const { bid, ask } = quote(books[index] ?? []);
          const signature = `${bid}/${ask}`;
          const previous = seen.get(market.address);
          const title = clip(market.question);
          if (!previous && !seeded) {
            fresh.push({
              id: `${market.address}-open`,
              at: Date.now() - index * 1000,
              text: bid ? `${title} · sí ${bid}¢` : ask ? `${title} · venta ${ask}¢` : `${title} · libro vacío`,
            });
          } else if (previous && previous !== signature) {
            fresh.push({
              id: `${market.address}-${signature}-${Date.now()}`,
              at: Date.now(),
              text: `${title} · sí ${bid || "—"}¢`,
            });
          }
          seen.set(market.address, signature);
        });
        seeded = true;
        if (fresh.length > 0) setItems((current) => [...fresh, ...current].slice(0, 12));
      } catch {
        // The home board owns the rate-limit line. Keep the column quiet.
      } finally {
        busy = false;
      }
    }

    void tick();
    timer = window.setInterval(() => void tick(), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  return items;
}

export function Wire({
  items,
  fallback = [],
  loaded = false,
}: {
  items: WireItem[];
  fallback?: WireItem[];
  loaded?: boolean;
}) {
  const rows = (items.length > 0 ? items : fallback).slice(0, 12);
  return (
    <div className="wire">
      <p className="section-title">Noticias</p>
      <p className="social-hint">Mercado de predicción social</p>
      {rows.length === 0 ? (
        loaded ? (
          <p className="note">Sin novedades en los mercados.</p>
        ) : (
          <div className="news-skel" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        )
      ) : (
        rows.map((item) => (
          <article key={item.id}>
            <time dateTime={new Date(item.at).toISOString()}>
              {new Date(item.at).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit", hour12: false })}
            </time>
            <p>{item.text}</p>
          </article>
        ))
      )}
    </div>
  );
}

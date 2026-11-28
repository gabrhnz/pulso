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

export function useWire(): WireItem[] {
  const [items, setItems] = useState<WireItem[]>([]);

  useEffect(() => {
    const seen = new Map<string, string>();
    let seeded = false;
    let timer = 0;

    async function tick() {
      const markets = (await fetchMarkets()).filter((market) => market.outcome === 0);
      const books = await Promise.all(markets.map((market) => fetchOrders(market.address)));
      const fresh: WireItem[] = [];
      markets.forEach((market, index) => {
        const { bid, ask } = quote(books[index] ?? []);
        const signature = `${bid}/${ask}`;
        const previous = seen.get(market.address);
        const title = market.question.replace(/\?$/, "");
        if (!previous && !seeded) {
          fresh.push({
            id: `${market.address}-open`,
            at: Date.now() - index * 1000,
            text: bid || ask
              ? `“${title}” abre con compra ${bid || "—"}¢ y venta ${ask || "—"}¢.`
              : `“${title}” está listado y el libro todavía está vacío.`,
          });
        } else if (previous && previous !== signature) {
          fresh.push({
            id: `${market.address}-${signature}-${Date.now()}`,
            at: Date.now(),
            text: `Movimiento en “${title}”: el sí cotiza ${bid || "—"}¢ / ${ask || "—"}¢.`,
          });
        }
        seen.set(market.address, signature);
      });
      seeded = true;
      if (fresh.length > 0) {
        setItems((current) => [...fresh, ...current].slice(0, 14));
      }
    }

    tick().catch(() => undefined);
    timer = window.setInterval(() => {
      tick().catch(() => undefined);
    }, 4000);
    return () => window.clearInterval(timer);
  }, []);

  return items;
}

export function Wire({ items }: { items: WireItem[] }) {
  return (
    <div className="wire">
      <p className="section-title">Cable</p>
      {items.length === 0 ? <p className="note">Esperando el primer movimiento del libro.</p> : null}
      {items.map((item) => (
        <article key={item.id}>
          <time>{new Date(item.at).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })}</time>
          <p>{item.text}</p>
        </article>
      ))}
    </div>
  );
}

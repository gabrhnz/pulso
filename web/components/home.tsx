"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Shell, useBoard, type BoardCategory } from "@/components/shell";
import { useWire, Wire, type WireItem } from "@/components/wire";
import { PriceChart } from "@/components/book-chart";
import { faceFor } from "@/lib/catalog";
import { closesIn } from "@/lib/format";
import { bookMid, pushTape } from "@/lib/tape";
import {
  fetchMarkets,
  fetchOrders,
  type MarketAccount,
  type OrderAccount,
} from "@/lib/pulso";



type Row = {
  market: MarketAccount;
  bid: number;
  ask: number;
  noBid: number;
  size: number;
  count: number;
};

export function Home() {
  return (
    <Shell>
      <Board />
    </Shell>
  );
}

function Board() {
  const wire = useWire();
  const { query, category } = useBoard();
  const seenAt = useRef(new Map<string, number>());
  const [markets, setMarkets] = useState<MarketAccount[] | null>(null);
  const [orders, setOrders] = useState<OrderAccount[]>([]);
  const [tapes, setTapes] = useState<Record<string, number[]>>({});
  const [failed, setFailed] = useState(false);

  async function refresh() {
    const nextMarkets = await fetchMarkets();
    const books = await Promise.all(nextMarkets.map((market) => fetchOrders(market.address)));
    setMarkets(nextMarkets);
    setOrders(books.flat());
    const nextTapes: Record<string, number[]> = {};
    nextMarkets.forEach((market, index) => {
      const mid = bookMid(books[index] ?? []);
      if (mid !== null) nextTapes[market.address] = pushTape(market.address, mid);
    });
    setTapes(nextTapes);
    setFailed(false);
  }

  useEffect(() => {
    let alive = true;
    let slowTimer = 0;
    const pull = () => {
      window.clearTimeout(slowTimer);
      slowTimer = window.setTimeout(() => {
        if (alive) setFailed(true);
      }, 15_000);
      refresh()
        .then(() => {
          window.clearTimeout(slowTimer);
          if (alive) setFailed(false);
        })
        .catch(() => {
          window.clearTimeout(slowTimer);
          if (alive) setFailed(true);
        });
    };
    pull();
    const timer = window.setInterval(pull, 15_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.clearTimeout(slowTimer);
    };
  }, []);

  const openRows = useMemo(() => rank(markets ?? [], orders), [markets, orders]);

  const visible = useMemo(() => {
    const needle = fold(query.trim());
    return openRows.filter((row) => {
      const hay = fold(row.market.question);
      if (needle && !hay.includes(needle)) return false;
      if (category !== "Tendencia" && faceFor(row.market.question).category !== category) return false;
      return true;
    });
  }, [openRows, query, category]);

  const headlines = useMemo<WireItem[]>(() => {
    return openRows.slice(0, 8).map((row, index) => {
      let at = seenAt.current.get(row.market.address);
      if (!at) {
        at = Date.now() - index * 1500;
        seenAt.current.set(row.market.address, at);
      }
      const { yes, no } = outcomePrices(row.bid, row.noBid);
      const price = yes !== null ? `Sí ${yes}¢` : no !== null ? `No ${no}¢` : "Sin precio";
      return { id: `live-${row.market.address}`, at, text: `${price} · ${clip(row.market.question)}` };
    });
  }, [openRows]);

  const featured = visible[0];
  const rest = visible.slice(1);
  const empty = markets !== null && visible.length === 0;
  const status = failed
    ? "Devnet está lento. Reintentando."
    : empty
      ? query.trim()
        ? "Ningún mercado coincide con esa búsqueda."
        : category === "Tendencia"
          ? "Todavía no hay mercados abiertos."
          : `No hay mercados de ${category} ahora.`
      : "";

  return (
      <div className="board">
        <div className="board-main" aria-busy={markets === null}>
          {status ? <p className={failed ? "status-line slow" : "status-line"} role="status">{status}</p> : null}
          {markets === null ? <Skeletons /> : null}
          {featured ? (
            <Featured row={featured} samples={tapes[featured.market.address] ?? []} />
          ) : null}
          {rest.length > 0 ? (
            <>
              <p className="section-title">{category === "Tendencia" ? "Más mercados" : category}</p>
              <div className="market-grid">
                {rest.map((row) => (
                  <MarketCard key={row.market.address} row={row} samples={tapes[row.market.address] ?? []} />
                ))}
              </div>
            </>
          ) : null}
        </div>
        <div className="board-news">
          <Wire items={wire} fallback={headlines} loaded={markets !== null || failed} />
        </div>
      </div>
  );
}

function Featured({ row, samples }: { row: Row; samples: number[] }) {
  const { yes, no } = outcomePrices(row.bid, row.noBid);
  const face = faceFor(row.market.question);
  const href = `/market/${row.market.address}`;
  return (
    <article className="featured">
      <p className="kicker">{face.category} · más activo</p>
      <div className="title-row">
        <img className="cover cover-lg" src={face.image} alt="" />
      <h1>
        <Link href={href}>{row.market.question}</Link>
      </h1>
      </div>
      <p className="note">
        {closesIn(row.market.closeUnix)} · {row.size.toLocaleString("es")} en libro
        {row.bid && row.ask ? ` · libro ${row.bid}¢ / ${row.ask}¢` : ""}
      </p>
      <div className="featured-chart">
        <div className="featured-price">
          <strong>{centsLabel(yes)}</strong>
          <span>{face.yes}</span>
        </div>
        <PriceChart samples={samples.length > 0 ? samples : (row.bid ? [row.bid] : [])} label="Precio medio del libro" />
      </div>
      <div className="trade-buttons">
        <Link className="yes-btn" href={href}>
          <span>{face.yes}</span>
          <strong>{centsLabel(yes)}</strong>
        </Link>
        <Link className="no-btn" href={href}>
          <span>{face.no}</span>
          <strong>{centsLabel(no)}</strong>
        </Link>
      </div>
    </article>
  );
}

function MarketCard({ row, samples }: { row: Row; samples: number[] }) {
  const { yes, no } = outcomePrices(row.bid, row.noBid);
  const face = faceFor(row.market.question);
  return (
    <Link className="market-card" href={`/market/${row.market.address}`}>
      <div className="title-row">
        <img className="cover" src={face.image} alt="" />
        <h2>{row.market.question}</h2>
      </div>
      <p className="note">{closesIn(row.market.closeUnix)} · {row.size.toLocaleString("es")} en libro</p>
      <PriceChart samples={samples.length > 0 ? samples : (row.bid ? [row.bid] : [])} label="Precio del libro" />
      <div className="quote-row">
        <span className="quote yes"><span>{face.yes}</span><b>{centsLabel(yes)}</b></span>
        <span className="quote no"><span>{face.no}</span><b>{centsLabel(no)}</b></span>
      </div>
    </Link>
  );
}

function Skeletons() {
  return (
    <div aria-hidden="true">
      <div className="skel featured-skel" />
      <div className="market-grid">
        <div className="skel" />
        <div className="skel" />
        <div className="skel" />
        <div className="skel" />
      </div>
    </div>
  );
}

function rank(markets: MarketAccount[], orders: OrderAccount[]): Row[] {
  return markets
    .filter((market) => market.outcome === 0)
    .map((market) => {
      const book = orders.filter((order) => order.market === market.address);
      const yes = book.filter((order) => order.side === 1);
      const no = book.filter((order) => order.side === 2);
      const bids = yes.filter((order) => order.isBid).map((order) => order.priceCents);
      const asks = yes.filter((order) => !order.isBid).map((order) => order.priceCents);
      const noBids = no.filter((order) => order.isBid).map((order) => order.priceCents);
      const size = book.reduce((sum, order) => sum + Number(order.sharesRemaining), 0);
      return {
        market,
        bid: bids.length ? Math.max(...bids) : 0,
        ask: asks.length ? Math.min(...asks) : 0,
        noBid: noBids.length ? Math.max(...noBids) : 0,
        size,
        count: book.length,
      };
    })
    .sort((a, b) => b.size - a.size || b.count - a.count || a.market.question.localeCompare(b.market.question, "es"));
}

function outcomePrices(yesBid: number, noBid: number): { yes: number | null; no: number | null } {
  return {
    yes: yesBid > 0 ? yesBid : null,
    no: noBid > 0 ? noBid : null,
  };
}

function centsLabel(value: number | null): string {
  return value === null ? "—" : `${value}¢`;
}

function fold(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

function clip(question: string): string {
  const clean = question.replace(/\s+/g, " ").trim();
  return clean.length > 78 ? `${clean.slice(0, 76)}…` : clean;
}



"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { OpenOnboard } from "@/components/open-onboard";
import { SiteFooter } from "@/components/site-footer";
import { fallbackBoard } from "@/lib/board-fallback";
import { loadBoard, type OrderAccount } from "@/lib/pulso";
import { bookMid, readTape } from "@/lib/tape";

const MARKETS = [
  {
    address: "HTcWUEpcMKxxo3mrjirpxxk2UsmdZNvw1w7VSH8GrHw4",
    href: "/market/HTcWUEpcMKxxo3mrjirpxxk2UsmdZNvw1w7VSH8GrHw4",
    image: "https://upload.wikimedia.org/wikipedia/commons/d/d6/Vikings_vs._Falcons_2020.png",
    kicker: "Deportes",
    title: "Falcons o Vikings",
    short: "Falcons vs Vikings",
    yes: "Falcons",
    no: "Vikings",
  },
  {
    address: "Ppw4TGoB2ee54XxJQpQxhFwcCMbGga8ZwPvhmFP1dKq",
    href: "/market/Ppw4TGoB2ee54XxJQpQxhFwcCMbGga8ZwPvhmFP1dKq",
    image: "/markets/madrid.svg",
    kicker: "Deportes",
    title: "Madrid o Alavés",
    short: "Madrid vs Alavés",
    yes: "Madrid",
    no: "Alavés",
  },
  {
    address: "2ejMzw3BhVJgWXfH1QzfqzP8b2qFLQNHXozNAHmQWs3x",
    href: "/market/2ejMzw3BhVJgWXfH1QzfqzP8b2qFLQNHXozNAHmQWs3x",
    image: "/markets/saints.svg",
    kicker: "Deportes",
    title: "Saints o Bengals",
    short: "Saints vs Bengals",
    yes: "Saints",
    no: "Bengals",
  },
  {
    address: "HpV1GZDnJooMB84JbwHUhCTD6VkvriF1saga3bG1kfhA",
    href: "/market/HpV1GZDnJooMB84JbwHUhCTD6VkvriF1saga3bG1kfhA",
    image: "https://upload.wikimedia.org/wikipedia/commons/4/46/Bitcoin.svg",
    kicker: "Cripto",
    title: "BTC sobre 95.000",
    short: "BTC > $95k",
    yes: "Arriba",
    no: "Abajo",
  },
  {
    address: "8o5Qkt2NecM9zKVuEqJM4FAxGZ3k2wdeYfYMhwrMvpci",
    href: "/market/8o5Qkt2NecM9zKVuEqJM4FAxGZ3k2wdeYfYMhwrMvpci",
    image: "https://upload.wikimedia.org/wikipedia/commons/5/57/ALBERTO_N%C3%9A%C3%91EZ_FEIJ%C3%93O.jpg",
    kicker: "Política",
    title: "Feijóo, presidente",
    short: "Feijóo",
    yes: "Feijóo",
    no: "Otro",
  },
  {
    address: "Ad5BGJze5UpXbx8KHkxqvE9qJX8hF3bku4C6VM6YCyNS",
    href: "/market/Ad5BGJze5UpXbx8KHkxqvE9qJX8hF3bku4C6VM6YCyNS",
    image: "/markets/taipei.svg",
    kicker: "Política",
    title: "Alcaldía de Taipéi",
    short: "Taipéi",
    yes: "Chiang",
    no: "Otro",
  },
];

type CardStats = {
  yesBid: number | null;
  noBid: number | null;
  lastYes: number | null;
  delta: number;
  volume: number;
  series: number[];
};

function marketStats(address: string, orders: OrderAccount[]): CardStats {
  const book = orders.filter((order) => order.market === address && order.sharesRemaining > 0n);
  const yesBids = book.filter((order) => order.side === 1 && order.isBid).map((order) => order.priceCents);
  const noBids = book.filter((order) => order.side === 2 && order.isBid).map((order) => order.priceCents);
  const yesBid = yesBids.length ? Math.max(...yesBids) : null;
  const noBid = noBids.length ? Math.max(...noBids) : null;
  const volume = book.reduce((sum, order) => sum + Number(order.sharesRemaining), 0);

  const ordered = [...book].sort((a, b) => Number(a.orderId - b.orderId));
  const chainSeries = ordered.map((order) =>
    order.side === 1 ? order.priceCents : 100 - order.priceCents,
  );
  const mid = bookMid(book);
  if (mid !== null && chainSeries[chainSeries.length - 1] !== mid) chainSeries.push(mid);

  const tape = readTape(address);
  const series =
    chainSeries.length >= 2
      ? chainSeries
      : tape.length >= 2
        ? tape
        : chainSeries.length === 1
          ? [chainSeries[0], chainSeries[0]]
          : [50, 50];

  const lastYes = yesBid ?? mid ?? series[series.length - 1] ?? null;
  const delta = series.length >= 2 ? series[series.length - 1] - series[0] : 0;

  return { yesBid, noBid, lastYes, delta, volume, series };
}

function MarketSparkline({ series, id }: { series: number[]; id: string }) {
  const width = 240;
  const height = 60;
  const padX = 4;
  const padY = 8;
  const points = series.length >= 2 ? series : [series[0] ?? 50, series[0] ?? 50];
  const min = Math.max(0, Math.min(...points) - 8);
  const max = Math.min(100, Math.max(...points) + 8);
  const span = Math.max(12, max - min);

  const coords = points.map((value, index) => {
    const x = padX + (index / (points.length - 1)) * (width - padX * 2);
    const y = padY + (1 - (value - min) / span) * (height - padY * 2);
    return [x, y] as const;
  });

  const line = coords.map(([x, y], index) => `${index === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const first = coords[0];
  const last = coords[coords.length - 1];
  const area = `${line} L ${last[0].toFixed(1)} ${height} L ${first[0].toFixed(1)} ${height} Z`;
  const up = points[points.length - 1] >= points[0];
  const stroke = up ? "#3dd68c" : "#ff5c6a";
  const gradId = `grad-${id.slice(0, 8)}`;
  const midY = padY + (1 - (50 - min) / span) * (height - padY * 2);

  return (
    <div className="land-spark" aria-hidden="true">
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
            <stop offset="100%" stopColor={stroke} stopOpacity="0" />
          </linearGradient>
        </defs>
        {midY >= padY && midY <= height - padY ? (
          <line x1={padX} x2={width - padX} y1={midY} y2={midY} stroke="#2a3140" strokeDasharray="3 4" strokeWidth="1" />
        ) : null}
        <path d={area} fill={`url(#${gradId})`} />
        <path d={line} fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={last[0]} cy={last[1]} r="3.5" fill={stroke} />
      </svg>
    </div>
  );
}

export function Landing() {
  const [orders, setOrders] = useState<OrderAccount[]>(() => fallbackBoard().orders);

  useEffect(() => {
    let active = true;
    const pull = () => {
      loadBoard()
        .then((board) => {
          if (active && board.orders.length > 0) setOrders(board.orders);
        })
        .catch(() => undefined);
    };
    pull();
    const timer = window.setInterval(pull, 15_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const cards = useMemo(
    () => MARKETS.map((market) => ({ market, stats: marketStats(market.address, orders) })),
    [orders],
  );

  const tickerItems = useMemo(
    () =>
      cards.map(({ market, stats }) => ({
        key: market.address,
        href: market.href,
        short: market.short,
        yes: stats.yesBid ?? stats.lastYes,
        no: stats.noBid,
        delta: stats.delta,
        volume: stats.volume,
      })),
    [cards],
  );

  const summary = useMemo(() => {
    const totalContracts = cards.reduce((sum, item) => sum + item.stats.volume, 0);
    const totalOrders = orders.filter((order) => order.sharesRemaining > 0n).length;
    const mostActive = [...cards].sort((a, b) => b.stats.volume - a.stats.volume)[0] ?? cards[0];
    const topMover =
      [...cards].sort((a, b) => Math.abs(b.stats.delta) - Math.abs(a.stats.delta))[0] ?? cards[0];
    return { totalContracts, totalOrders, mostActive, topMover };
  }, [cards, orders]);

  return (
    <div className="land">
      <header className="land-nav">
        <Link className="logo" href="/">
          <span className="logo-dot" aria-hidden="true" />
          pulso
        </Link>
        <nav>
          <Link href="/mercados">Mercados</Link>
          <OpenOnboard className="land-link">Entrar</OpenOnboard>
        </nav>
        <Link className="land-cta" href="/mercados">Abrir mercados</Link>
      </header>
      <div className="ticker" aria-label="Cotizaciones en vivo">
        <span className="ticker-badge">
          <span className="logo-dot" aria-hidden="true" />
          En vivo
        </span>
        <div className="ticker-window">
          <div className="ticker-track">
            {[0, 1].map((pass) => (
              <div className="ticker-group" key={pass} aria-hidden={pass === 1 || undefined}>
                {tickerItems.map((item) => (
                  <Link className="ticker-item" key={`${pass}-${item.key}`} href={item.href}>
                    <span className="ticker-name">{item.short}</span>
                    <span className="ticker-yes">Sí {item.yes !== null ? `${item.yes}¢` : "—"}</span>
                    {item.no !== null ? <span className="ticker-no">No {item.no}¢</span> : null}
                    <span className="ticker-vol">{item.volume} en libro</span>
                  </Link>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      <section className="land-hero">
        <h1>Predice el futuro.</h1>
        <p>
          Convierte tu criterio en posición sobre eventos reales de deportes, cripto y política.
          Opera en libros de órdenes abiertos, sigue cómo se mueve cada mercado y cobra si aciertas.
        </p>
        <div className="land-actions">
          <Link className="land-cta" href="/mercados">Ver los mercados</Link>
          <OpenOnboard className="land-ghost">Entrar</OpenOnboard>
        </div>
      </section>
      <section className="land-grid">
        {cards.map(({ market, stats }) => {
          const prob = stats.yesBid ?? stats.lastYes;
          const up = stats.delta >= 0;
          return (
            <Link className="land-card" key={market.href} href={market.href}>
              <div className="land-card-top">
                <img src={market.image} alt="" />
                <div className="land-card-meta">
                  <p>{market.kicker}</p>
                  <span className={`land-prob ${up ? "is-up" : "is-down"}`}>
                    {prob !== null ? `${prob}%` : "—"}
                    {stats.delta !== 0 ? ` ${up ? "+" : ""}${stats.delta}¢` : ""}
                  </span>
                </div>
              </div>
              <h2>{market.title}</h2>
              <MarketSparkline series={stats.series} id={market.address} />
              <div className="land-sides">
                <span>
                  <b>{market.yes}</b>
                  <em className="is-yes">{stats.yesBid !== null ? `${stats.yesBid}¢` : "—"}</em>
                </span>
                <span>
                  <b>{market.no}</b>
                  <em className="is-no">{stats.noBid !== null ? `${stats.noBid}¢` : "—"}</em>
                </span>
              </div>
            </Link>
          );
        })}
      </section>
      <section className="land-points" aria-label="Pulso en vivo">
        <Link className="land-stat" href={summary.mostActive.market.href}>
          <div className="land-stat-head">
            <span className="land-kicker">Más activo ahora</span>
            <span className="land-pill">{summary.mostActive.stats.volume} contratos</span>
          </div>
          <h2>{summary.mostActive.market.title}</h2>
          <p>
            {summary.mostActive.market.yes} cotiza en{" "}
            <b>{summary.mostActive.stats.yesBid ?? summary.mostActive.stats.lastYes ?? "—"}¢</b> · Entra directo al libro.
          </p>
        </Link>
        <Link className="land-stat" href="/mercados">
          <div className="land-stat-head">
            <span className="land-kicker">Actividad del libro</span>
            <span className="land-pill is-live">{summary.totalOrders} órdenes</span>
          </div>
          <h2>{summary.totalContracts} contratos abiertos</h2>
          <p>
            Liquidez viva en {MARKETS.length} mercados de Deportes, Cripto y Política. Liquidación 1:1 en USDC.
          </p>
        </Link>
        <Link className="land-stat" href={summary.topMover.market.href}>
          <div className="land-stat-head">
            <span className="land-kicker">Mayor movimiento</span>
            <span className={`land-prob ${summary.topMover.stats.delta >= 0 ? "is-up" : "is-down"}`}>
              {summary.topMover.stats.delta >= 0 ? "+" : ""}
              {summary.topMover.stats.delta}¢
            </span>
          </div>
          <h2>{summary.topMover.market.title}</h2>
          <p>
            Probabilidad actual{" "}
            <b>{summary.topMover.stats.yesBid ?? summary.topMover.stats.lastYes ?? "—"}%</b> · Opera a mercado o límite.
          </p>
        </Link>
      </section>
      <SiteFooter />
    </div>
  );
}

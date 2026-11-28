"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Shell, useBoard, type BoardCategory } from "@/components/shell";
import { useWire, Wire, type WireItem } from "@/components/wire";
import { faceFor, saveFace, type MarketCategory } from "@/lib/catalog";
import { readDesk } from "@/lib/desk";
import { closesIn, shortKey } from "@/lib/format";
import {
  PROGRAM_ID,
  fetchAdmin,
  fetchMarkets,
  fetchOrders,
  fetchProposals,
  listMarketIx,
  proposeIx,
  sendIx,
  sendKeypair,
  type MarketAccount,
  type OrderAccount,
  type ProposalAccount,
} from "@/lib/pulso";



type Row = {
  market: MarketAccount;
  bid: number;
  ask: number;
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
  const wallet = useWallet();
  const wire = useWire();
  const { query, category } = useBoard();
  const seenAt = useRef(new Map<string, number>());
  const [admin, setAdmin] = useState<string | null>(null);
  const [deskOn, setDeskOn] = useState<string | null>(null);
  const [markets, setMarkets] = useState<MarketAccount[] | null>(null);
  const [orders, setOrders] = useState<OrderAccount[]>([]);
  const [proposals, setProposals] = useState<ProposalAccount[]>([]);
  const [samples, setSamples] = useState<Record<string, number[]>>({});
  const [question, setQuestion] = useState("");
  const [yesName, setYesName] = useState("");
  const [noName, setNoName] = useState("");
  const [topic, setTopic] = useState<MarketCategory>("Deportes");
  const [rule, setRule] = useState("");
  const [source, setSource] = useState("");
  const [minutes, setMinutes] = useState(120);
  const [error, setError] = useState("");
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);

  async function refresh() {
    const [nextAdmin, nextMarkets, nextProposals] = await Promise.all([
      fetchAdmin(),
      fetchMarkets(),
      fetchProposals(),
    ]);
    const books = await Promise.all(nextMarkets.map((market) => fetchOrders(market.address)));
    setAdmin(nextAdmin);
    setMarkets(nextMarkets);
    setProposals(nextProposals.filter((item) => item.status === 0));
    setOrders(books.flat());
    setFailed(false);
  }

  useEffect(() => {
    setDeskOn(readDesk()?.publicKey.toBase58() ?? null);
  }, []);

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

  useEffect(() => {
    if (!markets) return;
    setSamples((current) => {
      let changed = false;
      const next = { ...current };
      for (const row of openRows) {
        const prev = current[row.market.address] ?? [];
        if (prev.length > 0 && prev[prev.length - 1] === row.bid) continue;
        next[row.market.address] = [...prev, row.bid].slice(-8);
        changed = true;
      }
      return changed ? next : current;
    });
  }, [markets, openRows]);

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
      const { yes, no } = outcomePrices(row.bid, row.ask);
      const price = yes !== null ? `Sí ${yes}¢` : no !== null ? `No ${no}¢` : "Sin precio";
      return { id: `live-${row.market.address}`, at, text: `${price} · ${clip(row.market.question)}` };
    });
  }, [openRows]);

  async function onPropose(event: FormEvent) {
    event.preventDefault();
    const desk = readDesk();
    const signer = desk ?? wallet.publicKey;
    if (!signer) {
      setError("Crea una wallet en Tu cuenta, o conecta Phantom en Devnet.");
      return;
    }
    const bytes = new TextEncoder().encode(question).length;
    if (bytes < 8 || bytes > 140) {
      setError("La pregunta tiene que medir entre 8 y 140 bytes.");
      return;
    }
    if (yesName.trim().length < 2 || noName.trim().length < 2) {
      setError("Cada opción necesita un nombre.");
      return;
    }
    if (rule.trim().length < 12 || source.trim().length < 3) {
      setError("Escribe la regla y la fuente con la que se resuelve.");
      return;
    }
    setPending(true);
    setError("");
    try {
      const closeUnix = Math.floor(Date.now() / 1000) + minutes * 60;
      if (desk) await sendKeypair(desk, proposeIx(desk.publicKey, question, closeUnix));
      else await sendIx(wallet, proposeIx(wallet.publicKey!, question, closeUnix));
      saveFace(question, { category: topic, yes: yesName, no: noName, rule, source });
      setQuestion("");
      setYesName("");
      setNoName("");
      setRule("");
      setSource("");
      await refresh();
    } catch (err) {
      if (quietFailure(err)) {
        setError("");
        setFailed(true);
      } else setError(message(err));
    } finally {
      setPending(false);
    }
  }

  async function list(proposal: string) {
    const desk = readDesk();
    const adminKey = desk?.publicKey.toBase58() ?? wallet.publicKey?.toBase58();
    if (!admin || adminKey !== admin) return;
    setPending(true);
    setError("");
    try {
      const ix = listMarketIx(new PublicKey(adminKey), new PublicKey(proposal));
      if (desk) await sendKeypair(desk, ix);
      else await sendIx(wallet, ix);
      await refresh();
    } catch (err) {
      if (quietFailure(err)) {
        setError("");
        setFailed(true);
      } else setError(message(err));
    } finally {
      setPending(false);
    }
  }

  const isAdmin = !!admin && (deskOn ?? wallet.publicKey?.toBase58()) === admin;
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
            <Featured row={featured} samples={samples[featured.market.address] ?? [featured.bid]} />
          ) : null}
          {rest.length > 0 ? (
            <>
              <p className="section-title">{category === "Tendencia" ? "Más mercados" : category}</p>
              <div className="market-grid">
                {rest.map((row) => (
                  <MarketCard key={row.market.address} row={row} />
                ))}
              </div>
            </>
          ) : null}
        </div>
        <div className="board-news">
          <Wire items={wire} fallback={headlines} loaded={markets !== null || failed} />
        </div>
        <div className="board-propose">
          {error ? <p className="error">{error}</p> : null}
          <div className="propose">
            <form className="card" onSubmit={onPropose}>
              <h2>Proponer</h2>
              <p className="note">Queda en revisión. No abre sola.</p>
              <label>
                Pregunta
                <input value={question} onChange={(event) => setQuestion(event.target.value)} required />
              </label>
              <div className="propose-row">
                <label>
                  Opción sí
                  <input value={yesName} onChange={(event) => setYesName(event.target.value)} placeholder="Falcons" required />
                </label>
                <label>
                  Opción no
                  <input value={noName} onChange={(event) => setNoName(event.target.value)} placeholder="Vikings" required />
                </label>
              </div>
              <label>
                Categoría
                <select value={topic} onChange={(event) => setTopic(event.target.value as MarketCategory)}>
                  <option>Deportes</option>
                  <option>Cripto</option>
                  <option>Política</option>
                </select>
              </label>
              <label>
                Regla de resolución
                <input value={rule} onChange={(event) => setRule(event.target.value)} placeholder="Sí si el marcador oficial da ganador a…" required />
              </label>
              <label>
                Fuente
                <input value={source} onChange={(event) => setSource(event.target.value)} placeholder="NFL.com" required />
              </label>
              <div className="propose-row">
                <label>
                  Minutos
                  <input
                    type="number"
                    min={1}
                    max={20000}
                    value={minutes}
                    onChange={(event) => setMinutes(Number(event.target.value))}
                  />
                </label>
                <button className="btn lime" disabled={pending} type="submit">
                  {pending ? "Enviando…" : "Enviar propuesta"}
                </button>
              </div>
              <p className="note">Programa {shortKey(PROGRAM_ID.toBase58())}</p>
            </form>
            <section className="card">
              <h2>En revisión</h2>
              {proposals.length === 0 ? <p className="note">No hay propuestas nuevas.</p> : null}
              <div className="proposal-list">
                {proposals.map((proposal) => (
                  <div className="proposal" key={proposal.address}>
                    <div>
                      <strong>{proposal.question}</strong>
                      <p className="note">{shortKey(proposal.proposer)}</p>
                    </div>
                    {isAdmin ? (
                      <button className="btn blue" disabled={pending} onClick={() => list(proposal.address)} type="button">
                        Listar
                      </button>
                    ) : (
                      <span className="pill soft">en revisión</span>
                    )}
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      </div>
  );
}

function Featured({ row, samples }: { row: Row; samples: number[] }) {
  const { yes, no } = outcomePrices(row.bid, row.ask);
  const face = faceFor(row.market.question);
  const href = `/market/${row.market.address}`;
  const series = samples.length > 0 ? samples : [row.bid];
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
        <Spark samples={series} />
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

function MarketCard({ row }: { row: Row }) {
  const { yes, no } = outcomePrices(row.bid, row.ask);
  const face = faceFor(row.market.question);
  return (
    <Link className="market-card" href={`/market/${row.market.address}`}>
      <div className="title-row">
        <img className="cover" src={face.image} alt="" />
        <h2>{row.market.question}</h2>
      </div>
      <p className="note">{closesIn(row.market.closeUnix)} · {row.size.toLocaleString("es")} en libro</p>
      <div className="quote-row">
        <span className="quote yes"><span>{face.yes}</span><b>{centsLabel(yes)}</b></span>
        <span className="quote no"><span>{face.no}</span><b>{centsLabel(no)}</b></span>
      </div>
    </Link>
  );
}

function Spark({ samples }: { samples: number[] }) {
  const width = 640;
  const height = 132;
  const padX = 4;
  const padY = 16;
  const series = samples.length > 0 ? samples : [0];
  const flat = series.every((value) => value === series[0]);
  const plotted = series.length === 1 ? [series[0], series[0]] : series;
  const coords = plotted.map((value, index) => {
    const clamped = Math.max(0, Math.min(100, value));
    const x = padX + (index / (plotted.length - 1)) * (width - padX * 2);
    const y = padY + (1 - clamped / 100) * (height - padY * 2);
    return [x, y] as const;
  });
  const line = coords.map(([x, y], index) => `${index === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const last = coords[coords.length - 1];
  const first = coords[0];
  const baseline = height - padY;
  const area = `${line} L ${last[0].toFixed(1)} ${baseline} L ${first[0].toFixed(1)} ${baseline} Z`;
  const mid = padY + 0.5 * (height - padY * 2);
  const live = series[series.length - 1] > 0;
  const stroke = live ? "#3dcc7a" : "#8b97a8";
  return (
    <figure className="spark">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={flat ? "Precio actual" : "Últimas compras"}>
        <line x1={padX} x2={width - padX} y1={mid} y2={mid} stroke="#2a3140" strokeDasharray="3 5" />
        {live ? <path d={area} fill="rgba(31, 138, 76, 0.18)" /> : null}
        <path d={line} fill="none" stroke={stroke} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={last[0]} cy={last[1]} r="4" fill={stroke} />
      </svg>
      <figcaption>{flat ? "Precio actual" : "Últimas compras"}</figcaption>
    </figure>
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
      const bids = yes.filter((order) => order.isBid).map((order) => order.priceCents);
      const asks = yes.filter((order) => !order.isBid).map((order) => order.priceCents);
      const size = book.reduce((sum, order) => sum + Number(order.sharesRemaining), 0);
      return {
        market,
        bid: bids.length ? Math.max(...bids) : 0,
        ask: asks.length ? Math.min(...asks) : 0,
        size,
        count: book.length,
      };
    })
    .sort((a, b) => b.size - a.size || b.count - a.count || a.market.question.localeCompare(b.market.question, "es"));
}

function outcomePrices(bid: number, ask: number): { yes: number | null; no: number | null } {
  if (bid > 0) return { yes: bid, no: Math.max(0, 100 - bid) };
  if (ask > 0) return { yes: null, no: ask };
  return { yes: null, no: null };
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

function rateLimited(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err ?? "");
  return text.includes("saturado") || /\b429\b/.test(text) || /rate limit/i.test(text) || /too many requests/i.test(text);
}

function quietFailure(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err ?? "");
  return rateLimited(err) || /json-?rpc/i.test(text) || text.includes("No se pudo leer devnet");
}

function message(err: unknown): string {
  const text = err instanceof Error ? err.message : "";
  if (!text || quietFailure(err) || text.length > 180) return "No se pudo completar.";
  return text;
}

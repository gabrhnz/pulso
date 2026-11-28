"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Nav } from "@/components/nav";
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
  type MarketAccount,
  type OrderAccount,
  type ProposalAccount,
} from "@/lib/pulso";

export function Home() {
  const wallet = useWallet();
  const [admin, setAdmin] = useState<string | null>(null);
  const [markets, setMarkets] = useState<MarketAccount[] | null>(null);
  const [orders, setOrders] = useState<OrderAccount[]>([]);
  const [proposals, setProposals] = useState<ProposalAccount[]>([]);
  const [question, setQuestion] = useState("");
  const [minutes, setMinutes] = useState(120);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [seen, setSeen] = useState<number | null>(null);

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
    setSeen(Date.now());
  }

  useEffect(() => {
    refresh().catch((err: unknown) => setError(message(err)));
    const timer = setInterval(() => {
      refresh().catch(() => undefined);
    }, 4000);
    return () => clearInterval(timer);
  }, []);

  async function onPropose(event: React.FormEvent) {
    event.preventDefault();
    if (!wallet.publicKey || !wallet.sendTransaction) {
      setError("Conecta una wallet en Devnet.");
      return;
    }
    const bytes = new TextEncoder().encode(question).length;
    if (bytes < 8 || bytes > 140) {
      setError("La pregunta tiene que medir entre 8 y 140 bytes.");
      return;
    }
    setPending(true);
    setError("");
    try {
      const closeUnix = Math.floor(Date.now() / 1000) + minutes * 60;
      await sendIx(wallet, proposeIx(wallet.publicKey, question, closeUnix));
      setQuestion("");
      await refresh();
    } catch (err) {
      setError(message(err));
    } finally {
      setPending(false);
    }
  }

  async function list(proposal: string) {
    if (!wallet.publicKey || !wallet.sendTransaction) return;
    setPending(true);
    setError("");
    try {
      await sendIx(wallet, listMarketIx(wallet.publicKey, new PublicKey(proposal)));
      await refresh();
    } catch (err) {
      setError(message(err));
    } finally {
      setPending(false);
    }
  }

  const openMarkets = (markets ?? []).filter((market) => market.outcome === 0);
  const featured = openMarkets[0];
  const featuredBook = orders.filter((order) => order.market === featured?.address && order.side === 1);
  const featuredBid = bestBid(featuredBook);
  const featuredAsk = bestAsk(featuredBook);
  const isAdmin = wallet.publicKey?.toBase58() === admin;

  return (
    <main className="shell">
      <Nav />
      <section className="hero" aria-label="Presentación">
        <div className="orb" aria-hidden="true" />
        {featuredBid ? (
          <div className="float left">
            <span className="chip lime" aria-hidden="true">↗</span>
            <span className="pill lime">Compra sí a {featuredBid}¢</span>
          </div>
        ) : null}
        {featuredAsk ? (
          <div className="float right">
            <span className="chip" aria-hidden="true">↘</span>
            <span className="pill">Venta sí a {featuredAsk}¢</span>
          </div>
        ) : null}
        <h1>El libro, en vivo.</h1>
        <div className="float low">
          <span className="chip" aria-hidden="true">●</span>
          <span className="pill soft">
            <span className="live">
              <span className="live-dot" aria-hidden="true" />
              {seen ? "precios al día" : "conectando el libro"}
            </span>
          </span>
        </div>
      </section>

      <div className="band">
        <div className="band-item lime"><span className="chip lime">1</span><div><span>cómo</span>Por propuesta</div></div>
        <div className="band-item blue"><span className="chip">2</span><div><span>después</span>La lista un admin</div></div>
        <div className="band-item lime"><span className="chip lime">3</span><div><span>en vivo</span>Libro de órdenes</div></div>
      </div>

      <h2 className="section-title" id="mercados">Mercados abiertos</h2>
      {markets === null ? <p className="note">Cargando mercados…</p> : null}
      {markets !== null && openMarkets.length === 0 ? (
        <p className="note">Todavía no hay mercados listados. Una propuesta no abre el libro sola.</p>
      ) : null}
      <section className="cards">
        {openMarkets.map((market) => {
          const book = orders.filter((order) => order.market === market.address && order.side === 1);
          const bid = bestBid(book);
          const ask = bestAsk(book);
          return (
            <Link className="market-card" key={market.address} href={`/market/${market.address}`}>
              <p className="note">{closesIn(market.closeUnix)}</p>
              <h2>{market.question}</h2>
              <div className="odds">
                <div className="stat bid"><span>Compra</span><b>{bid ? `${bid}¢` : "—"}</b></div>
                <div className="stat ask"><span>Venta</span><b>{ask ? `${ask}¢` : "—"}</b></div>
              </div>
            </Link>
          );
        })}
      </section>

      <section className="cards" id="proponer" style={{ marginTop: 18 }}>
        <form className="card" onSubmit={onPropose}>
          <p className="note">Proponer un mercado</p>
          <h2 style={{ marginTop: 8 }}>No se crea solo.</h2>
          <label>
            Pregunta
            <input value={question} onChange={(event) => setQuestion(event.target.value)} required placeholder="¿El libro sigue abierto mañana?" />
          </label>
          <label>
            Cierra en minutos
            <input type="number" min={1} max={20000} value={minutes} onChange={(event) => setMinutes(Number(event.target.value))} />
          </label>
          <button className="btn lime" disabled={pending} type="submit">
            {pending ? "Enviando…" : "Dejar propuesta"}
          </button>
          {error ? <p className="error">{error}</p> : null}
        </form>
        <section className="card" style={{ gridColumn: "span 2" }}>
          <p className="note">En revisión</p>
          {proposals.length === 0 ? <p>No hay propuestas esperando.</p> : null}
          {proposals.map((proposal) => (
            <div className="proposal" key={proposal.address}>
              <div>
                <strong>{proposal.question}</strong>
                <p className="note">{shortKey(proposal.proposer)} · {closesIn(proposal.closeUnix)}</p>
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
        </section>
      </section>

      <p className="footer">
        Programa{" "}
        <a href={`https://explorer.solana.com/address/${PROGRAM_ID.toBase58()}?cluster=devnet`}>
          {shortKey(PROGRAM_ID.toBase58())}
        </a>
        . Cambia la wallet a Devnet antes de firmar.
      </p>
    </main>
  );
}

function bestBid(orders: OrderAccount[]): number {
  const bids = orders.filter((order) => order.isBid).map((order) => order.priceCents);
  return bids.length ? Math.max(...bids) : 0;
}

function bestAsk(orders: OrderAccount[]): number {
  const asks = orders.filter((order) => !order.isBid).map((order) => order.priceCents);
  return asks.length ? Math.min(...asks) : 0;
}

function message(err: unknown): string {
  if (err instanceof Error) return err.message;
  return "No se pudo completar.";
}

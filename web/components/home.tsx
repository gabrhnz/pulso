"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Shell } from "@/components/shell";
import { useWire, Wire } from "@/components/wire";
import { closesIn, shortKey } from "@/lib/format";
import {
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
import { readDesk } from "@/lib/desk";

export function Home() {
  const wallet = useWallet();
  const wire = useWire();
  const [admin, setAdmin] = useState<string | null>(null);
  const [markets, setMarkets] = useState<MarketAccount[] | null>(null);
  const [orders, setOrders] = useState<OrderAccount[]>([]);
  const [proposals, setProposals] = useState<ProposalAccount[]>([]);
  const [query, setQuery] = useState("");
  const [question, setQuestion] = useState("");
  const [minutes, setMinutes] = useState(120);
  const [error, setError] = useState("");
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
  }

  useEffect(() => {
    refresh().catch((err: unknown) => setError(message(err)));
    const timer = setInterval(() => {
      refresh().catch(() => undefined);
    }, 4000);
    return () => clearInterval(timer);
  }, []);

  const ranked = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (markets ?? [])
      .filter((market) => market.outcome === 0)
      .filter((market) => market.question.toLowerCase().includes(needle))
      .map((market) => {
        const book = orders.filter((order) => order.market === market.address);
        const yes = book.filter((order) => order.side === 1);
        const bid = maxPrice(yes.filter((order) => order.isBid));
        const ask = minPrice(yes.filter((order) => !order.isBid));
        const heat = book.reduce((sum, order) => sum + Number(order.sharesRemaining), 0) + (bid && ask ? 40 : 0);
        return { market, bid, ask, heat, count: book.length };
      })
      .sort((a, b) => b.heat - a.heat);
  }, [markets, orders, query]);

  async function onPropose(event: React.FormEvent) {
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
    setPending(true);
    setError("");
    try {
      const closeUnix = Math.floor(Date.now() / 1000) + minutes * 60;
      if (desk) await sendKeypair(desk, proposeIx(desk.publicKey, question, closeUnix));
      else await sendIx(wallet, proposeIx(wallet.publicKey!, question, closeUnix));
      setQuestion("");
      await refresh();
    } catch (err) {
      setError(message(err));
    } finally {
      setPending(false);
    }
  }

  async function list(proposal: string) {
    const desk = readDesk();
    const adminKey = desk?.publicKey.toBase58() ?? wallet.publicKey?.toBase58();
    if (adminKey !== admin) return;
    setPending(true);
    setError("");
    try {
      const ix = listMarketIx(new PublicKey(adminKey), new PublicKey(proposal));
      if (desk) await sendKeypair(desk, ix);
      else await sendIx(wallet, ix);
      await refresh();
    } catch (err) {
      setError(message(err));
    } finally {
      setPending(false);
    }
  }

  const isAdmin = (readDesk()?.publicKey.toBase58() ?? wallet.publicKey?.toBase58()) === admin;

  return (
    <Shell rail={<Wire items={wire} />}>
      <label className="search-label">
        <span className="note">Buscar mercados</span>
        <input className="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Tasa, hackathon, libro…" />
      </label>
      <h1 className="desk-title">Los más calientes</h1>
      <p className="note">El orden sigue el tamaño del libro. Se actualiza solo.</p>
      {markets === null ? <p className="note">Leyendo devnet…</p> : null}
      {markets !== null && ranked.length === 0 ? (
        <p className="note">Ningún mercado coincide con esa búsqueda.</p>
      ) : null}
      <div className="hot-list">
        {ranked.map((row, index) => (
          <Link className="hot-row" key={row.market.address} href={`/market/${row.market.address}`}>
            <div>
              <p className="note">#{index + 1} · {closesIn(row.market.closeUnix)} · {row.count} órdenes</p>
              <strong>{row.market.question}</strong>
            </div>
            <div className="stat bid"><span>Compra</span><b>{row.bid ? `${row.bid}¢` : "—"}</b></div>
            <div className="stat ask"><span>Venta</span><b>{row.ask ? `${row.ask}¢` : "—"}</b></div>
          </Link>
        ))}
      </div>

      <section className="desk-split">
        <form className="card" onSubmit={onPropose}>
          <p className="note">Proponer</p>
          <h2>Queda en revisión.</h2>
          <label>
            Pregunta
            <input value={question} onChange={(event) => setQuestion(event.target.value)} required />
          </label>
          <label>
            Cierra en minutos
            <input type="number" min={1} max={20000} value={minutes} onChange={(event) => setMinutes(Number(event.target.value))} />
          </label>
          <button className="btn lime" disabled={pending} type="submit">{pending ? "Enviando…" : "Enviar propuesta"}</button>
          {error ? <p className="error">{error}</p> : null}
        </form>
        <section className="card">
          <p className="note">En revisión</p>
          {proposals.length === 0 ? <p>No hay propuestas nuevas.</p> : null}
          {proposals.map((proposal) => (
            <div className="proposal" key={proposal.address}>
              <div>
                <strong>{proposal.question}</strong>
                <p className="note">{shortKey(proposal.proposer)}</p>
              </div>
              {isAdmin ? (
                <button className="btn blue" disabled={pending} onClick={() => list(proposal.address)} type="button">Listar</button>
              ) : (
                <span className="pill soft">en revisión</span>
              )}
            </div>
          ))}
        </section>
      </section>
    </Shell>
  );
}

function maxPrice(orders: OrderAccount[]): number {
  return orders.length ? Math.max(...orders.map((order) => order.priceCents)) : 0;
}
function minPrice(orders: OrderAccount[]): number {
  return orders.length ? Math.min(...orders.map((order) => order.priceCents)) : 0;
}
function message(err: unknown): string {
  return err instanceof Error ? err.message : "No se pudo completar.";
}

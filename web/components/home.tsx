"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { PublicKey } from "@solana/web3.js";
import Link from "next/link";
import { useEffect, useState } from "react";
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
  const [markets, setMarkets] = useState<MarketAccount[]>([]);
  const [orders, setOrders] = useState<OrderAccount[]>([]);
  const [proposals, setProposals] = useState<ProposalAccount[]>([]);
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
  }, []);

  async function onPropose(event: React.FormEvent) {
    event.preventDefault();
    if (!wallet.publicKey || !wallet.sendTransaction) {
      setError("Conecta una wallet en devnet.");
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

  const isAdmin = wallet.publicKey?.toBase58() === admin;

  return (
    <main className="shell">
      <header className="top">
        <div>
          <p className="kicker">Solana devnet · libro de órdenes</p>
          <h1 className="brand"><Link href="/">Pulso</Link></h1>
          <p className="lede">
            Proponés un mercado y queda en revisión. No se abre solo.
            Cuando un administrador lo lista, aparece el libro de compra y venta.
          </p>
        </div>
        <WalletMultiButton />
      </header>
      <section className="grid">
        <form className="card" onSubmit={onPropose}>
          <p className="kicker">Proponer</p>
          <label>
            Pregunta
            <input value={question} onChange={(event) => setQuestion(event.target.value)} required />
          </label>
          <label>
            Cierra en minutos
            <input type="number" min={1} max={20000} value={minutes} onChange={(event) => setMinutes(Number(event.target.value))} />
          </label>
          <button className="btn" disabled={pending} type="submit">
            {pending ? "Enviando…" : "Dejar propuesta"}
          </button>
          <p className="note">Esto no crea el mercado ni el libro.</p>
          {error ? <p className="error">{error}</p> : null}
        </form>
        <div className="stack">
          <section className="market-list">
            <p className="kicker">Mercados abiertos</p>
            {markets.filter((market) => market.outcome === 0).length === 0 ? (
              <p className="note">Todavía no hay mercados listados.</p>
            ) : null}
            {markets.filter((market) => market.outcome === 0).map((market) => {
              const book = orders.filter((order) => order.market === market.address && order.side === 1);
              const bid = Math.max(0, ...book.filter((order) => order.isBid).map((order) => order.priceCents));
              const ask = book.filter((order) => !order.isBid).map((order) => order.priceCents);
              const bestAsk = ask.length ? Math.min(...ask) : 0;
              return (
                <Link className="market-card" key={market.address} href={`/market/${market.address}`}>
                  <p className="kicker">{closesIn(market.closeUnix)}</p>
                  <h2>{market.question}</h2>
                  <div className="odds">
                    <div className="odd yes"><span>Compra sí</span><b>{bid ? `${bid}¢` : "—"}</b></div>
                    <div className="odd no"><span>Venta sí</span><b>{bestAsk ? `${bestAsk}¢` : "—"}</b></div>
                  </div>
                </Link>
              );
            })}
          </section>
          <section className="card">
            <p className="kicker">Propuestas</p>
            {proposals.length === 0 ? <p className="note">No hay propuestas esperando.</p> : null}
            {proposals.map((proposal) => (
              <div className="book-row" key={proposal.address}>
                <span>{shortKey(proposal.proposer)}</span>
                <span>{proposal.question}</span>
                {isAdmin ? (
                  <button className="btn" disabled={pending} onClick={() => list(proposal.address)} type="button">
                    Listar
                  </button>
                ) : (
                  <span>en revisión</span>
                )}
              </div>
            ))}
          </section>
        </div>
      </section>
      <p className="footer">
        Programa{" "}
        <a href={`https://explorer.solana.com/address/${PROGRAM_ID.toBase58()}?cluster=devnet`}>
          {PROGRAM_ID.toBase58()}
        </a>
        . Wallet en Devnet.
      </p>
    </main>
  );
}

function message(err: unknown): string {
  if (err instanceof Error) return err.message;
  return "No se pudo completar.";
}

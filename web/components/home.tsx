"use client";

import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { useWallet } from "@solana/wallet-adapter-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cents, closesIn, shortKey, sol } from "@/lib/format";
import {
  PROGRAM_ID,
  createMarketIx,
  fetchMarkets,
  impliedYes,
  marketPda,
  questionHash,
  sendIx,
  type MarketAccount,
} from "@/lib/pulso";
import { loadMarketMeta, logActivity, saveMarket, type MarketMeta } from "@/lib/supabase";

export function Home() {
  const wallet = useWallet();
  const [markets, setMarkets] = useState<MarketAccount[]>([]);
  const [meta, setMeta] = useState<Map<string, MarketMeta>>(new Map());
  const [question, setQuestion] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("demo");
  const [minutes, setMinutes] = useState(10);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function refresh() {
    const rows = await fetchMarkets();
    setMarkets(rows);
    const extra = await loadMarketMeta(rows.map((row) => row.address));
    setMeta(extra);
  }

  useEffect(() => {
    refresh().catch((err: unknown) => setError(message(err)));
    const timer = setInterval(() => {
      refresh().catch(() => undefined);
    }, 12000);
    return () => clearInterval(timer);
  }, []);

  async function onCreate(event: React.FormEvent) {
    event.preventDefault();
    setError("");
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
    try {
      const closeUnix = Math.floor(Date.now() / 1000) + minutes * 60;
      const hash = questionHash(question);
      const signature = await sendIx(
        wallet,
        createMarketIx(wallet.publicKey, question, closeUnix),
      );
      const address = marketPda(wallet.publicKey, hash).toBase58();
      await saveMarket({
        market: address,
        question,
        description,
        category,
        creator: wallet.publicKey.toBase58(),
        close_unix: closeUnix,
      });
      await logActivity({
        market: address,
        wallet: wallet.publicKey.toBase58(),
        kind: "create",
        amount: null,
        side: null,
        signature,
      });
      setQuestion("");
      setDescription("");
      await refresh();
    } catch (err) {
      setError(message(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="shell">
      <header className="top">
        <div>
          <p className="kicker">Solana devnet</p>
          <h1 className="brand">Pulso</h1>
          <p className="lede">
            Mercado de predicción. Apostás SOL de devnet a que sí o a que no.
            Quienes aciertan se reparten el pozo.
          </p>
        </div>
        <WalletMultiButton />
      </header>
      <section className="grid">
        <form className="card" onSubmit={onCreate}>
          <p className="kicker">Nuevo mercado</p>
          <label>
            Pregunta
            <input
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="¿El demo cierra en sí?"
              required
            />
          </label>
          <label>
            Descripción
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Contexto para quien llega sin leer el código. Se guarda en Supabase."
            />
          </label>
          <label>
            Categoría
            <select value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="demo">demo</option>
              <option value="cripto">cripto</option>
              <option value="mundo">mundo</option>
              <option value="deporte">deporte</option>
            </select>
          </label>
          <label>
            Cierra en minutos
            <input
              type="number"
              min={1}
              max={20000}
              value={minutes}
              onChange={(event) => setMinutes(Number(event.target.value))}
            />
          </label>
          <button className="btn" disabled={pending} type="submit">
            {pending ? "Creando…" : "Crear mercado"}
          </button>
          {error ? <p className="error">{error}</p> : null}
        </form>
        <div className="market-list">
          {markets.length === 0 ? (
            <p className="note">Todavía no hay mercados en este programa.</p>
          ) : null}
          {markets.map((market) => {
            const yes = impliedYes(market);
            const info = meta.get(market.address);
            return (
              <Link className="market-card" key={market.address} href={`/market/${market.address}`}>
                <p className="kicker">
                  {info?.category ?? "on-chain"} · {closesIn(market.closeUnix)} · {shortKey(market.creator)}
                </p>
                <h2>{market.question}</h2>
                <div className="odds">
                  <div className="odd yes"><span>Sí</span><b>{cents(yes)}</b></div>
                  <div className="odd no"><span>No</span><b>{cents(1 - yes)}</b></div>
                </div>
                <p className="note">Pozo {sol(market.yesPool + market.noPool)} SOL</p>
              </Link>
            );
          })}
        </div>
      </section>
      <p className="footer">
        Programa{" "}
        <a href={`https://explorer.solana.com/address/${PROGRAM_ID.toBase58()}?cluster=devnet`}>
          {PROGRAM_ID.toBase58()}
        </a>
        . Cambia la wallet a Devnet antes de firmar.
      </p>
    </main>
  );
}

function message(err: unknown): string {
  if (err instanceof Error) return err.message;
  return "No se pudo completar.";
}

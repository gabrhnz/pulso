"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { PublicKey } from "@solana/web3.js";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cents, closesIn, outcomeLabel, shortKey, sol } from "@/lib/format";
import {
  OUTCOME_NONE,
  OUTCOME_NO,
  OUTCOME_YES,
  SIDE_NO,
  SIDE_YES,
  betIx,
  claimIx,
  fetchMarket,
  fetchPosition,
  impliedYes,
  previewPayout,
  questionHash,
  resolveIx,
  sendIx,
  type MarketAccount,
  type PositionAccount,
} from "@/lib/pulso";
import {
  loadActivity,
  loadMarketMeta,
  logActivity,
  supabase,
  type ActivityRow,
  type MarketMeta,
} from "@/lib/supabase";

export function MarketView({ address }: { address: string }) {
  const wallet = useWallet();
  const [market, setMarket] = useState<MarketAccount | null>(null);
  const [meta, setMeta] = useState<MarketMeta | null>(null);
  const [position, setPosition] = useState<PositionAccount | null>(null);
  const [activity, setActivity] = useState<ActivityRow[]>([]);
  const [amount, setAmount] = useState("0.05");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function refresh() {
    const next = await fetchMarket(address);
    setMarket(next);
    const info = await loadMarketMeta([address]);
    setMeta(info.get(address) ?? null);
    setActivity(await loadActivity(address));
    if (wallet.publicKey) {
      setPosition(await fetchPosition(address, wallet.publicKey));
    } else {
      setPosition(null);
    }
  }

  useEffect(() => {
    refresh().catch((err: unknown) => setError(message(err)));
  }, [address, wallet.publicKey]);

  useEffect(() => {
    const db = supabase();
    if (!db) return;
    const channel = db
      .channel(`activity-${address}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "activity", filter: `market=eq.${address}` },
        () => {
          loadActivity(address).then(setActivity).catch(() => undefined);
        },
      )
      .subscribe();
    return () => {
      db.removeChannel(channel);
    };
  }, [address]);

  async function bet(side: number) {
    if (!wallet.publicKey || !market) return;
    setError("");
    setPending(true);
    try {
      const lamports = BigInt(Math.round(Number(amount) * 1_000_000_000));
      const hash = questionHash(market.question);
      const signature = await sendIx(
        wallet,
        betIx(
          wallet.publicKey,
          new PublicKey(address),
          new PublicKey(market.creator),
          hash,
          side,
          lamports,
        ),
      );
      await logActivity({
        market: address,
        wallet: wallet.publicKey.toBase58(),
        kind: "bet",
        amount: Number(lamports),
        side,
        signature,
      });
      await refresh();
    } catch (err) {
      setError(message(err));
    } finally {
      setPending(false);
    }
  }

  async function resolve(outcome: number) {
    if (!wallet.publicKey) return;
    setPending(true);
    setError("");
    try {
      const signature = await sendIx(
        wallet,
        resolveIx(wallet.publicKey, new PublicKey(address), outcome),
      );
      await logActivity({
        market: address,
        wallet: wallet.publicKey.toBase58(),
        kind: "resolve",
        amount: null,
        side: outcome,
        signature,
      });
      await refresh();
    } catch (err) {
      setError(message(err));
    } finally {
      setPending(false);
    }
  }

  async function claim() {
    if (!wallet.publicKey) return;
    setPending(true);
    setError("");
    try {
      const signature = await sendIx(
        wallet,
        claimIx(wallet.publicKey, new PublicKey(address)),
      );
      await logActivity({
        market: address,
        wallet: wallet.publicKey.toBase58(),
        kind: "claim",
        amount: null,
        side: null,
        signature,
      });
      await refresh();
    } catch (err) {
      setError(message(err));
    } finally {
      setPending(false);
    }
  }

  if (!market) {
    return (
      <main className="shell">
        <Link href="/">← Pulso</Link>
        <p className="note">{error || "Cargando mercado…"}</p>
      </main>
    );
  }

  const yes = impliedYes(market);
  const lamports = BigInt(Math.round((Number(amount) || 0) * 1_000_000_000));
  const open = market.outcome === OUTCOME_NONE && market.closeUnix * 1000 > Date.now();
  const canResolve =
    wallet.publicKey?.toBase58() === market.creator &&
    market.outcome === OUTCOME_NONE &&
    market.closeUnix * 1000 <= Date.now();
  const payoutYes = lamports > 0n ? previewPayout(market, SIDE_YES, lamports) : 0n;
  const payoutNo = lamports > 0n ? previewPayout(market, SIDE_NO, lamports) : 0n;

  return (
    <main className="shell sheet">
      <header className="top">
        <div>
          <p className="kicker">
            <Link href="/">Pulso</Link> · {meta?.category ?? "on-chain"} · {closesIn(market.closeUnix)}
          </p>
          <h1>{market.question}</h1>
          <p className="lede">{meta?.description || "Sin descripción en Supabase."}</p>
        </div>
        <WalletMultiButton />
      </header>
      <section className="odds">
        <div className="odd yes"><span>Sí</span><b>{cents(yes)}</b><span>{sol(market.yesPool)} SOL</span></div>
        <div className="odd no"><span>No</span><b>{cents(1 - yes)}</b><span>{sol(market.noPool)} SOL</span></div>
      </section>
      <section className="card">
        <p className="kicker">{outcomeLabel(market.outcome)} · creador {shortKey(market.creator)}</p>
        {open ? (
          <>
            <label>
              Apuesta en SOL
              <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" />
            </label>
            <div className="actions">
              <button className="btn yes" disabled={pending} onClick={() => bet(SIDE_YES)} type="button">
                Sí · cobrás {sol(payoutYes)}
              </button>
              <button className="btn no" disabled={pending} onClick={() => bet(SIDE_NO)} type="button">
                No · cobrás {sol(payoutNo)}
              </button>
            </div>
          </>
        ) : null}
        {canResolve ? (
          <div className="actions">
            <button className="btn yes" disabled={pending} onClick={() => resolve(OUTCOME_YES)} type="button">Resolver sí</button>
            <button className="btn no" disabled={pending} onClick={() => resolve(OUTCOME_NO)} type="button">Resolver no</button>
          </div>
        ) : null}
        {position && market.outcome !== OUTCOME_NONE && !position.claimed ? (
          <button className="btn" disabled={pending} onClick={claim} type="button">
            Cobrar
          </button>
        ) : null}
        {position?.claimed ? <p className="note">Ya cobraste esta posición.</p> : null}
        {position ? (
          <p className="note">
            Tu posición: {sol(position.yesStake)} SOL al sí, {sol(position.noStake)} SOL al no.
          </p>
        ) : null}
        {error ? <p className="error">{error}</p> : null}
      </section>
      <section className="card">
        <p className="kicker">Actividad</p>
        {activity.length === 0 ? <p className="note">Supabase todavía no tiene movimientos de este mercado.</p> : null}
        <ul className="feed">
          {activity.map((row) => (
            <li key={row.id}>
              <span>{shortKey(row.wallet)} · {row.kind}{row.side === 1 ? " sí" : row.side === 2 ? " no" : ""}</span>
              <span>{row.amount ? `${sol(BigInt(row.amount))} SOL` : ""}</span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

function message(err: unknown): string {
  if (err instanceof Error) return err.message;
  return "No se pudo completar.";
}

"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Shell } from "@/components/shell";
import { useWire, Wire } from "@/components/wire";
import { readDesk } from "@/lib/desk";
import { shortKey, sol } from "@/lib/format";
import { readProfile, type Profile } from "@/lib/profile";
import {
  cancelOrderIx,
  connection,
  fetchMarkets,
  fetchOwnerOrders,
  fetchOwnerPositions,
  invalidateBoard,
  sendIx,
  sendKeypair,
  type OrderAccount,
} from "@/lib/pulso";
import { formatUsdc, readUsdcBalance } from "@/lib/usdc";
import "./market.css";

const SLOW = "Devnet está lento. Reintentando.";

type Held = { address: string; question: string; yes: bigint; no: bigint };

export function AccountDesk() {
  const wallet = useWallet();
  const wire = useWire();
  const [address, setAddress] = useState<string | null>(null);
  const [balance, setBalance] = useState<bigint | null>(null);
  const [usdc, setUsdc] = useState<bigint | null>(null);
  const [balanceStatus, setBalanceStatus] = useState<"loading" | "ready" | "error">("loading");
  const [orders, setOrders] = useState<OrderAccount[]>([]);
  const [questions, setQuestions] = useState<Record<string, string>>({});
  const [positions, setPositions] = useState<Held[]>([]);
  const [bookError, setBookError] = useState("");
  const [cancelError, setCancelError] = useState("");
  const [canceling, setCanceling] = useState<string | null>(null);
  const [booksReady, setBooksReady] = useState(false);
  const [copied, setCopied] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);

  async function load(pubkey: string) {
    const key = new PublicKey(pubkey);
    try {
      const [lamports, usdcBalance] = await Promise.all([
        connection.getBalance(key),
        readUsdcBalance(key),
      ]);
      setBalance(BigInt(lamports));
      setUsdc(usdcBalance);
      setBalanceStatus("ready");
    } catch {
      setBalanceStatus((status) => (status === "ready" ? "ready" : "error"));
    }
    try {
      const [markets, ownerOrders, ownerPositions] = await Promise.all([
        fetchMarkets(),
        fetchOwnerOrders(key),
        fetchOwnerPositions(key),
      ]);
      const map: Record<string, string> = {};
      for (const market of markets) map[market.address] = market.question;
      setQuestions(map);
      setOrders(ownerOrders);
      setPositions(
        ownerPositions.map((position) => ({
          address: position.market,
          question: map[position.market] ?? shortKey(position.market),
          yes: position.yesShares,
          no: position.noShares,
        })),
      );
      setBookError("");
    } catch (err) {
      setBookError(message(err));
    } finally {
      setBooksReady(true);
    }
  }

  useEffect(() => {
    const pull = () => setProfile(readProfile());
    pull();
    window.addEventListener("focus", pull);
    return () => window.removeEventListener("focus", pull);
  }, []);

  useEffect(() => {
    const sync = () => {
      const desk = readDesk();
      const pubkey = wallet.publicKey?.toBase58() ?? desk?.publicKey.toBase58() ?? null;
      setAddress(pubkey);
      if (!pubkey) {
        setOrders([]);
        setPositions([]);
        setBooksReady(false);
        return;
      }
      load(pubkey).catch((err: unknown) => setBookError(message(err)));
    };
    sync();
    window.addEventListener("pulso-desk", sync);
    const timer = window.setInterval(() => {
      const desk = readDesk();
      const pubkey = wallet.publicKey?.toBase58() ?? desk?.publicKey.toBase58() ?? null;
      if (pubkey) load(pubkey).catch(() => undefined);
    }, 10_000);
    return () => {
      window.removeEventListener("pulso-desk", sync);
      window.clearInterval(timer);
    };
  }, [wallet.publicKey]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function onCancel(order: OrderAccount) {
    const local = readDesk();
    const owner = wallet.publicKey ?? local?.publicKey ?? null;
    if (!owner) return;
    setCanceling(order.address);
    setCancelError("");
    try {
      const ixs = cancelOrderIx(owner, new PublicKey(order.market), new PublicKey(order.address));
      if (wallet.publicKey) await sendIx(wallet, ixs);
      else if (local) await sendKeypair(local, ixs);
      invalidateBoard();
      window.dispatchEvent(new Event("pulso-desk"));
      setOrders((prev) => prev.filter((item) => item.address !== order.address));
      load(owner.toBase58()).catch(() => undefined);
    } catch (err) {
      setCancelError(message(err));
    } finally {
      setCanceling(null);
    }
  }

  async function copy() {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const balanceText =
    balanceStatus === "ready" && balance !== null
      ? `${usdc !== null ? `${formatUsdc(usdc)} USDC · ` : ""}${sol(balance)} SOL`
      : balanceStatus === "error"
        ? "saldo no disponible"
        : "Cargando…";

  return (
    <Shell rail={<Wire items={wire} />}>
      <div className="pm pm-account">
        <header>
          <h1 className="pm-title">Mis apuestas</h1>
        </header>
        {profile ? (
          <section className="pm-card">
            <p className="pm-kicker">Nombre</p>
            <p style={{ fontSize: 22, fontWeight: 600, letterSpacing: "-0.03em" }}>{profile.displayName}</p>
            <p className="pm-note">
              X{" "}
              <a className="pm-yes" href={`https://x.com/${profile.x}`} target="_blank" rel="noreferrer">
                @{profile.x}
              </a>
              {" · "}
              Instagram{" "}
              <a className="pm-yes" href={`https://instagram.com/${profile.instagram}`} target="_blank" rel="noreferrer">
                @{profile.instagram}
              </a>
              {" · "}
              TikTok{" "}
              <a className="pm-yes" href={`https://www.tiktok.com/@${profile.tiktok}`} target="_blank" rel="noreferrer">
                @{profile.tiktok}
              </a>
            </p>
          </section>
        ) : null}
        {!address ? (
          wallet.connecting ? (
            <p className="pm-note">Conectando wallet…</p>
          ) : (
            <section className="pm-card">
              <p className="pm-note">Conecta tu wallet para ver tus posiciones y órdenes abiertas.</p>
              <button
                className="pm-btn pm-btn-yes pm-create"
                onClick={() => window.dispatchEvent(new Event("pulso-onboard"))}
                type="button"
              >
                Conectar wallet
              </button>
            </section>
          )
        ) : (
          <>
            <section className="pm-card">
              <p className="pm-kicker">Dirección</p>
              <p className="pm-address">{address}</p>
              <div className="pm-inline">
                <button className="pm-btn pm-btn-ghost" onClick={copy} type="button">
                  {copied ? "Copiada" : "Copiar"}
                </button>
              </div>
              <p className="pm-balance">{balanceText}</p>
            </section>
            <section>
              <h2 className="pm-section">Posiciones</h2>
              {bookError ? <p className="pm-error" style={{ marginTop: 8 }}>{bookError}</p> : null}
              {!bookError && booksReady && positions.length === 0 ? (
                <p className="pm-note" style={{ marginTop: 8 }}>Sin posiciones.</p>
              ) : null}
              {!booksReady && !bookError ? <p className="pm-note" style={{ marginTop: 8 }}>Cargando…</p> : null}
              {positions.map((position) => (
                <article className="pm-item" key={position.address}>
                  <Link href={`/market/${position.address}`}><strong>{position.question}</strong></Link>
                  <span>
                    <b className="pm-yes">{position.yes.toString()} sí</b>
                    {" · "}
                    <b className="pm-no">{position.no.toString()} no</b>
                  </span>
                </article>
              ))}
            </section>
            <section>
              <h2 className="pm-section">Órdenes abiertas</h2>
              {cancelError ? <p className="pm-error" style={{ marginTop: 8 }}>{cancelError}</p> : null}
              {!bookError && booksReady && orders.length === 0 ? (
                <p className="pm-note" style={{ marginTop: 8 }}>Sin órdenes abiertas.</p>
              ) : null}
              {!booksReady && !bookError ? <p className="pm-note" style={{ marginTop: 8 }}>Cargando…</p> : null}
              {orders.map((order) => (
                <article className="pm-item" key={order.address}>
                  <Link href={`/market/${order.market}`}>
                    <strong>{questions[order.market] ?? shortKey(order.market)}</strong>
                    <span className="pm-note" style={{ display: "block", marginTop: 2 }}>
                      {order.isBid ? "Compra" : "Venta"} {order.side === 1 ? "sí" : "no"} · {order.priceCents}¢ · {order.sharesRemaining.toString()} contratos
                    </span>
                  </Link>
                  <button
                    className="pm-mini cancel"
                    disabled={canceling !== null}
                    onClick={() => void onCancel(order)}
                    type="button"
                  >
                    {canceling === order.address ? "Cancelando…" : "Cancelar"}
                  </button>
                </article>
              ))}
            </section>
          </>
        )}
      </div>
    </Shell>
  );
}

function message(err: unknown): string {
  const raw = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  const lower = raw.toLowerCase();
  if (
    lower.includes("429") ||
    lower.includes("rate limit") ||
    lower.includes("too many request") ||
    lower.includes("-32429")
  ) {
    return SLOW;
  }
  if (
    raw.includes("{") ||
    lower.includes("jsonrpc") ||
    lower.includes("json-rpc") ||
    lower.includes("failed to get") ||
    raw.length > 180
  ) {
    return "No se pudo completar. Intenta de nuevo.";
  }
  return raw || "No se pudo completar.";
}

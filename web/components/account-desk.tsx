"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Shell } from "@/components/shell";
import { useWire, Wire } from "@/components/wire";
import { createDesk, readDesk } from "@/lib/desk";
import { sol } from "@/lib/format";
import { readProfile, type Profile } from "@/lib/profile";
import {
  connection,
  fetchMarkets,
  fetchOrders,
  fetchPosition,
  type OrderAccount,
} from "@/lib/pulso";
import "./market.css";

const SLOW = "Devnet está lento. Reintentando.";

type Held = { address: string; question: string; yes: bigint; no: bigint };

export function AccountDesk() {
  const wire = useWire();
  const [address, setAddress] = useState<string | null>(null);
  const [balance, setBalance] = useState<bigint | null>(null);
  const [balanceStatus, setBalanceStatus] = useState<"loading" | "ready" | "error">("loading");
  const [orders, setOrders] = useState<OrderAccount[]>([]);
  const [positions, setPositions] = useState<Held[]>([]);
  const [bookError, setBookError] = useState("");
  const [booksReady, setBooksReady] = useState(false);
  const [copied, setCopied] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileReady, setProfileReady] = useState(false);

  async function load(pubkey: string) {
    const { PublicKey } = await import("@solana/web3.js");
    const key = new PublicKey(pubkey);
    try {
      const lamports = await connection.getBalance(key);
      setBalance(BigInt(lamports));
      setBalanceStatus("ready");
    } catch {
      setBalanceStatus((status) => (status === "ready" ? "ready" : "error"));
    }
    try {
      const markets = await fetchMarkets();
      const books = await Promise.all(markets.map((market) => fetchOrders(market.address)));
      setOrders(books.flat().filter((order) => order.owner === pubkey));
      const held: Held[] = [];
      for (const market of markets) {
        const position = await fetchPosition(market.address, key);
        if (position && (position.yesShares > 0n || position.noShares > 0n)) {
          held.push({
            address: market.address,
            question: market.question,
            yes: position.yesShares,
            no: position.noShares,
          });
        }
      }
      setPositions(held);
      setBookError("");
    } catch (err) {
      setBookError(message(err));
    } finally {
      setBooksReady(true);
    }
  }

  useEffect(() => {
    const pull = () => {
      setProfile(readProfile());
      setProfileReady(true);
    };
    pull();
    window.addEventListener("focus", pull);
    return () => window.removeEventListener("focus", pull);
  }, []);

  useEffect(() => {
    const desk = readDesk();
    if (!desk) return;
    const pubkey = desk.publicKey.toBase58();
    setAddress(pubkey);
    load(pubkey).catch((err: unknown) => setBookError(message(err)));
    const timer = window.setInterval(() => {
      load(pubkey).catch(() => undefined);
    }, 8000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  function onCreate() {
    const desk = createDesk();
    const pubkey = desk.publicKey.toBase58();
    setAddress(pubkey);
    setBalance(0n);
    setBalanceStatus("ready");
    setOrders([]);
    setPositions([]);
    setBookError("");
    setBooksReady(true);
    load(pubkey).catch((err: unknown) => setBookError(message(err)));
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
      ? `${sol(balance)} SOL`
      : balanceStatus === "error"
        ? "saldo no disponible"
        : "Cargando…";

  return (
    <Shell rail={<Wire items={wire} />}>
      <div className="pm pm-account">
        <header>
          <h1 className="pm-title">Tu cuenta</h1>
          <p className="pm-note" style={{ marginTop: 8 }}>
            Es una wallet de navegador para devnet, no para dinero real.
          </p>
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
        ) : profileReady ? (
          <section className="pm-card">
            <p className="pm-kicker">Perfil</p>
            <p className="pm-note">Falta el nombre o alguna red. Este perfil sigue incompleto en este navegador.</p>
            <Link
              className="pm-btn pm-btn-yes pm-create"
              href="/entrar"
              style={{ display: "inline-flex", alignItems: "center", justifyContent: "center" }}
            >
              Entrar
            </Link>
          </section>
        ) : null}
        {!address ? (
          <button className="pm-btn pm-btn-yes pm-create" onClick={onCreate} type="button">
            Crear wallet
          </button>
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
              {!bookError && booksReady && orders.length === 0 ? (
                <p className="pm-note" style={{ marginTop: 8 }}>Sin órdenes abiertas.</p>
              ) : null}
              {orders.map((order) => (
                <article className="pm-item" key={order.address}>
                  <Link href={`/market/${order.market}`}>
                    {order.isBid ? "Compra" : "Venta"} {order.side === 1 ? "sí" : "no"}
                  </Link>
                  <span className="pm-address">
                    {order.priceCents}¢ · {order.sharesRemaining.toString()}
                  </span>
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

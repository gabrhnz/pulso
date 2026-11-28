"use client";

import { useEffect, useState } from "react";
import { Shell } from "@/components/shell";
import { useWire, Wire } from "@/components/wire";
import { createDesk, readDesk } from "@/lib/desk";
import { sol } from "@/lib/format";
import {
  connection,
  fetchMarkets,
  fetchOrders,
  fetchPosition,
  type OrderAccount,
} from "@/lib/pulso";

export function AccountDesk() {
  const wire = useWire();
  const [address, setAddress] = useState<string | null>(null);
  const [balance, setBalance] = useState<bigint | null>(null);
  const [orders, setOrders] = useState<OrderAccount[]>([]);
  const [positions, setPositions] = useState<{ question: string; yes: bigint; no: bigint }[]>([]);
  const [copied, setCopied] = useState(false);

  async function load(pubkey: string) {
    const { PublicKey } = await import("@solana/web3.js");
    const key = new PublicKey(pubkey);
    const [lamports, markets] = await Promise.all([
      connection.getBalance(key),
      fetchMarkets(),
    ]);
    setBalance(BigInt(lamports));
    const books = await Promise.all(markets.map((market) => fetchOrders(market.address)));
    setOrders(books.flat().filter((order) => order.owner === pubkey));
    const held = [];
    for (const market of markets) {
      const position = await fetchPosition(market.address, key);
      if (position && (position.yesShares > 0n || position.noShares > 0n)) {
        held.push({ question: market.question, yes: position.yesShares, no: position.noShares });
      }
    }
    setPositions(held);
  }

  useEffect(() => {
    const desk = readDesk();
    if (!desk) return;
    const pubkey = desk.publicKey.toBase58();
    setAddress(pubkey);
    load(pubkey).catch(() => undefined);
    const timer = setInterval(() => load(pubkey).catch(() => undefined), 8000);
    return () => clearInterval(timer);
  }, []);

  function onCreate() {
    const desk = createDesk();
    const pubkey = desk.publicKey.toBase58();
    setAddress(pubkey);
    setBalance(0n);
    setOrders([]);
    setPositions([]);
  }

  async function copy() {
    if (!address) return;
    await navigator.clipboard.writeText(address);
    setCopied(true);
  }

  return (
    <Shell rail={<Wire items={wire} />}>
      <h1 className="desk-title">Tu cuenta</h1>
      <p className="note">La wallet se crea en este navegador. Sirve para devnet. No la uses con dinero real.</p>
      {!address ? (
        <button className="btn lime" onClick={onCreate} type="button">Crear wallet</button>
      ) : (
        <section className="card account-card">
          <p className="note">Dirección</p>
          <p className="address">{address}</p>
          <div className="actions">
            <button className="btn ghost" onClick={copy} type="button">{copied ? "Copiada" : "Copiar"}</button>
          </div>
          <p className="balance">{balance === null ? "…" : `${sol(balance)} SOL`}</p>
          <p className="note">Si el saldo está en cero, envía SOL de devnet a esa dirección y ya puedes tomar órdenes.</p>
        </section>
      )}
      <h2 className="section-title">Posiciones</h2>
      {positions.length === 0 ? <p className="note">Todavía no tienes contratos.</p> : null}
      {positions.map((position) => (
        <article className="hot-row" key={position.question}>
          <strong>{position.question}</strong>
          <div className="stat bid"><span>Sí</span><b>{position.yes.toString()}</b></div>
          <div className="stat ask"><span>No</span><b>{position.no.toString()}</b></div>
        </article>
      ))}
      <h2 className="section-title">Órdenes abiertas</h2>
      {orders.length === 0 ? <p className="note">No tienes órdenes descansando en el libro.</p> : null}
      {orders.map((order) => (
        <p key={order.address}>
          {order.isBid ? "Compra" : "Venta"} {order.side === 1 ? "sí" : "no"} · {order.priceCents}¢ · {order.sharesRemaining.toString()}
        </p>
      ))}
    </Shell>
  );
}

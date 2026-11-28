"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { useEffect, useState } from "react";
import { Shell } from "@/components/shell";
import { useWire, Wire } from "@/components/wire";
import { readDesk } from "@/lib/desk";
import { closesIn, outcomeLabel, shortKey, sol } from "@/lib/format";
import {
  SIDE_NO,
  SIDE_YES,
  cancelOrderIx,
  fetchAdmin,
  fetchMarket,
  fetchPosition,
  mintSetIx,
  placeOrderIx,
  quoteLamports,
  redeemIx,
  resolveIx,
  sendIx,
  sendKeypair,
  takeOrderIx,
  watchOrders,
  type MarketAccount,
  type OrderAccount,
  type PositionAccount,
} from "@/lib/pulso";

export function MarketView({ address }: { address: string }) {
  const wallet = useWallet();
  const wire = useWire();
  const [deskKey, setDeskKey] = useState<PublicKey | null>(null);
  const [market, setMarket] = useState<MarketAccount | null>(null);
  const [orders, setOrders] = useState<OrderAccount[] | null>(null);
  const [position, setPosition] = useState<PositionAccount | null>(null);
  const [admin, setAdmin] = useState<string | null>(null);
  const [side, setSide] = useState(SIDE_YES);
  const [isBid, setIsBid] = useState(true);
  const [price, setPrice] = useState(50);
  const [shares, setShares] = useState(20);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const [now, setNow] = useState(() => Date.now());

  async function refreshAccount() {
    const [nextMarket, nextAdmin] = await Promise.all([fetchMarket(address), fetchAdmin()]);
    setMarket(nextMarket);
    setAdmin(nextAdmin);
    const owner = readDesk()?.publicKey ?? wallet.publicKey;
    if (owner) setPosition(await fetchPosition(address, owner));
    else setPosition(null);
  }

  useEffect(() => {
    refreshAccount().catch((err: unknown) => setError(message(err)));
    const timer = setInterval(() => {
      refreshAccount().catch(() => undefined);
    }, 8000);
    return () => clearInterval(timer);
  }, [address, wallet.publicKey]);

  useEffect(() => {
    setDeskKey(readDesk()?.publicKey ?? null);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let previous = new Map<string, string>();
    return watchOrders(address, (next) => {
      const changed = new Set<string>();
      for (const order of next) {
        const signature = `${order.priceCents}:${order.sharesRemaining}`;
        if (previous.get(order.address) !== signature) changed.add(order.address);
      }
      for (const key of previous.keys()) {
        if (!next.some((order) => order.address === key)) changed.add(key);
      }
      previous = new Map(next.map((order) => [order.address, `${order.priceCents}:${order.sharesRemaining}`]));
      setOrders(next);
      setUpdatedAt(Date.now());
      if (changed.size > 0) {
        setFlash(changed);
        window.setTimeout(() => setFlash(new Set()), 700);
      }
    });
  }, [address]);

  async function run(instruction: ReturnType<typeof mintSetIx>) {
    const local = readDesk();
    if (!local && (!wallet.publicKey || !wallet.sendTransaction)) return;
    if (!market) return;
    setPending(true);
    setError("");
    try {
      if (local) await sendKeypair(local, instruction);
      else await sendIx(wallet, instruction);
      await refreshAccount();
    } catch (err) {
      setError(message(err));
    } finally {
      setPending(false);
    }
  }

  if (!market) {
    return (
      <Shell rail={<Wire items={wire} />}>
        <p className="note">{error || "Cargando el libro…"}</p>
      </Shell>
    );
  }

  const key = new PublicKey(address);
  const trader = deskKey ?? wallet.publicKey;
  const open = market.outcome === 0 && market.closeUnix * 1000 > Date.now();
  const isAdmin = trader?.toBase58() === admin;
  const visible = (orders ?? []).filter((order) => order.side === side);
  const bids = visible.filter((order) => order.isBid).sort((a, b) => b.priceCents - a.priceCents);
  const asks = [...visible.filter((order) => !order.isBid)].sort((a, b) => b.priceCents - a.priceCents);
  const bestBid = bids[0]?.priceCents ?? 0;
  const bestAsk = visible.filter((order) => !order.isBid).sort((a, b) => a.priceCents - b.priceCents)[0]?.priceCents ?? 0;
  const spread = bestBid && bestAsk ? bestAsk - bestBid : null;
  const maxSize = Math.max(1, ...visible.map((order) => Number(order.sharesRemaining)));
  const age = updatedAt ? Math.max(0, Math.round((now - updatedAt) / 1000)) : null;

  return (
    <Shell rail={<Wire items={wire} />}>
      <header className="desk-head">
        <div>
          <p className="live">
            <span className="live-dot" aria-hidden="true" />
            Libro en vivo{age === null ? "" : ` · hace ${age}s`} · {closesIn(market.closeUnix)} · {outcomeLabel(market.outcome)}
          </p>
          <h1 style={{ fontSize: "clamp(32px, 4vw, 52px)" }}>{market.question}</h1>
        </div>
        {trader ? <p className="note">Operas con {shortKey(trader.toBase58())}.</p> : <p className="note">Crea una wallet en Tu cuenta para operar.</p>}
      </header>

      <div className="actions" style={{ justifyContent: "center", marginBottom: 14 }}>
        <button className={side === SIDE_YES ? "btn lime" : "btn ghost"} onClick={() => setSide(SIDE_YES)} type="button">Libro sí</button>
        <button className={side === SIDE_NO ? "btn blue" : "btn ghost"} onClick={() => setSide(SIDE_NO)} type="button">Libro no</button>
      </div>

      <section className="book-wrap" id="libro">
        <div className="book" aria-live="polite">
          <div className="book-head"><span>Precio</span><span>Tamaño</span><span></span></div>
          {orders === null ? <p className="note" style={{ padding: 12 }}>Cargando órdenes…</p> : null}
          {asks.map((order) => (
            <Level key={order.address} order={order} kind="ask" maxSize={maxSize} flash={flash.has(order.address)} mine={trader?.toBase58()} pending={pending} onTake={() => run(takeOrderIx({
              taker: trader!,
              maker: new PublicKey(order.owner),
              market: key,
              order: new PublicKey(order.address),
              fillShares: order.sharesRemaining,
            }))} onCancel={() => trader && run(cancelOrderIx(trader, key, new PublicKey(order.address)))} />
          ))}
          <p className="spread">
            {spread === null ? "Sin cruce todavía" : `Spread ${spread}¢ · compra ${bestBid}¢ · venta ${bestAsk}¢`}
          </p>
          {bids.map((order) => (
            <Level key={order.address} order={order} kind="bid" maxSize={maxSize} flash={flash.has(order.address)} mine={trader?.toBase58()} pending={pending} onTake={() => run(takeOrderIx({
              taker: trader!,
              maker: new PublicKey(order.owner),
              market: key,
              order: new PublicKey(order.address),
              fillShares: order.sharesRemaining,
            }))} onCancel={() => trader && run(cancelOrderIx(trader, key, new PublicKey(order.address)))} />
          ))}
          {orders !== null && visible.length === 0 ? <p className="note" style={{ padding: 12 }}>Este lado no tiene órdenes. Deja la primera.</p> : null}
        </div>

        <aside className="card">
          <p className="note">{isBid ? "Comprar" : "Vender"} {side === SIDE_YES ? "sí" : "no"}</p>
          <div className="actions" style={{ margin: "12px 0" }}>
            <button className={isBid ? "btn lime" : "btn ghost"} onClick={() => setIsBid(true)} type="button">Comprar</button>
            <button className={!isBid ? "btn blue" : "btn ghost"} onClick={() => setIsBid(false)} type="button">Vender</button>
          </div>
          {open ? (
            <>
              <label>
                Precio, centavos
                <input type="number" min={1} max={99} value={price} onChange={(event) => setPrice(Number(event.target.value))} />
              </label>
              <label>
                Contratos
                <input type="number" min={1} value={shares} onChange={(event) => setShares(Number(event.target.value))} />
              </label>
              <p className="note">
                {isBid
                  ? `Bloquea ${sol(quoteLamports(BigInt(shares || 0), price))} SOL.`
                  : "Vender usa contratos que ya tienes. Emite un par si te faltan."}
              </p>
              <div className="actions">
                <button className="btn" disabled={pending || !trader} onClick={() => trader && run(placeOrderIx({
                  owner: trader,
                  market: key,
                  orderId: market.nextOrderId,
                  side,
                  isBid,
                  priceCents: price,
                  shares: BigInt(shares),
                }))} type="button">
                  {pending ? "Firmando…" : "Poner en el libro"}
                </button>
                <button className="btn ghost" disabled={pending || !trader} onClick={() => trader && run(mintSetIx(trader, key, 100n))} type="button">
                  Emitir 100 pares
                </button>
              </div>
            </>
          ) : <p className="note">Este mercado ya no toma órdenes.</p>}
          {position ? <p className="note">Tienes {position.yesShares.toString()} sí y {position.noShares.toString()} no.</p> : null}
          {isAdmin && market.outcome === 0 && market.closeUnix * 1000 <= Date.now() ? (
            <div className="actions">
              <button className="btn lime" disabled={pending || !trader} onClick={() => trader && run(resolveIx(trader, key, 1))} type="button">Resolver sí</button>
              <button className="btn blue" disabled={pending || !trader} onClick={() => trader && run(resolveIx(trader, key, 2))} type="button">Resolver no</button>
            </div>
          ) : null}
          {market.outcome !== 0 && trader ? (
            <button className="btn" disabled={pending || !trader} onClick={() => trader && run(redeemIx(trader, key))} type="button">Cobrar</button>
          ) : null}
          {error ? <p className="error">{error}</p> : null}
        </aside>
      </section>
    </Shell>
  );
}

function Level({
  order,
  kind,
  maxSize,
  flash,
  mine,
  pending,
  onTake,
  onCancel,
}: {
  order: OrderAccount;
  kind: "bid" | "ask";
  maxSize: number;
  flash: boolean;
  mine?: string;
  pending: boolean;
  onTake: () => void;
  onCancel: () => void;
}) {
  const fill = Math.max(12, Math.round((Number(order.sharesRemaining) / maxSize) * 100));
  return (
    <div className={`level ${kind} ${flash ? "flash" : ""}`} style={{ ["--fill" as string]: `${fill}%` }}>
      <span>{order.priceCents}¢</span>
      <span>{order.sharesRemaining.toString()} · {shortKey(order.owner)}</span>
      {mine === order.owner ? (
        <button className="btn ghost" disabled={pending} onClick={onCancel} type="button">Cancelar</button>
      ) : (
        <button className="btn" disabled={pending || !mine} onClick={onTake} type="button">Tomar</button>
      )}
    </div>
  );
}

function message(err: unknown): string {
  if (err instanceof Error) return err.message;
  return "No se pudo completar.";
}

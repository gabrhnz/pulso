"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, type TransactionInstruction } from "@solana/web3.js";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Shell } from "@/components/shell";
import { PriceChart } from "@/components/book-chart";
import { Comments } from "@/components/comments";
import { faceFor } from "@/lib/catalog";
import { bookMid, pushTape, readTape } from "@/lib/tape";
import { readDesk } from "@/lib/desk";
import { closesIn, outcomeLabel, shortKey, sol } from "@/lib/format";
import {
  SHARE_LAMPORTS,
  SIDE_NO,
  SIDE_YES,
  cancelOrderIx,
  fetchAdmin,
  fetchLiveMarket,
  fetchMarket,
  fetchOrder,
  fetchPosition,
  invalidateBoard,
  orderPda,
  readBook,
  mintSetIx,
  placeOrderIx,
  quoteLamports,
  redeemIx,
  resolveIx,
  sendIx,
  sendKeypair,
  takeOrderIx,
  type MarketAccount,
  type OrderAccount,
  type PositionAccount,
} from "@/lib/pulso";
import * as pulso from "@/lib/pulso";
import "./market.css";

const SLOW = "Devnet está lento. Reintentando.";

type WatchOrders = (
  market: string,
  onOrders: (orders: OrderAccount[]) => void,
  owner?: PublicKey | null,
) => (() => void) | void;

function subscribeOrders(
  market: string,
  owner: PublicKey | null,
  onOrders: (orders: OrderAccount[]) => void,
  onPollError: (err: unknown) => void,
): () => void {
  const watch = (pulso as { watchOrders?: WatchOrders }).watchOrders;
  if (typeof watch === "function") {
    const stop = watch(market, onOrders, owner);
    return typeof stop === "function" ? stop : () => undefined;
  }
  let stopped = false;
  const pull = () => {
    if (stopped) return;
    readBook(market, owner)
      .then((orders) => {
        if (!stopped) onOrders(orders);
      })
      .catch((err: unknown) => {
        if (!stopped) onPollError(err);
      });
  };
  pull();
  const timer = window.setInterval(pull, 12_000);
  return () => {
    stopped = true;
    window.clearInterval(timer);
  };
}

function bestBid(orders: OrderAccount[] | null, side: number): number | null {
  if (!orders) return null;
  const bids = orders.filter((order) => order.side === side && order.isBid);
  if (bids.length === 0) return null;
  return bids.reduce((max, order) => Math.max(max, order.priceCents), bids[0].priceCents);
}

function centsLabel(value: number | null): string {
  return value === null ? "—" : `${value}¢`;
}

export function MarketView({ address }: { address: string }) {
  const wallet = useWallet();
  const [deskKey, setDeskKey] = useState<PublicKey | null>(null);
  const [market, setMarket] = useState<MarketAccount | null>(null);
  const [orders, setOrders] = useState<OrderAccount[] | null>(null);
  const [position, setPosition] = useState<PositionAccount | null>(null);
  const [admin, setAdmin] = useState<string | null>(null);
  const [side, setSide] = useState(SIDE_YES);
  const [isBid, setIsBid] = useState(true);
  const [mode, setMode] = useState<"market" | "limit">("market");
  const [price, setPrice] = useState(50);
  const [shares, setShares] = useState(10);
  const [banner, setBanner] = useState("");
  const [tradeError, setTradeError] = useState("");
  const [checked, setChecked] = useState(false);
  const [pending, setPending] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const [tape, setTape] = useState<number[]>([]);
  const [now, setNow] = useState(() => Date.now());
  async function refreshAccount() {
    try {
      const [nextMarket, nextAdmin] = await Promise.all([fetchMarket(address), fetchAdmin()]);
      setMarket(nextMarket);
      setAdmin(nextAdmin);
      const local = readDesk()?.publicKey ?? null;
      setDeskKey(local);
      const owner = wallet.publicKey ?? local;
      if (owner && nextMarket) setPosition(await fetchPosition(address, owner));
      else setPosition(null);
      setBanner((prev) => (prev === SLOW ? "" : prev));
      setChecked(true);
    } catch (err) {
      setBanner(message(err));
      setChecked(true);
    }
  }

  useEffect(() => {
    refreshAccount().catch((err: unknown) => setBanner(message(err)));
    const timer = window.setInterval(() => {
      refreshAccount().catch(() => undefined);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [address, wallet.publicKey]);

  useEffect(() => {
    const sync = () => setDeskKey(readDesk()?.publicKey ?? null);
    sync();
    window.addEventListener("focus", sync);
    return () => window.removeEventListener("focus", sync);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let previous = new Map<string, string>();
    let seeded = false;
    let flashTimer = 0;
    const stop = subscribeOrders(
      address,
      wallet.publicKey ?? deskKey,
      (next) => {
        const changed = new Set<string>();
        for (const order of next) {
          const signature = `${order.priceCents}:${order.sharesRemaining}`;
          if (previous.get(order.address) !== signature) changed.add(order.address);
        }
        for (const key of previous.keys()) {
          if (!next.some((order) => order.address === key)) changed.add(key);
        }
        previous = new Map(next.map((order) => [order.address, `${order.priceCents}:${order.sharesRemaining}`]));
        const mid = bookMid(next);
        if (mid !== null) setTape(pushTape(address, mid));
        else setTape(readTape(address));
        setOrders(next);
        setUpdatedAt(Date.now());
        setBanner((prev) => (prev === SLOW ? "" : prev));
        if (seeded && changed.size > 0) {
          setFlash(changed);
          window.clearTimeout(flashTimer);
          flashTimer = window.setTimeout(() => setFlash(new Set()), 700);
        }
        seeded = true;
      },
      (err) => setBanner(message(err)),
    );
    return () => {
      stop();
      window.clearTimeout(flashTimer);
    };
  }, [address, wallet.publicKey, deskKey]);

  async function run(
    instruction: TransactionInstruction | TransactionInstruction[],
    placed?: OrderAccount,
  ) {
    const local = readDesk();
    if (!local && (!wallet.publicKey || !wallet.sendTransaction)) return;
    if (!market) return;
    setPending(true);
    setTradeError("");
    try {
      if (wallet.publicKey) await sendIx(wallet, instruction);
      else if (local) await sendKeypair(local, instruction);
      invalidateBoard();
      window.dispatchEvent(new Event("pulso-desk"));

      if (placed) {
        setOrders((prev) => {
          const list = prev ?? [];
          return list.some((item) => item.address === placed.address)
            ? list.map((item) => (item.address === placed.address ? placed : item))
            : [...list, placed];
        });
      }

      try {
        await refreshAccount();
      } catch {
        // Transaction already confirmed; periodic refresh will catch up.
      }

      const owner = wallet.publicKey ?? local?.publicKey ?? null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          const next = await readBook(address, owner);
          if (placed && !next.some((item) => item.address === placed.address)) {
            const direct = await fetchOrder(new PublicKey(placed.address));
            next.push(direct ?? placed);
          }
          setOrders(next);
          if (!placed || next.some((item) => item.address === placed.address)) break;
        } catch {
          // Keep optimistic/existing book if post-tx read hits rate limit.
        }
        if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 900));
      }
    } catch (err) {
      setTradeError(message(err));
    } finally {
      setPending(false);
    }
  }

  function buildIx(
    make: () => TransactionInstruction | TransactionInstruction[],
    placed?: OrderAccount,
  ) {
    try {
      void run(make(), placed);
    } catch (err) {
      setTradeError(message(err));
    }
  }

  async function submitLimit(trader: PublicKey) {
    if (!market || pending) return;
    setPending(true);
    setTradeError("");
    try {
      const live = await fetchLiveMarket(address);
      const orderId = live?.nextOrderId ?? market.nextOrderId;
      const limitPrice = Math.floor(price);
      const orderAddress = orderPda(key, trader, orderId).toBase58();
      const placed: OrderAccount = {
        address: orderAddress,
        market: address,
        owner: trader.toBase58(),
        orderId,
        side,
        isBid,
        priceCents: limitPrice,
        sharesRemaining: shareCount,
      };
      await run(
        placeOrderIx({
          owner: trader,
          market: key,
          orderId,
          side,
          isBid,
          priceCents: limitPrice,
          shares: shareCount,
        }),
        placed,
      );
    } catch (err) {
      setTradeError(message(err));
      setPending(false);
    }
  }

  const trader = wallet.publicKey ?? deskKey;
  const yesBid = bestBid(orders, SIDE_YES);
  const noBid = bestBid(orders, SIDE_NO);

  if (!market) {
    const text = banner || (checked ? "No encontramos ese mercado." : "Cargando el libro…");
    return (
      <Shell>
        <div className="pm pm-screen">
          <Link className="pm-back" href="/mercados">Mercados</Link>
          <p className={banner ? "pm-error" : "pm-note"} style={{ marginTop: 16 }}>{text}</p>
        </div>
      </Shell>
    );
  }

  const key = new PublicKey(address);
  const open = market.outcome === 0 && market.closeUnix * 1000 > now;
  const canResolve = trader?.toBase58() === admin && market.outcome === 0 && market.closeUnix * 1000 <= now;
  const visible = (orders ?? []).filter((order) => order.side === side);
  const bids = visible.filter((order) => order.isBid).sort((a, b) => b.priceCents - a.priceCents);
  const asks = visible.filter((order) => !order.isBid).sort((a, b) => b.priceCents - a.priceCents);
  const bestBidPx = bids[0]?.priceCents ?? 0;
  const bestAskPx = asks.length ? asks[asks.length - 1].priceCents : 0;
  const spread = bestBidPx && bestAskPx ? bestAskPx - bestBidPx : null;
  const maxSize = Math.max(1, ...visible.map((order) => Number(order.sharesRemaining)));
  const age = updatedAt === null ? null : Math.max(0, Math.round((now - updatedAt) / 1000));
  const yesShares = position?.yesShares ?? 0n;
  const noShares = position?.noShares ?? 0n;
  const face = faceFor(market.question);
  const ticketSide = side === SIDE_YES ? face.yes : face.no;
  const bookPrice = isBid ? bestAskPx : bestBidPx;
  const tradePrice = mode === "market" ? bookPrice : Math.floor(price);
  const priceOk = mode === "market" ? bookPrice > 0 : Number.isFinite(price) && price >= 1 && price <= 99;
  const budget = Number.isFinite(shares) && shares > 0 ? shares : 0;
  const contracts = tradePrice > 0 ? Math.floor((budget * 100) / tradePrice) : 0;
  const sizeOk = contracts >= 1;
  const shareCount = BigInt(contracts);
  const cost = priceOk ? quoteLamports(shareCount, tradePrice) : 0n;
  const payout = shareCount * SHARE_LAMPORTS;
  void payout;
  const usdcCost = (contracts * tradePrice) / 100;
  const usdcPayout = contracts;
  const usdcGain = Math.max(0, usdcPayout - usdcCost);
  const last = tape.length > 0 ? tape[tape.length - 1] : null;
  const sizes = [5, 10, 20];

  return (
    <Shell>
      <div className="pm pm-screen">
        <Link className="pm-back" href="/mercados">Mercados</Link>
        <header className="pm-head">
          <div className="pm-title-row">
            <img className="pm-cover" src={face.image} alt="" />
            <div className="pm-title-copy">
              <h1 className="pm-title">{market.question}</h1>
              <p className="pm-meta">
                <span className="pm-dot" aria-hidden="true" />
                <span>{outcomeLabel(market.outcome)}</span>
                <span>·</span>
                <span>{closesIn(market.closeUnix, now)}</span>
                <span>·</span>
                <span>{age === null ? "sincronizando libro" : `libro hace ${age}s`}</span>
                <span>·</span>
                <span>{trader ? `Operas con ${shortKey(trader.toBase58())}.` : "Crea una wallet en Tu cuenta para operar."}</span>
              </p>
            </div>
          </div>
        </header>

        {banner ? <p className="pm-error" style={{ marginBottom: 12 }}>{banner}</p> : null}

        <div className="pm-desk">
          <section className="pm-col pm-price" aria-label="Precio">
            <div className="pm-col-top">
              <h2>Precio</h2>
              <span className="pm-note">{face.yes}</span>
            </div>
            <p className="pm-px-lg">{last === null ? "—" : last}<span>¢</span></p>
            <PriceChart samples={tape} label="precio del libro" markBook />
          </section>

          <section className="pm-col pm-book" aria-label="Libro en vivo">
            <div className="pm-col-top">
              <div className="pm-text-tabs" role="tablist" aria-label="Contrato">
                <button
                  type="button"
                  role="tab"
                  aria-selected={side === SIDE_YES}
                  className={side === SIDE_YES ? "is-on yes" : ""}
                  onClick={() => setSide(SIDE_YES)}
                >
                  {face.yes} <b>{centsLabel(yesBid)}</b>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={side === SIDE_NO}
                  className={side === SIDE_NO ? "is-on no" : ""}
                  onClick={() => setSide(SIDE_NO)}
                >
                  {face.no} <b>{centsLabel(noBid)}</b>
                </button>
              </div>
              <span className="pm-note">{orders === null ? "Cargando…" : `${visible.length}`}</span>
            </div>
            <div className="pm-book-head">
              <span>Precio</span>
              <span>Tamaño</span>
              <span></span>
            </div>
            <div className="pm-split-book" aria-live="polite">
              <div>
                <h3>Órdenes de compra</h3>
                {bids.map((order) => (
                  <Level
                    key={order.address}
                    order={order}
                    kind="bid"
                    maxSize={maxSize}
                    flash={flash.has(order.address)}
                    mine={trader?.toBase58()}
                    pending={pending}
                    onTake={() => trader && buildIx(() => takeOrderIx({
                      taker: trader,
                      maker: new PublicKey(order.owner),
                      market: key,
                      order: new PublicKey(order.address),
                      fillShares: order.sharesRemaining,
                    }))}
                    onCancel={() => trader && buildIx(() => cancelOrderIx(trader, key, new PublicKey(order.address)))}
                  />
                ))}
              </div>
              <div>
                <h3>Órdenes de venta</h3>
                {asks.map((order) => (
                  <Level
                    key={order.address}
                    order={order}
                    kind="ask"
                    maxSize={maxSize}
                    flash={flash.has(order.address)}
                    mine={trader?.toBase58()}
                    pending={pending}
                    onTake={() => trader && buildIx(() => takeOrderIx({
                      taker: trader,
                      maker: new PublicKey(order.owner),
                      market: key,
                      order: new PublicKey(order.address),
                      fillShares: order.sharesRemaining,
                    }))}
                    onCancel={() => trader && buildIx(() => cancelOrderIx(trader, key, new PublicKey(order.address)))}
                  />
                ))}
              </div>
            </div>
            <p className="pm-spread">
              {spread === null ? "Sin cruce" : `Spread ${spread}¢`}
              {bestBidPx && bestAskPx ? <span>compra {bestBidPx}¢ · venta {bestAskPx}¢</span> : null}
            </p>
            {orders === null ? <p className="pm-note pm-empty">Cargando órdenes…</p> : null}
            {orders !== null && visible.length === 0 ? <p className="pm-note pm-empty">Este lado no tiene órdenes.</p> : null}
          </section>

          <aside className="pm-col pm-ticket">
            <div className="pm-order">
              <div>
                <span>Orden</span>
                <div className="pm-seg" role="tablist" aria-label="Compra o venta">
                  <button type="button" role="tab" aria-selected={isBid} className={isBid ? "is-on buy" : ""} onClick={() => setIsBid(true)}>Compra</button>
                  <button type="button" role="tab" aria-selected={!isBid} className={!isBid ? "is-on sell" : ""} onClick={() => setIsBid(false)}>Venta</button>
                </div>
              </div>
              <div>
                <span>Modalidad</span>
                <div className="pm-seg" role="tablist" aria-label="Mercado o límite">
                  <button type="button" role="tab" aria-selected={mode === "market"} className={mode === "market" ? "is-on buy" : ""} onClick={() => setMode("market")}>Mercado</button>
                  <button type="button" role="tab" aria-selected={mode === "limit"} className={mode === "limit" ? "is-on buy" : ""} onClick={() => setMode("limit")}>Límite</button>
                </div>
              </div>
            </div>
            {open ? (
              <>
                {mode === "limit" ? (
                  <label>
                    Precio límite (¢)
                    <input type="number" min={1} max={99} step={1} value={price} onChange={(event) => setPrice(Number(event.target.value))} />
                  </label>
                ) : (
                  <p className="pm-note">Precio del libro: {bookPrice ? `${bookPrice}¢` : "sin liquidez en ese lado"}.</p>
                )}
                <label className="pm-size">
                  USDC
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0.01}
                    step={0.01}
                    value={Number.isFinite(shares) ? shares : ""}
                    onChange={(event) => setShares(event.target.value === "" ? Number.NaN : Number(event.target.value))}
                  />
                </label>
                <div className="pm-chips" role="group" aria-label="Atajos de USDC">
                  {sizes.map((size) => (
                    <button key={size} type="button" className={shares === size ? "pm-chip is-on" : "pm-chip"} aria-pressed={shares === size} onClick={() => setShares(size)}>{size}</button>
                  ))}
                </div>
                {priceOk && budget > 0 && !sizeOk ? <p className="pm-note">Ese monto no alcanza para un contrato.</p> : null}
                <dl className="pm-pnl">
                  <div><dt>Contratos</dt><dd>{contracts.toString()}</dd></div>
                  <div><dt>Precio</dt><dd>{priceOk ? `${tradePrice}¢` : "—"}</dd></div>
                  <div><dt>{isBid ? "Pagas" : "Recibes ahora"}</dt><dd>{usdcCost.toFixed(2)} USDC</dd></div>
                  <div><dt>{isBid ? "Si gana, ganas" : "Si gana, dejas de cobrar"}</dt><dd>{(isBid ? usdcGain : usdcPayout).toFixed(2)} USDC</dd></div>
                  <div><dt>{isBid ? "Si pierde, pierdes" : "Prima cobrada"}</dt><dd>{usdcCost.toFixed(2)} USDC</dd></div>
                </dl>

                <button
                  className={isBid ? "pm-btn pm-btn-yes pm-send" : "pm-btn pm-btn-no pm-send"}
                  disabled={pending || !trader || !priceOk || !sizeOk}
                  onClick={() => {
                    if (!trader) return;
                    if (mode === "market") {
                      const hit = isBid
                        ? [...asks].sort((a, b) => a.priceCents - b.priceCents)[0]
                        : bids[0];
                      if (!hit) {
                        setTradeError("No hay una orden del otro lado para tomar.");
                        return;
                      }
                      const fill = shareCount < hit.sharesRemaining ? shareCount : hit.sharesRemaining;
                      buildIx(() => takeOrderIx({
                        taker: trader,
                        maker: new PublicKey(hit.owner),
                        market: key,
                        order: new PublicKey(hit.address),
                        fillShares: fill,
                      }));
                      return;
                    }
                    void submitLimit(trader);
                  }}
                  type="button"
                >
                  {pending ? "Firmando…" : `${mode === "market" ? "Tomar" : isBid ? "Dejar compra" : "Dejar venta"} ${ticketSide}`}
                </button>
                {!isBid && yesShares === 0n && noShares === 0n ? (
                  <button className="pm-text" type="button" disabled={pending || !trader} onClick={() => trader && buildIx(() => mintSetIx(trader, key, 100n))}>
                    Emitir pares para poder vender
                  </button>
                ) : null}
              </>
            ) : (
              <p className="pm-note">Este mercado ya no toma órdenes.</p>
            )}
            <p className="pm-pos">
              <span>Posición</span>
              <span><b className="pm-yes">{yesShares.toString()} sí</b> · <b className="pm-no">{noShares.toString()} no</b></span>
            </p>
            {canResolve && trader ? (
              <div className="pm-resolve">
                <button className="pm-btn pm-btn-yes" disabled={pending} onClick={() => buildIx(() => resolveIx(trader, key, 1))} type="button">Resolver sí</button>
                <button className="pm-btn pm-btn-no" disabled={pending} onClick={() => buildIx(() => resolveIx(trader, key, 2))} type="button">Resolver no</button>
              </div>
            ) : null}
            {market.outcome !== 0 && trader ? (
              <button className="pm-btn pm-btn-ghost" disabled={pending} onClick={() => buildIx(() => redeemIx(trader, key))} type="button">Cobrar</button>
            ) : null}
            {tradeError ? <p className="pm-error">{tradeError}</p> : null}
          </aside>
        </div>
        <section className="event-rules">
          <h2>Reglas del evento</h2>
          <p>{face.rule}</p>
          <p>Fuente: {face.source}.</p>

        </section>
        <Comments market={address} />
      </div>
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
  const fill = Math.min(100, Math.max(1, Math.round((Number(order.sharesRemaining) / maxSize) * 100)));
  const owned = mine === order.owner;
  return (
    <div className={`pm-level ${kind} ${flash ? "is-flash" : ""} ${owned ? "is-mine" : ""}`}>
      <span className="pm-depth" style={{ width: `${fill}%` }} />
      <span className="pm-px">{order.priceCents}¢</span>
      <span className="pm-sz" title={order.owner}>{order.sharesRemaining.toString()} · {shortKey(order.owner)}</span>
      {owned ? (
        <button className="pm-mini cancel" disabled={pending} onClick={onCancel} type="button">Cancelar</button>
      ) : (
        <button className="pm-mini take" disabled={pending || !mine} onClick={onTake} type="button">Tomar</button>
      )}
    </div>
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
  if (lower.includes("user rejected") || lower.includes("user denied") || lower.includes("rejected the request")) {
    return "Firma cancelada.";
  }
  if (
    raw.includes("{") ||
    lower.includes("jsonrpc") ||
    lower.includes("json-rpc") ||
    lower.includes("instructionerror") ||
    lower.includes("sendtransactionerror") ||
    lower.includes("failed to get") ||
    raw.length > 180
  ) {
    return "No se pudo completar. Intenta de nuevo.";
  }
  return raw || "No se pudo completar.";
}

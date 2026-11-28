"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { PublicKey } from "@solana/web3.js";
import Link from "next/link";
import { useEffect, useState } from "react";
import { closesIn, outcomeLabel, shortKey, sol } from "@/lib/format";
import {
  SIDE_NO,
  SIDE_YES,
  cancelOrderIx,
  fetchAdmin,
  fetchMarket,
  fetchOrders,
  fetchPosition,
  mintSetIx,
  placeOrderIx,
  quoteLamports,
  redeemIx,
  resolveIx,
  sendIx,
  takeOrderIx,
  type MarketAccount,
  type OrderAccount,
  type PositionAccount,
} from "@/lib/pulso";

export function MarketView({ address }: { address: string }) {
  const wallet = useWallet();
  const [market, setMarket] = useState<MarketAccount | null>(null);
  const [orders, setOrders] = useState<OrderAccount[]>([]);
  const [position, setPosition] = useState<PositionAccount | null>(null);
  const [admin, setAdmin] = useState<string | null>(null);
  const [side, setSide] = useState(SIDE_YES);
  const [isBid, setIsBid] = useState(true);
  const [price, setPrice] = useState(50);
  const [shares, setShares] = useState(20);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function refresh() {
    const [nextMarket, nextOrders, nextAdmin] = await Promise.all([
      fetchMarket(address),
      fetchOrders(address),
      fetchAdmin(),
    ]);
    setMarket(nextMarket);
    setOrders(nextOrders);
    setAdmin(nextAdmin);
    if (wallet.publicKey) setPosition(await fetchPosition(address, wallet.publicKey));
  }

  useEffect(() => {
    refresh().catch((err: unknown) => setError(message(err)));
  }, [address, wallet.publicKey]);

  async function run(instruction: ReturnType<typeof mintSetIx>) {
    if (!wallet.publicKey || !wallet.sendTransaction || !market) return;
    setPending(true);
    setError("");
    try {
      await sendIx(wallet, instruction);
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

  const key = new PublicKey(address);
  const open = market.outcome === 0 && market.closeUnix * 1000 > Date.now();
  const isAdmin = wallet.publicKey?.toBase58() === admin;
  const visible = orders.filter((order) => order.side === side);
  const bids = visible.filter((order) => order.isBid).sort((a, b) => b.priceCents - a.priceCents);
  const asks = visible.filter((order) => !order.isBid).sort((a, b) => a.priceCents - b.priceCents);

  return (
    <main className="shell sheet">
      <header className="top">
        <div>
          <p className="kicker"><Link href="/">Pulso</Link> · {closesIn(market.closeUnix)} · {outcomeLabel(market.outcome)}</p>
          <h1>{market.question}</h1>
          <p className="lede">Un contrato de sí paga 0.001 SOL si gana. El precio es el centavo del libro.</p>
        </div>
        <WalletMultiButton />
      </header>
      <section className="actions">
        <button className={side === SIDE_YES ? "btn yes" : "btn ghost"} onClick={() => setSide(SIDE_YES)} type="button">Libro sí</button>
        <button className={side === SIDE_NO ? "btn no" : "btn ghost"} onClick={() => setSide(SIDE_NO)} type="button">Libro no</button>
      </section>
      <section className="book">
        <Book title="Compras" rows={bids} pending={pending} mine={wallet.publicKey?.toBase58()} onTake={(order) => run(takeOrderIx({
          taker: wallet.publicKey!,
          maker: new PublicKey(order.owner),
          market: key,
          order: new PublicKey(order.address),
          fillShares: order.sharesRemaining,
        }))} onCancel={(order) => run(cancelOrderIx(wallet.publicKey!, key, new PublicKey(order.address)))} />
        <Book title="Ventas" rows={asks} pending={pending} mine={wallet.publicKey?.toBase58()} onTake={(order) => run(takeOrderIx({
          taker: wallet.publicKey!,
          maker: new PublicKey(order.owner),
          market: key,
          order: new PublicKey(order.address),
          fillShares: order.sharesRemaining,
        }))} onCancel={(order) => run(cancelOrderIx(wallet.publicKey!, key, new PublicKey(order.address)))} />
      </section>
      {open ? (
        <section className="card">
          <p className="kicker">Dejar una orden en el libro</p>
          <div className="actions">
            <button className={isBid ? "btn yes" : "btn ghost"} onClick={() => setIsBid(true)} type="button">Comprar</button>
            <button className={!isBid ? "btn no" : "btn ghost"} onClick={() => setIsBid(false)} type="button">Vender</button>
          </div>
          <label>
            Precio en centavos
            <input type="number" min={1} max={99} value={price} onChange={(event) => setPrice(Number(event.target.value))} />
          </label>
          <label>
            Contratos
            <input type="number" min={1} value={shares} onChange={(event) => setShares(Number(event.target.value))} />
          </label>
          <p className="note">
            {isBid
              ? `Bloquea ${sol(quoteLamports(BigInt(shares || 0), price))} SOL hasta que alguien te venda.`
              : "Tenés que tener los contratos. Emití un par sí/no si todavía no."}
          </p>
          <div className="actions">
            <button
              className="btn"
              disabled={pending || !wallet.publicKey}
              onClick={() => run(placeOrderIx({
                owner: wallet.publicKey!,
                market: key,
                orderId: market.nextOrderId,
                side,
                isBid,
                priceCents: price,
                shares: BigInt(shares),
              }))}
              type="button"
            >
              Poner en el libro
            </button>
            <button
              className="btn ghost"
              disabled={pending || !wallet.publicKey}
              onClick={() => run(mintSetIx(wallet.publicKey!, key, 100n))}
              type="button"
            >
              Emitir 100 pares (0.1 SOL)
            </button>
          </div>
          {position ? (
            <p className="note">Tenés {position.yesShares.toString()} sí y {position.noShares.toString()} no.</p>
          ) : null}
        </section>
      ) : null}
      {isAdmin && market.outcome === 0 && market.closeUnix * 1000 <= Date.now() ? (
        <div className="actions">
          <button className="btn yes" disabled={pending} onClick={() => run(resolveIx(wallet.publicKey!, key, 1))} type="button">Resolver sí</button>
          <button className="btn no" disabled={pending} onClick={() => run(resolveIx(wallet.publicKey!, key, 2))} type="button">Resolver no</button>
        </div>
      ) : null}
      {market.outcome !== 0 && wallet.publicKey ? (
        <button className="btn" disabled={pending} onClick={() => run(redeemIx(wallet.publicKey!, key))} type="button">
          Cobrar contratos ganadores
        </button>
      ) : null}
      {error ? <p className="error">{error}</p> : null}
    </main>
  );
}

function Book({
  title,
  rows,
  mine,
  pending,
  onTake,
  onCancel,
}: {
  title: string;
  rows: OrderAccount[];
  mine?: string;
  pending: boolean;
  onTake: (order: OrderAccount) => void;
  onCancel: (order: OrderAccount) => void;
}) {
  return (
    <div className="card">
      <p className="kicker">{title}</p>
      {rows.length === 0 ? <p className="note">Sin órdenes.</p> : null}
      {rows.map((order) => (
        <div className="book-row" key={order.address}>
          <span>{order.priceCents}¢</span>
          <span>{order.sharesRemaining.toString()} · {shortKey(order.owner)}</span>
          {mine === order.owner ? (
            <button className="btn ghost" disabled={pending} onClick={() => onCancel(order)} type="button">Cancelar</button>
          ) : (
            <button className="btn" disabled={pending || !mine} onClick={() => onTake(order)} type="button">Tomar</button>
          )}
        </div>
      ))}
    </div>
  );
}

function message(err: unknown): string {
  if (err instanceof Error) return err.message;
  return "No se pudo completar.";
}

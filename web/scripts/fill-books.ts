import { readFileSync } from "node:fs";
import { Keypair } from "@solana/web3.js";
import { fetchMarkets, fetchOrders, placeOrderIx, sendKeypair } from "../lib/pulso";

const home = process.env.HOME ?? "";
const payer = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(readFileSync(`${home}/.config/solana/id.json`, "utf8"))),
);

const ladders = [
  { side: 1, isBid: true, price: 28, shares: 12n },
  { side: 1, isBid: true, price: 36, shares: 18n },
  { side: 1, isBid: false, price: 64, shares: 14n },
  { side: 1, isBid: false, price: 71, shares: 9n },
  { side: 2, isBid: true, price: 27, shares: 11n },
  { side: 2, isBid: false, price: 68, shares: 10n },
];

const markets = (await fetchMarkets()).filter((market) => market.outcome === 0);
for (const market of markets) {
  const existing = await fetchOrders(market.address);
  if (existing.length >= 8) {
    console.log("ya lleno", market.question, existing.length);
    continue;
  }
  const key = new (await import("@solana/web3.js")).PublicKey(market.address);
  let orderId = market.nextOrderId;
  for (const rung of ladders) {
    if (existing.some((order) => order.side === rung.side && order.isBid === rung.isBid && order.priceCents === rung.price)) {
      continue;
    }
    try {
      await sendKeypair(payer, placeOrderIx({
        owner: payer.publicKey,
        market: key,
        orderId,
        side: rung.side,
        isBid: rung.isBid,
        priceCents: rung.price,
        shares: rung.shares,
      }));
      console.log("orden", market.question.slice(0, 28), rung.isBid ? "compra" : "venta", rung.price);
      orderId += 1n;
      await new Promise((resolve) => setTimeout(resolve, 2500));
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      console.error("falló", market.question.slice(0, 28), text);
      if (text.includes("Not enough shares") || text.includes("0x1780")) break;
      await new Promise((resolve) => setTimeout(resolve, 4000));
    }
  }
}
console.log("listo", markets.length);

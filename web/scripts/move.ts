import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Keypair, SystemProgram, Transaction } from "@solana/web3.js";
import {
  connection,
  fetchMarkets,
  fetchOrders,
  mintSetIx,
  placeOrderIx,
  sendKeypair,
  takeOrderIx,
} from "../lib/pulso";

const home = process.env.HOME ?? "";
const main = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(readFileSync(`${home}/.config/solana/id.json`, "utf8"))),
);
const makerFile = new URL("./.maker.json", import.meta.url);
const maker = existsSync(makerFile)
  ? Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(makerFile, "utf8"))))
  : Keypair.generate();
if (!existsSync(makerFile)) writeFileSync(makerFile, JSON.stringify(Array.from(maker.secretKey)));

async function transfer(from: Keypair, to: Keypair, lamports: number) {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: from.publicKey, blockhash, lastValidBlockHeight }).add(
    SystemProgram.transfer({ fromPubkey: from.publicKey, toPubkey: to.publicKey, lamports }),
  );
  tx.sign(from);
  const signature = await connection.sendRawTransaction(tx.serialize());
  for (let i = 0; i < 30; i += 1) {
    const status = await connection.getSignatureStatuses([signature]);
    if (status.value[0]?.confirmationStatus === "confirmed" || status.value[0]?.confirmationStatus === "finalized") return;
    if (status.value[0]?.err) throw new Error(JSON.stringify(status.value[0].err));
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

async function step() {
  const makerBalance = await connection.getBalance(maker.publicKey);
  if (makerBalance < 200_000_000) {
    console.log("fund maker", maker.publicKey.toBase58());
    await transfer(main, maker, 400_000_000);
  }
  const markets = (await fetchMarkets()).filter((market) => market.outcome === 0);
  const market = markets[0];
  if (!market) return;
  const key = new (await import("@solana/web3.js")).PublicKey(market.address);
  const orders = await fetchOrders(market.address);
  const yesAsks = orders.filter((order) => order.side === 1 && !order.isBid && order.owner !== maker.publicKey.toBase58());
  const yesBids = orders.filter((order) => order.side === 1 && order.isBid && order.owner !== main.publicKey.toBase58());
  if (yesAsks[0] && yesAsks[0].sharesRemaining > 0n) {
    const fill = yesAsks[0].sharesRemaining > 8n ? 8n : yesAsks[0].sharesRemaining;
    console.log("maker takes ask", yesAsks[0].priceCents);
    await sendKeypair(maker, takeOrderIx({
      taker: maker.publicKey,
      maker: new (await import("@solana/web3.js")).PublicKey(yesAsks[0].owner),
      market: key,
      order: new (await import("@solana/web3.js")).PublicKey(yesAsks[0].address),
      fillShares: fill,
    }));
  } else if (yesBids[0]) {
    const fill = yesBids[0].sharesRemaining > 8n ? 8n : yesBids[0].sharesRemaining;
    console.log("main takes bid", yesBids[0].priceCents);
    await sendKeypair(main, takeOrderIx({
      taker: main.publicKey,
      maker: new (await import("@solana/web3.js")).PublicKey(yesBids[0].owner),
      market: key,
      order: new (await import("@solana/web3.js")).PublicKey(yesBids[0].address),
      fillShares: fill,
    }));
  }
  const fresh = (await fetchMarkets()).find((item) => item.address === market.address);
  if (!fresh) return;
  const nextPrice = 40 + (Number(fresh.nextOrderId) % 15);
  const bidder = Number(fresh.nextOrderId) % 2 === 0 ? maker : main;
  console.log("rest", bidder.publicKey.toBase58().slice(0, 4), nextPrice);
  if (Number(fresh.nextOrderId) % 3 === 0) {
    await sendKeypair(maker, mintSetIx(maker.publicKey, key, 20n));
  }
  const afterMint = (await fetchMarkets()).find((item) => item.address === market.address)!;
  await sendKeypair(bidder, placeOrderIx({
    owner: bidder.publicKey,
    market: key,
    orderId: afterMint.nextOrderId,
    side: 1,
    isBid: Number(afterMint.nextOrderId) % 2 === 0,
    priceCents: nextPrice,
    shares: 10n,
  }));
}

console.log("mover", maker.publicKey.toBase58());
for (let i = 0; i < 40; i += 1) {
  try {
    await step();
  } catch (error) {
    console.error("step failed", error instanceof Error ? error.message : error);
  }
  await new Promise((resolve) => setTimeout(resolve, 12000));
}

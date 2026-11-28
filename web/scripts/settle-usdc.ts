import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  cutoverPda,
  decodeMarket,
  decodeOrder,
  openUsdcIx,
  orderPda,
  type OrderAccount,
  placeOrderIx,
  quoteLamports,
  retireSolBidIx,
  takeOrderIx,
} from "../lib/pulso";
import { createUsdcAtaIx, DEVNET_USDC_MINT, readUsdcBalance, TOKEN_PROGRAM, usdcAccount } from "../lib/usdc";

const MARKETS = [
  "8o5Qkt2NecM9zKVuEqJM4FAxGZ3k2wdeYfYMhwrMvpci",
  "HpV1GZDnJooMB84JbwHUhCTD6VkvriF1saga3bG1kfhA",
  "HTcWUEpcMKxxo3mrjirpxxk2UsmdZNvw1w7VSH8GrHw4",
  "Ppw4TGoB2ee54XxJQpQxhFwcCMbGga8ZwPvhmFP1dKq",
  "2ejMzw3BhVJgWXfH1QzfqzP8b2qFLQNHXozNAHmQWs3x",
  "Ad5BGJze5UpXbx8KHkxqvE9qJX8hF3bku4C6VM6YCyNS",
];

const env = readFileSync("/Users/blackarepa/projects/billete-app/.env.local", "utf8");
const alchemy = env.match(/^ALCHEMY_API_KEY=(.+)$/m)?.[1]?.trim();
if (!alchemy) throw new Error("missing alchemy");
const rpc = new Connection(`https://solana-devnet.g.alchemy.com/v2/${alchemy}`, "confirmed");
const admin = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(readFileSync(`${homedir()}/.config/solana/id.json`, "utf8"))),
);
const maker = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(readFileSync(new URL("./.maker.json", import.meta.url), "utf8"))),
);

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function send(payer: Keypair, ixs: TransactionInstruction[], extra: Keypair[] = []) {
  const { blockhash, lastValidBlockHeight } = await rpc.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: payer.publicKey, blockhash, lastValidBlockHeight }).add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
    ...ixs,
  );
  tx.sign(payer, ...extra);
  const signature = await rpc.sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 4 });
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const status = await rpc.getSignatureStatuses([signature]);
    const value = status.value[0];
    if (value?.err) throw new Error(`${signature} ${JSON.stringify(value.err)}`);
    if (value?.confirmationStatus === "confirmed" || value?.confirmationStatus === "finalized") return signature;
    await sleep(800);
  }
  throw new Error(`timeout ${signature}`);
}

function transferUsdcIx(from: PublicKey, to: PublicKey, amount: bigint): TransactionInstruction {
  const data = Buffer.alloc(9);
  data[0] = 3;
  data.writeBigUInt64LE(amount, 1);
  return new TransactionInstruction({
    programId: TOKEN_PROGRAM,
    data,
    keys: [
      { pubkey: usdcAccount(from), isSigner: false, isWritable: true },
      { pubkey: usdcAccount(to), isSigner: false, isWritable: true },
      { pubkey: from, isSigner: true, isWritable: false },
    ],
  });
}

async function ordersOf(market: PublicKey, next: bigint) {
  const owners = [admin.publicKey, maker.publicKey];
  const pubs: PublicKey[] = [];
  const ceiling = next > 48n ? 48n : next;
  for (const owner of owners) {
    for (let id = 0n; id < ceiling; id += 1n) pubs.push(orderPda(market, owner, id));
  }
  const found: OrderAccount[] = [];
  for (let offset = 0; offset < pubs.length; offset += 100) {
    const chunk = pubs.slice(offset, offset + 100);
    const rows = await rpc.getMultipleAccountsInfo(chunk);
    rows.forEach((row, index) => {
      if (!row) return;
      const order = decodeOrder(chunk[index]!, row.data);
      if (order.sharesRemaining > 0n) found.push(order);
    });
  }
  return found;
}

async function main() {
  console.log("admin", admin.publicKey.toBase58(), "usdc", (await readUsdcBalance(admin.publicKey, rpc)).toString());
  console.log("maker", maker.publicKey.toBase58(), "usdc", (await readUsdcBalance(maker.publicKey, rpc)).toString());
  const now = Math.floor(Date.now() / 1000);
  let proof: { market: PublicKey; order: PublicKey; owner: PublicKey; price: number } | null = null;

  for (const address of MARKETS) {
    const market = new PublicKey(address);
    const info = await rpc.getAccountInfo(market);
    if (!info) {
      console.log("missing", address);
      continue;
    }
    const decoded = decodeMarket(market, info.data);
    console.log(decoded.question.slice(0, 48), "close", decoded.closeUnix, "open", decoded.closeUnix > now && decoded.outcome === 0);
    if (!(await rpc.getAccountInfo(cutoverPda(market)))) {
      const signature = await send(admin, [openUsdcIx(admin.publicKey, market)]);
      console.log("open", address.slice(0, 6), signature);
      await sleep(400);
    } else {
      console.log("open already", address.slice(0, 6));
    }
    const book = await ordersOf(market, decoded.nextOrderId);
    for (const order of book.filter((item) => item.isBid)) {
      try {
        const signature = await send(admin, [
          retireSolBidIx({
            authority: admin.publicKey,
            market,
            order: new PublicKey(order.address),
            owner: new PublicKey(order.owner),
          }),
        ]);
        console.log("retire", order.priceCents, signature);
      } catch (error) {
        const text = error instanceof Error ? error.message : String(error);
        console.log("retire fail", order.priceCents, text.slice(0, 180));
      }
      await sleep(300);
    }
    const asks = book.filter((item) => !item.isBid);
    if (!proof && decoded.closeUnix > now && decoded.outcome === 0 && asks[0]) {
      proof = {
        market,
        order: new PublicKey(asks[0].address),
        owner: new PublicKey(asks[0].owner),
        price: asks[0].priceCents,
      };
    }
    const fresh = decodeMarket(market, (await rpc.getAccountInfo(market))!.data);
    const usdcBids = (await ordersOf(market, fresh.nextOrderId)).some((order) => order.isBid);
    if (!usdcBids && fresh.closeUnix > now && fresh.outcome === 0 && (await readUsdcBalance(admin.publicKey, rpc)) > 1_000_000n) {
      try {
        const signature = await send(admin, placeOrderIx({
          owner: admin.publicKey,
          market,
          orderId: fresh.nextOrderId,
          side: 1,
          isBid: true,
          priceCents: 35,
          shares: 2n,
        }));
        console.log("bid", address.slice(0, 6), signature);
      } catch (error) {
        const text = error instanceof Error ? error.message : String(error);
        console.log("bid fail", text.slice(0, 180));
      }
    }
  }

  if (!proof) throw new Error("no ask to take");
  const taker = proof.owner.equals(maker.publicKey) ? admin : maker;
  if ((await readUsdcBalance(taker.publicKey, rpc)) < quoteLamports(1n, proof.price)) {
    const signature = await send(admin, [
      createUsdcAtaIx(admin.publicKey, taker.publicKey),
      transferUsdcIx(admin.publicKey, taker.publicKey, 5_000_000n),
    ]);
    console.log("fund taker", signature);
  }
  const beforeTaker = await readUsdcBalance(taker.publicKey, rpc);
  const beforeMaker = await readUsdcBalance(proof.owner, rpc);
  const beforeSol = await rpc.getBalance(taker.publicKey);
  const signature = await send(taker, takeOrderIx({
    taker: taker.publicKey,
    maker: proof.owner,
    market: proof.market,
    order: proof.order,
    fillShares: 1n,
  }));
  const afterTaker = await readUsdcBalance(taker.publicKey, rpc);
  const afterMaker = await readUsdcBalance(proof.owner, rpc);
  const afterSol = await rpc.getBalance(taker.publicKey);
  const tx = await rpc.getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
  const mints = new Set<string>();
  for (const row of tx?.meta?.postTokenBalances ?? []) {
    if (row.mint) mints.add(row.mint);
  }
  console.log("take", signature);
  console.log("price", proof.price, "expected", quoteLamports(1n, proof.price).toString());
  console.log("taker usdc", beforeTaker.toString(), "->", afterTaker.toString());
  console.log("maker usdc", beforeMaker.toString(), "->", afterMaker.toString());
  console.log("taker sol", beforeSol, "->", afterSol, "delta", afterSol - beforeSol);
  console.log("mints", [...mints].join(","));
  console.log("mint ok", mints.has(DEVNET_USDC_MINT.toBase58()));
}

main().catch((error) => {
  const text = error instanceof Error ? error.message : String(error);
  console.error(text.slice(0, 500));
  process.exit(1);
});

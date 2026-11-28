import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { Keypair, Transaction } from "@solana/web3.js";
import {
  connection,
  fetchAdmin,
  fetchMarkets,
  initConfigIx,
  listMarketIx,
  mintSetIx,
  placeOrderIx,
  proposalPda,
  proposeIx,
  questionHash,
} from "../lib/pulso";

const payer = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(readFileSync(`${homedir()}/.config/solana/id.json`, "utf8"))),
);

async function send(instruction: ReturnType<typeof initConfigIx> | ReturnType<typeof mintSetIx>) {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const tx = new Transaction({
    feePayer: payer.publicKey,
    blockhash,
    lastValidBlockHeight,
  }).add(...(Array.isArray(instruction) ? instruction : [instruction]));
  tx.sign(payer);
  const signature = await connection.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const status = await connection.getSignatureStatuses([signature]);
    const value = status.value[0];
    if (value?.err) throw new Error(`${signature} ${JSON.stringify(value.err)}`);
    if (value?.confirmationStatus === "confirmed" || value?.confirmationStatus === "finalized") {
      console.log(signature);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`timed out ${signature}`);
}

const questions = [
  "¿Pulso muestra un libro de órdenes en devnet?",
  "¿Una propuesta queda en revisión y no abre sola?",
];

if (!(await fetchAdmin())) {
  console.log("init config");
  await send(initConfigIx(payer.publicKey));
}

for (const question of questions) {
  const existing = (await fetchMarkets()).find((market) => market.question === question);
  if (existing) {
    console.log("already listed", question);
    continue;
  }
  const closeUnix = Math.floor(Date.now() / 1000) + 48 * 60 * 60;
  console.log("propose", question);
  await send(proposeIx(payer.publicKey, question, closeUnix));
  const proposal = proposalPda(payer.publicKey, questionHash(question));
  console.log("list", proposal.toBase58());
  await send(listMarketIx(payer.publicKey, proposal));
}

const listed = await fetchMarkets();
const first = listed.find((market) => market.question === questions[0]);
if (first && first.nextOrderId === 0n) {
  const market = new (await import("@solana/web3.js")).PublicKey(first.address);
  console.log("mint and rest orders", market.toBase58());
  await send(mintSetIx(payer.publicKey, market, 200n));
  const refreshed = (await fetchMarkets()).find((item) => item.address === first.address)!;
  await send(placeOrderIx({
    owner: payer.publicKey,
    market,
    orderId: refreshed.nextOrderId,
    side: 1,
    isBid: false,
    priceCents: 62,
    shares: 40n,
  }));
  const again = (await fetchMarkets()).find((item) => item.address === first.address)!;
  await send(placeOrderIx({
    owner: payer.publicKey,
    market,
    orderId: again.nextOrderId,
    side: 1,
    isBid: true,
    priceCents: 41,
    shares: 30n,
  }));
}

console.log("markets", (await fetchMarkets()).map((market) => market.question));

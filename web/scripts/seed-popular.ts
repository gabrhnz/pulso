import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { sha256 } from "@noble/hashes/sha256";
import {
  Connection,
  Keypair,
  PublicKey,
  SendTransactionError,
  Transaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import {
  PROGRAM_ID,
  configPda,
  decodeMarket,
  decodeOrder,
  fetchMarkets,
  fetchOrders,
  listMarketIx,
  marketPda,
  mintSetIx,
  orderPda,
  placeOrderIx,
  positionPda,
  proposalPda,
  proposeIx,
  questionHash,
} from "../lib/pulso";

// Public devnet 429s on writes. Alchemy free tier rejects getProgramAccounts.
const PUBLIC_RPC = "https://api.devnet.solana.com";
const envText = readFileSync("/Users/blackarepa/projects/billete-app/.env.local", "utf8");
const alchemyKey = envText.match(/^ALCHEMY_API_KEY=(.+)$/m)?.[1]?.trim() ?? "";
if (!alchemyKey) throw new Error("ALCHEMY_API_KEY missing");
const write = new Connection(`https://solana-devnet.g.alchemy.com/v2/${alchemyKey}`, {
  commitment: "confirmed",
  disableRetryOnRateLimit: true,
});
const read = new Connection(PUBLIC_RPC, {
  commitment: "confirmed",
  disableRetryOnRateLimit: true,
});

const payer = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(readFileSync(`${homedir()}/.config/solana/id.json`, "utf8"))),
);

type Quote = { side: 1 | 2; isBid: boolean; priceCents: number; shares: bigint };
type Seed = { question: string; days: number; book: [Quote, Quote, Quote, Quote] };

const QUESTIONS: Seed[] = [
  {
    question: "¿Feijóo será el próximo presidente del Gobierno de España?",
    days: 9,
    book: [
      { side: 1, isBid: true, priceCents: 41, shares: 12n },
      { side: 1, isBid: false, priceCents: 56, shares: 14n },
      { side: 2, isBid: true, priceCents: 40, shares: 11n },
      { side: 2, isBid: false, priceCents: 55, shares: 13n },
    ],
  },
  {
    question: "¿BTC cierra esta semana por encima de 95000 dólares?",
    days: 3,
    book: [
      { side: 1, isBid: true, priceCents: 44, shares: 15n },
      { side: 1, isBid: false, priceCents: 63, shares: 10n },
      { side: 2, isBid: true, priceCents: 32, shares: 12n },
      { side: 2, isBid: false, priceCents: 51, shares: 16n },
    ],
  },
  {
    question: "¿Ganan los Falcons a los Vikings?",
    days: 4,
    book: [
      { side: 1, isBid: true, priceCents: 43, shares: 14n },
      { side: 1, isBid: false, priceCents: 60, shares: 12n },
      { side: 2, isBid: true, priceCents: 35, shares: 10n },
      { side: 2, isBid: false, priceCents: 52, shares: 15n },
    ],
  },
  {
    question: "¿Gana el Real Madrid al Alavés?",
    days: 5,
    book: [
      { side: 1, isBid: true, priceCents: 64, shares: 18n },
      { side: 1, isBid: false, priceCents: 78, shares: 9n },
      { side: 2, isBid: true, priceCents: 20, shares: 11n },
      { side: 2, isBid: false, priceCents: 34, shares: 16n },
    ],
  },
  {
    question: "¿Ganan los Saints a los Bengals?",
    days: 6,
    book: [
      { side: 1, isBid: true, priceCents: 38, shares: 13n },
      { side: 1, isBid: false, priceCents: 55, shares: 17n },
      { side: 2, isBid: true, priceCents: 41, shares: 12n },
      { side: 2, isBid: false, priceCents: 58, shares: 11n },
    ],
  },
  {
    question: "¿Chiang Wan-an gana la alcaldía de Taipéi?",
    days: 8,
    book: [
      { side: 1, isBid: true, priceCents: 52, shares: 16n },
      { side: 1, isBid: false, priceCents: 70, shares: 12n },
      { side: 2, isBid: true, priceCents: 26, shares: 14n },
      { side: 2, isBid: false, priceCents: 44, shares: 10n },
    ],
  },
];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function redact(text: string): string {
  return text.split(alchemyKey).join("[redacted]").replace(/https?:\/\/\S+/g, "[rpc]");
}

function disc(label: string): Uint8Array {
  return sha256(new TextEncoder().encode(label)).slice(0, 8);
}

const MARKET_DISC = disc("account:Market");
const ORDER_DISC = disc("account:Order");

function hasDisc(data: Uint8Array, discriminator: Uint8Array): boolean {
  return data.length >= 8 && discriminator.every((byte, index) => data[index] === byte);
}

function note(message: string) {
  console.error(`${new Date().toISOString().slice(11, 19)} ${message}`);
}

function describe(error: unknown): string {
  if (error instanceof SendTransactionError) {
    const extra = error as unknown as { transactionMessage?: string; transactionLogs?: string[] };
    const logs = Array.isArray(extra.transactionLogs) ? extra.transactionLogs.join(" | ") : "";
    return `${extra.transactionMessage ?? error.message}${logs ? ` | ${logs}` : ""}`;
  }
  return error instanceof Error ? error.message : String(error);
}

function retryable(message: string): boolean {
  return /429|Too Many|rate limit|timeout|timed out|blockhash|Blockhash|ECONN|ETIMEDOUT|socket|503|502|500|unhealthy|behind|not confirmed|Node is/i.test(
    message,
  );
}

async function accountInfo(pubkey: PublicKey) {
  return write.getAccountInfo(pubkey, "confirmed");
}

async function accountExists(pubkey: PublicKey): Promise<boolean> {
  const info = await accountInfo(pubkey);
  return info !== null;
}

async function positionShares(market: PublicKey): Promise<{ yes: bigint; no: bigint } | null> {
  const info = await accountInfo(positionPda(market, payer.publicKey));
  if (!info || info.data.length < 8 + 32 + 32 + 16) return null;
  const view = new DataView(info.data.buffer, info.data.byteOffset, info.data.byteLength);
  const base = 8 + 32 + 32;
  return { yes: view.getBigUint64(base, true), no: view.getBigUint64(base + 8, true) };
}

async function submit(
  ix: TransactionInstruction | TransactionInstruction[],
  landed: () => Promise<boolean>,
): Promise<void> {
  let last = "transaction failed";
  for (let attempt = 0; attempt < 5; attempt += 1) {
    if (attempt > 0 && (await landed())) return;
    try {
      const { blockhash, lastValidBlockHeight } = await write.getLatestBlockhash("confirmed");
      const tx = new Transaction({
        feePayer: payer.publicKey,
        blockhash,
        lastValidBlockHeight,
      }).add(...(Array.isArray(ix) ? ix : [ix]));
      tx.sign(payer);
      const signature = await write.sendRawTransaction(tx.serialize(), {
        skipPreflight: false,
        preflightCommitment: "confirmed",
        maxRetries: 4,
      });
      for (let poll = 0; poll < 25; poll += 1) {
        const status = await write.getSignatureStatuses([signature]);
        const value = status.value[0];
        if (value?.err) throw new Error(JSON.stringify(value.err));
        if (value?.confirmationStatus === "confirmed" || value?.confirmationStatus === "finalized") return;
        await sleep(800);
      }
      throw new Error(`timeout ${signature}`);
    } catch (error) {
      last = redact(describe(error));
      if (await landed()) return;
      if (/already been processed/i.test(last) && (await landed())) return;
      if (!retryable(last) || attempt === 4) throw new Error(last);
      await sleep(800 * (attempt + 1));
    }
  }
  throw new Error(last);
}

type Listed = { address: string; orders: number };

async function scanBoard(): Promise<Map<string, Listed>> {
  let rows: ReadonlyArray<{ pubkey: PublicKey; account: { data: Uint8Array } }> | null = null;
  try {
    rows = await write.getProgramAccounts(PROGRAM_ID);
  } catch {
    rows = null;
  }
  if (!rows) {
    let last = "public rpc failed";
    for (let attempt = 0; attempt < 8; attempt += 1) {
      try {
        rows = await read.getProgramAccounts(PROGRAM_ID);
        break;
      } catch (error) {
        last = redact(error instanceof Error ? error.message : String(error));
        await sleep(1500 * (attempt + 1));
      }
    }
    if (!rows) throw new Error(last);
  }
  const byAddress = new Map<string, string>();
  const byQuestion = new Map<string, Listed>();
  const orders: Uint8Array[] = [];
  const orderKeys: PublicKey[] = [];
  for (const row of rows) {
    const data = row.account.data;
    if (hasDisc(data, MARKET_DISC)) {
      const market = decodeMarket(row.pubkey, data);
      byAddress.set(market.address, market.question);
      if (!byQuestion.has(market.question)) {
        byQuestion.set(market.question, { address: market.address, orders: 0 });
      }
    } else if (hasDisc(data, ORDER_DISC)) {
      orders.push(data);
      orderKeys.push(row.pubkey);
    }
  }
  for (let index = 0; index < orders.length; index += 1) {
    const order = decodeOrder(orderKeys[index]!, orders[index]!);
    if (order.sharesRemaining === 0n) continue;
    const question = byAddress.get(order.market);
    const slot = question ? byQuestion.get(question) : undefined;
    if (slot && slot.address === order.market) slot.orders += 1;
  }
  return byQuestion;
}

function assertBook(book: Quote[]) {
  for (const side of [1, 2] as const) {
    const bid = book.find((quote) => quote.side === side && quote.isBid);
    const ask = book.find((quote) => quote.side === side && !quote.isBid);
    if (!bid || !ask || bid.priceCents >= ask.priceCents) throw new Error("crossed book");
    for (const quote of [bid, ask]) {
      if (quote.priceCents < 20 || quote.priceCents > 80) throw new Error("price out of range");
      if (quote.shares < 8n || quote.shares > 20n) throw new Error("size out of range");
    }
  }
}

async function ensureListed(question: string, days: number): Promise<{ key: PublicKey; created: boolean }> {
  const proposal = proposalPda(payer.publicKey, questionHash(question));
  const key = marketPda(proposal);
  const existed = await accountExists(key);
  if (!existed) {
    const closeUnix = Math.floor(Date.now() / 1000) + days * 24 * 60 * 60;
    const now = Math.floor(Date.now() / 1000);
    if (closeUnix < now + 2 * 24 * 60 * 60 || closeUnix > now + 10 * 24 * 60 * 60) {
      throw new Error("close window");
    }
    if (!(await accountExists(proposal))) {
      note(`propose ${question}`);
      await submit(proposeIx(payer.publicKey, question, closeUnix), () => accountExists(proposal));
    }
    note(`list ${key.toBase58()}`);
    await submit(listMarketIx(payer.publicKey, proposal), () => accountExists(key));
  }
  return { key, created: !existed };
}

async function ensureBook(key: PublicKey, book: Quote[], sets: bigint) {
  const info = await accountInfo(key);
  if (!info) throw new Error("market missing");
  let next = decodeMarket(key, info.data).nextOrderId;
  if (next >= 4n) return;
  let needYes = 0n;
  let needNo = 0n;
  for (let id = next; id < 4n; id += 1n) {
    const quote = book[Number(id)]!;
    if (quote.isBid) continue;
    if (quote.side === 1) needYes += quote.shares;
    else needNo += quote.shares;
  }
  const pos = await positionShares(key);
  if ((pos?.yes ?? 0n) < needYes || (pos?.no ?? 0n) < needNo) {
    const amount = (pos?.yes ?? 0n) === 0n && (pos?.no ?? 0n) === 0n ? sets : 40n;
    note(`mint ${amount.toString()} ${key.toBase58()}`);
    await submit(mintSetIx(payer.publicKey, key, amount), async () => {
      const again = await positionShares(key);
      return (again?.yes ?? 0n) >= needYes && (again?.no ?? 0n) >= needNo;
    });
  }
  while (next < 4n) {
    const quote = book[Number(next)]!;
    const order = orderPda(key, payer.publicKey, next);
    const orderId = next;
    note(`order ${orderId.toString()} ${quote.isBid ? "bid" : "ask"} ${quote.side} @ ${quote.priceCents}`);
    await submit(
      placeOrderIx({
        owner: payer.publicKey,
        market: key,
        orderId,
        side: quote.side,
        isBid: quote.isBid,
        priceCents: quote.priceCents,
        shares: quote.shares,
      }),
      () => accountExists(order),
    );
    next += 1n;
  }
}

async function confirmSeeded(seeded: string[]) {
  await sleep(2_000);
  let last = "unconfirmed";
  for (let attempt = 0; attempt < 8; attempt += 1) {
    if (attempt > 0) await sleep(13_000);
    try {
      const markets = await fetchMarkets();
      const lines: { question: string; address: string; orders: number }[] = [];
      let complete = true;
      for (const question of seeded) {
        const market = markets.find((item) => item.question === question);
        if (!market) {
          complete = false;
          last = "not listed yet";
          break;
        }
        const orders = await fetchOrders(market.address);
        if (orders.length < 4) {
          complete = false;
          last = `orders ${orders.length}`;
          break;
        }
        lines.push({ question, address: market.address, orders: orders.length });
      }
      if (complete) return lines;
    } catch (error) {
      last = redact(error instanceof Error ? error.message : String(error));
      note(last);
    }
  }
  throw new Error(last);
}

async function main() {
  for (const item of QUESTIONS) {
    const size = new TextEncoder().encode(item.question).length;
    if (size < 8 || size > 140) throw new Error(`question length ${size}`);
    assertBook(item.book);
  }

  const config = await accountInfo(configPda());
  if (!config) throw new Error("config missing");
  const admin = new PublicKey(config.data.subarray(8, 40));
  if (!admin.equals(payer.publicKey)) throw new Error("signer is not the market admin");

  const start = await write.getBalance(payer.publicKey, "confirmed");
  const startSol = start / 1_000_000_000;
  let maxNew = QUESTIONS.length;
  if (startSol < 0.4) {
    maxNew = 4;
    console.error("balance under 0.4 SOL, seeding 4 markets");
  }
  let sets = 80n;
  if (startSol < maxNew * 0.12 + 0.05) sets = 40n;
  note(`balance ${startSol.toFixed(4)} SOL, sets ${sets.toString()}, cap ${maxNew}`);

  const board = await scanBoard();
  const seeded: string[] = [];
  let created = 0;
  for (const item of QUESTIONS) {
    const found = board.get(item.question);
    if (found && found.orders >= 4) {
      note(`skip ${item.question}`);
      continue;
    }
    if (!found) {
      if (created >= maxNew) break;
      const lamports = await write.getBalance(payer.publicKey, "confirmed");
      const floor = Number(sets) * 1_000_000 + 40_000_000;
      if (lamports < floor) {
        if (sets === 80n && lamports >= 40 * 1_000_000 + 40_000_000) sets = 40n;
        else {
          note("stopping, balance too low for another market");
          break;
        }
      }
    }
    const listed = found
      ? { key: new PublicKey(found.address), created: false }
      : await ensureListed(item.question, item.days);
    if (listed.created) created += 1;
    await ensureBook(listed.key, item.book, sets);
    seeded.push(item.question);
  }

  const lines = await confirmSeeded(seeded);
  for (const line of lines) {
    console.log(line.question);
    console.log(line.address);
    console.log(line.orders);
  }
  const end = await write.getBalance(payer.publicKey, "confirmed");
  note(`remaining ${(end / 1_000_000_000).toFixed(9)} SOL`);
}

main().catch((error) => {
  console.error(redact(error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
});

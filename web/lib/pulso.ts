import { sha256 } from "@noble/hashes/sha256";
import {
  ComputeBudgetProgram,
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
  type AccountMeta,
} from "@solana/web3.js";
import { fallbackBoard, fallbackMarket } from "./board-fallback";
import { createUsdcAtaIx, DEVNET_USDC_MINT, TOKEN_PROGRAM, usdcAccount } from "./usdc";

export const PROGRAM_ID = new PublicKey(
  "4XqKPyvd6Jy3nF9ovcBvRV9x32rMsnQnNg6nvSzsuq9x",
);
export const RPC_ENDPOINT =
  process.env.NEXT_PUBLIC_SOLANA_RPC ?? "https://api.devnet.solana.com";
export const SHARE_LAMPORTS = 1_000_000n;
export const SIDE_YES = 1;
export const SIDE_NO = 2;

export const connection = new Connection(RPC_ENDPOINT, {
  commitment: "confirmed",
  disableRetryOnRateLimit: true,
});

export type MarketAccount = {
  address: string;
  admin: string;
  proposal: string;
  question: string;
  closeUnix: number;
  outcome: number;
  nextOrderId: bigint;
  collateral: bigint;
};

export type ProposalAccount = {
  address: string;
  proposer: string;
  question: string;
  closeUnix: number;
  status: number;
  market: string;
};

export type OrderAccount = {
  address: string;
  market: string;
  owner: string;
  orderId: bigint;
  side: number;
  isBid: boolean;
  priceCents: number;
  sharesRemaining: bigint;
};

export type PositionAccount = {
  yesShares: bigint;
  noShares: bigint;
};

function disc(label: string): Uint8Array {
  return sha256(new TextEncoder().encode(label)).slice(0, 8);
}

const IX = {
  initConfig: disc("global:init_config"),
  propose: disc("global:propose"),
  listMarket: disc("global:list_market"),
  mintSet: disc("global:mint_set"),
  mergeSet: disc("global:merge_set"),
  placeOrder: disc("global:place_order"),
  cancelOrder: disc("global:cancel_order"),
  takeOrder: disc("global:take_order"),
  resolve: disc("global:resolve"),
  redeem: disc("global:redeem"),
  openUsdc: disc("global:open_usdc"),
  retireSolBid: disc("global:retire_sol_bid"),
};

const BOOK_MAKERS = [
  new PublicKey("4VdTuNfKbFrX1RWNVZH9rnBxvuKtjpd8p7XT91LMh3YQ"),
  new PublicKey("8Viv74WtFi2HpAU6J4UDoYaT9NNn9nMQmAMZEA2ZzG3c"),
];

const MARKET_DISC = disc("account:Market");
const PROPOSAL_DISC = disc("account:Proposal");
const ORDER_DISC = disc("account:Order");
const POSITION_DISC = disc("account:Position");

export function questionHash(question: string): Uint8Array {
  return sha256(new TextEncoder().encode(question));
}

export function configPda(): PublicKey {
  return PublicKey.findProgramAddressSync([Buffer.from("config")], PROGRAM_ID)[0];
}

export function proposalPda(proposer: PublicKey, hash: Uint8Array): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("proposal"), proposer.toBuffer(), Buffer.from(hash)],
    PROGRAM_ID,
  )[0];
}

export function marketPda(proposal: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("market"), proposal.toBuffer()],
    PROGRAM_ID,
  )[0];
}

export function vaultPda(market: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), market.toBuffer()],
    PROGRAM_ID,
  )[0];
}

export function usdcVaultPda(market: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("usdc"), market.toBuffer()],
    PROGRAM_ID,
  )[0];
}

export function cutoverPda(market: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("cutover"), market.toBuffer()],
    PROGRAM_ID,
  )[0];
}

function writable(pubkey: PublicKey, signer = false): AccountMeta {
  return { pubkey, isSigner: signer, isWritable: true };
}

function readonly(pubkey: PublicKey): AccountMeta {
  return { pubkey, isSigner: false, isWritable: false };
}

function ataIxs(payer: PublicKey, owners: PublicKey[]): TransactionInstruction[] {
  const seen = new Set<string>();
  const ixs: TransactionInstruction[] = [];
  for (const owner of owners) {
    const id = owner.toBase58();
    if (seen.has(id)) continue;
    seen.add(id);
    ixs.push(createUsdcAtaIx(payer, owner));
  }
  return ixs;
}

export type Instructions = TransactionInstruction | TransactionInstruction[];

export function asInstructions(instruction: Instructions): TransactionInstruction[] {
  return Array.isArray(instruction) ? instruction : [instruction];
}

export function positionPda(market: PublicKey, owner: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("position"), market.toBuffer(), owner.toBuffer()],
    PROGRAM_ID,
  )[0];
}

export function orderPda(market: PublicKey, owner: PublicKey, orderId: bigint): PublicKey {
  const id = Buffer.alloc(8);
  id.writeBigUInt64LE(orderId);
  return PublicKey.findProgramAddressSync(
    [Buffer.from("order"), market.toBuffer(), owner.toBuffer(), id],
    PROGRAM_ID,
  )[0];
}

function u32(value: number): Buffer {
  const buf = Buffer.alloc(4);
  buf.writeUInt32LE(value);
  return buf;
}
function u64(value: bigint): Buffer {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64LE(value);
  return buf;
}
function i64(value: bigint): Buffer {
  const buf = Buffer.alloc(8);
  buf.writeBigInt64LE(value);
  return buf;
}

function ix(keys: AccountMeta[], data: Buffer): TransactionInstruction {
  return new TransactionInstruction({ keys, programId: PROGRAM_ID, data });
}

export function initConfigIx(admin: PublicKey): TransactionInstruction {
  return ix(
    [
      { pubkey: admin, isSigner: true, isWritable: true },
      { pubkey: configPda(), isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    Buffer.from(IX.initConfig),
  );
}

export function proposeIx(
  proposer: PublicKey,
  question: string,
  closeUnix: number,
): TransactionInstruction {
  const hash = questionHash(question);
  const bytes = Buffer.from(new TextEncoder().encode(question));
  return ix(
    [
      { pubkey: proposer, isSigner: true, isWritable: true },
      { pubkey: proposalPda(proposer, hash), isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    Buffer.concat([
      Buffer.from(IX.propose),
      Buffer.from(hash),
      u32(bytes.length),
      bytes,
      i64(BigInt(closeUnix)),
    ]),
  );
}

export function listMarketIx(admin: PublicKey, proposal: PublicKey): TransactionInstruction {
  const market = marketPda(proposal);
  return ix(
    [
      writable(admin, true),
      readonly(configPda()),
      writable(proposal),
      writable(market),
      writable(vaultPda(market)),
      writable(DEVNET_USDC_MINT),
      writable(usdcVaultPda(market)),
      writable(cutoverPda(market)),
      readonly(TOKEN_PROGRAM),
      readonly(SystemProgram.programId),
    ],
    Buffer.from(IX.listMarket),
  );
}

export function openUsdcIx(admin: PublicKey, market: PublicKey): TransactionInstruction {
  return ix(
    [
      writable(admin, true),
      readonly(configPda()),
      readonly(market),
      writable(DEVNET_USDC_MINT),
      writable(usdcVaultPda(market)),
      writable(cutoverPda(market)),
      readonly(TOKEN_PROGRAM),
      readonly(SystemProgram.programId),
    ],
    Buffer.from(IX.openUsdc),
  );
}

export function retireSolBidIx(args: {
  authority: PublicKey;
  market: PublicKey;
  order: PublicKey;
  owner: PublicKey;
}): TransactionInstruction {
  return ix(
    [
      writable(args.authority, true),
      readonly(configPda()),
      writable(args.market),
      writable(vaultPda(args.market)),
      writable(args.order),
      writable(args.owner),
      readonly(cutoverPda(args.market)),
      readonly(SystemProgram.programId),
    ],
    Buffer.from(IX.retireSolBid),
  );
}

export function mintSetIx(
  trader: PublicKey,
  market: PublicKey,
  shares: bigint,
): TransactionInstruction[] {
  return [
    ...ataIxs(trader, [trader]),
    ix(
      [
        writable(trader, true),
        writable(market),
        writable(vaultPda(market)),
        writable(DEVNET_USDC_MINT),
        writable(usdcAccount(trader)),
        writable(usdcVaultPda(market)),
        readonly(TOKEN_PROGRAM),
        writable(positionPda(market, trader)),
        readonly(SystemProgram.programId),
      ],
      Buffer.concat([Buffer.from(IX.mintSet), u64(shares)]),
    ),
  ];
}

export function placeOrderIx(args: {
  owner: PublicKey;
  market: PublicKey;
  orderId: bigint;
  side: number;
  isBid: boolean;
  priceCents: number;
  shares: bigint;
}): TransactionInstruction[] {
  return [
    ...ataIxs(args.owner, [args.owner]),
    ix(
      [
        writable(args.owner, true),
        writable(args.market),
        writable(vaultPda(args.market)),
        writable(orderPda(args.market, args.owner, args.orderId)),
        writable(positionPda(args.market, args.owner)),
        writable(DEVNET_USDC_MINT),
        writable(usdcAccount(args.owner)),
        writable(usdcVaultPda(args.market)),
        readonly(TOKEN_PROGRAM),
        readonly(SystemProgram.programId),
      ],
      Buffer.concat([
        Buffer.from(IX.placeOrder),
        u64(args.orderId),
        Buffer.from([args.side, args.isBid ? 1 : 0, args.priceCents]),
        u64(args.shares),
      ]),
    ),
  ];
}

export function cancelOrderIx(
  owner: PublicKey,
  market: PublicKey,
  order: PublicKey,
): TransactionInstruction[] {
  return [
    ...ataIxs(owner, [owner]),
    ix(
      [
        writable(owner, true),
        writable(market),
        writable(vaultPda(market)),
        writable(order),
        writable(positionPda(market, owner)),
        writable(DEVNET_USDC_MINT),
        writable(usdcAccount(owner)),
        writable(usdcVaultPda(market)),
        readonly(cutoverPda(market)),
        readonly(TOKEN_PROGRAM),
        readonly(SystemProgram.programId),
      ],
      Buffer.from(IX.cancelOrder),
    ),
  ];
}

export function takeOrderIx(args: {
  taker: PublicKey;
  maker: PublicKey;
  market: PublicKey;
  order: PublicKey;
  fillShares: bigint;
}): TransactionInstruction[] {
  return [
    ...ataIxs(args.taker, [args.taker, args.maker]),
    ix(
      [
        writable(args.taker, true),
        writable(args.maker),
        writable(args.market),
        writable(vaultPda(args.market)),
        writable(args.order),
        writable(positionPda(args.market, args.taker)),
        writable(positionPda(args.market, args.maker)),
        writable(DEVNET_USDC_MINT),
        writable(usdcAccount(args.taker)),
        writable(usdcAccount(args.maker)),
        writable(usdcVaultPda(args.market)),
        readonly(cutoverPda(args.market)),
        readonly(TOKEN_PROGRAM),
        readonly(SystemProgram.programId),
      ],
      Buffer.concat([Buffer.from(IX.takeOrder), u64(args.fillShares)]),
    ),
  ];
}

export function resolveIx(
  admin: PublicKey,
  market: PublicKey,
  outcome: number,
): TransactionInstruction {
  return ix(
    [
      { pubkey: admin, isSigner: true, isWritable: false },
      { pubkey: configPda(), isSigner: false, isWritable: false },
      { pubkey: market, isSigner: false, isWritable: true },
    ],
    Buffer.concat([Buffer.from(IX.resolve), Buffer.from([outcome])]),
  );
}

export function redeemIx(owner: PublicKey, market: PublicKey): TransactionInstruction[] {
  return [
    ...ataIxs(owner, [owner]),
    ix(
      [
        writable(owner, true),
        writable(market),
        writable(vaultPda(market)),
        writable(positionPda(market, owner)),
        writable(DEVNET_USDC_MINT),
        writable(usdcAccount(owner)),
        writable(usdcVaultPda(market)),
        readonly(TOKEN_PROGRAM),
        readonly(SystemProgram.programId),
      ],
      Buffer.from(IX.redeem),
    ),
  ];
}

function tradeFailure(logs: string[]): Error {
  const text = logs.join("\n");
  if (/Bid was locked in SOL|LegacyBid/i.test(text)) {
    return new Error("Esa compra sigue en SOL viejo. Ya no se puede tomar.");
  }
  if (/insufficient funds|insufficient lamports/i.test(text)) {
    return new Error("No hay USDC suficiente para esta orden.");
  }
  if (/Not enough shares|NotEnoughShares/i.test(text)) {
    return new Error("No tienes contratos de ese lado para vender.");
  }
  if (/SelfTrade|own order/i.test(text)) {
    return new Error("No puedes tomar tu propia orden.");
  }
  if (/AccountNotInitialized|account not found|Invalid account/i.test(text)) {
    return new Error("La orden ya no está en el libro.");
  }
  return new Error("No se pudo completar la orden.");
}

async function assertUsdcTransfer(
  payer: PublicKey,
  instructions: TransactionInstruction[],
  blockhash: string,
): Promise<void> {
  const message = new TransactionMessage({
    payerKey: payer,
    recentBlockhash: blockhash,
    instructions,
  }).compileToV0Message();
  try {
    const simulated = await withBackoff(() =>
      connection.simulateTransaction(new VersionedTransaction(message), {
        sigVerify: false,
        replaceRecentBlockhash: true,
      }),
    );
    if (simulated.value.err) throw tradeFailure(simulated.value.logs ?? []);
  } catch (error) {
    const text = error instanceof Error ? error.message : "";
    if (isRateLimited(error) || text === SATURATED || text === READ_FAILED) return;
    throw error;
  }
}

export async function sendIx(
  wallet: {
    publicKey: PublicKey | null;
    sendTransaction: (tx: Transaction, connection: Connection) => Promise<string>;
  },
  instruction: Instructions,
): Promise<string> {
  try {
    if (!wallet.publicKey) throw new Error("Conecta una wallet en devnet.");
    const { blockhash, lastValidBlockHeight } =
      await connection.getLatestBlockhash("confirmed");
    const instructions = [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
      ...asInstructions(instruction),
    ];
    await assertUsdcTransfer(wallet.publicKey, instructions, blockhash);
    const tx = new Transaction({
      feePayer: wallet.publicKey,
      blockhash,
      lastValidBlockHeight,
    }).add(...instructions);
    const signature = await wallet.sendTransaction(tx, connection);
    await connection.confirmTransaction(
      { signature, blockhash, lastValidBlockHeight },
      "confirmed",
    );
    return signature;
  } catch (error) {
    return rethrowRpc(error);
  }
}

export async function sendKeypair(
  payer: { publicKey: PublicKey; secretKey: Uint8Array },
  instruction: Instructions,
): Promise<string> {
  try {
    const { Keypair } = await import("@solana/web3.js");
    const signer = Keypair.fromSecretKey(payer.secretKey);
    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
    const instructions = [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
      ...asInstructions(instruction),
    ];
    await assertUsdcTransfer(signer.publicKey, instructions, blockhash);
    const tx = new Transaction({ feePayer: signer.publicKey, blockhash, lastValidBlockHeight }).add(
      ...instructions,
    );
    tx.sign(signer);
    const signature = await connection.sendRawTransaction(tx.serialize());
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const status = await connection.getSignatureStatuses([signature]);
      const value = status.value[0];
      if (value?.err) throw new Error("La transacción falló en devnet.");
      if (value?.confirmationStatus === "confirmed" || value?.confirmationStatus === "finalized") {
        return signature;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    throw new Error("La transacción no confirmó a tiempo.");
  } catch (error) {
    return rethrowRpc(error);
  }
}

function view(data: Uint8Array): DataView {
  return new DataView(data.buffer, data.byteOffset, data.byteLength);
}
function readU64(data: Uint8Array, offset: number): bigint {
  return view(data).getBigUint64(offset, true);
}
function readI64(data: Uint8Array, offset: number): bigint {
  return view(data).getBigInt64(offset, true);
}
function readPubkey(data: Uint8Array, offset: number): string {
  return new PublicKey(data.subarray(offset, offset + 32)).toBase58();
}
function readString(data: Uint8Array, offset: number): { value: string; next: number } {
  const len = view(data).getUint32(offset, true);
  const start = offset + 4;
  return {
    value: new TextDecoder().decode(data.subarray(start, start + len)),
    next: start + len,
  };
}

export function decodeMarket(address: PublicKey, data: Uint8Array): MarketAccount {
  let offset = 8;
  const admin = readPubkey(data, offset);
  offset += 32;
  const proposal = readPubkey(data, offset);
  offset += 32;
  offset += 32;
  const question = readString(data, offset);
  offset = question.next;
  const closeUnix = Number(readI64(data, offset));
  offset += 8;
  const outcome = data[offset] ?? 0;
  offset += 1 + 1 + 1 + 8;
  const collateral = readU64(data, offset);
  offset += 8 + 8 + 8;
  const nextOrderId = readU64(data, offset);
  return {
    address: address.toBase58(),
    admin,
    proposal,
    question: question.value,
    closeUnix,
    outcome,
    collateral,
    nextOrderId,
  };
}

export function decodeProposal(address: PublicKey, data: Uint8Array): ProposalAccount {
  let offset = 8;
  const proposer = readPubkey(data, offset);
  offset += 32 + 32;
  const question = readString(data, offset);
  offset = question.next;
  const closeUnix = Number(readI64(data, offset));
  offset += 8;
  const status = data[offset] ?? 0;
  offset += 1;
  const market = readPubkey(data, offset);
  return {
    address: address.toBase58(),
    proposer,
    question: question.value,
    closeUnix,
    status,
    market,
  };
}

export function decodeOrder(address: PublicKey, data: Uint8Array): OrderAccount {
  let offset = 8;
  const market = readPubkey(data, offset);
  offset += 32;
  const owner = readPubkey(data, offset);
  offset += 32;
  const orderId = readU64(data, offset);
  offset += 8;
  const side = data[offset] ?? 0;
  const isBid = data[offset + 1] === 1;
  const priceCents = data[offset + 2] ?? 0;
  offset += 3 + 8;
  const sharesRemaining = readU64(data, offset);
  return {
    address: address.toBase58(),
    market,
    owner,
    orderId,
    side,
    isBid,
    priceCents,
    sharesRemaining,
  };
}

// Public devnet 429s if each view calls getProgramAccounts on its own timer.
const READ_INTERVAL_MS = 12_000;
const SATURATED = "Devnet está saturado. Reintentando.";
const READ_FAILED = "No se pudo leer devnet.";

type BoardSnapshot = {
  markets: MarketAccount[];
  proposals: ProposalAccount[];
  orders: OrderAccount[];
};

let boardSnapshot: BoardSnapshot | null = null;
let boardInflight: Promise<BoardSnapshot> | null = null;
let lastBoardReadAt = 0;
let usingFallback = false;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRateLimited(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as { message?: unknown; code?: unknown; status?: unknown };
  if (record.code === 429 || record.status === 429) return true;
  const message = typeof record.message === "string" ? record.message : "";
  return /\b429\b/.test(message) || /rate limit/i.test(message) || /too many requests/i.test(message);
}

function publicReadError(error: unknown): Error {
  return new Error(isRateLimited(error) ? SATURATED : READ_FAILED);
}

function rethrowRpc(error: unknown): never {
  if (error instanceof Error && (error.message === SATURATED || error.message === "Conecta una wallet en devnet." || error.message === "La transacción no confirmó a tiempo." || error.message === "La transacción falló en devnet.")) {
    throw error;
  }
  if (isRateLimited(error)) throw new Error(SATURATED);
  const message = error instanceof Error ? error.message : "";
  if (/"jsonrpc"/i.test(message) || /\b429\b/.test(message)) throw new Error(READ_FAILED);
  if (error instanceof Error) throw error;
  throw new Error("No se pudo completar.");
}

async function withBackoff<T>(run: () => Promise<T>): Promise<T> {
  let last: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      last = error;
      if (attempt >= 2 || !isRateLimited(error)) break;
      await sleep(attempt === 0 ? 800 : 2_000);
    }
  }
  throw publicReadError(last);
}

function hasDisc(data: Uint8Array, discriminator: Uint8Array): boolean {
  return data.length >= 8 && discriminator.every((byte, index) => data[index] === byte);
}

async function readBoard(): Promise<BoardSnapshot> {
  const rows = await connection.getProgramAccounts(PROGRAM_ID);
  const markets: MarketAccount[] = [];
  const proposals: ProposalAccount[] = [];
  const orders: OrderAccount[] = [];
  for (const row of rows) {
    const data = row.account.data;
    if (hasDisc(data, MARKET_DISC)) {
      const market = decodeMarket(row.pubkey, data);
      if (market.question.length >= 8 && market.closeUnix > 1_700_000_000) markets.push(market);
    } else if (hasDisc(data, PROPOSAL_DISC)) {
      proposals.push(decodeProposal(row.pubkey, data));
    } else if (hasDisc(data, ORDER_DISC)) {
      const order = decodeOrder(row.pubkey, data);
      if (order.sharesRemaining > 0n) orders.push(order);
    }
  }
  markets.sort((a, b) => a.closeUnix - b.closeUnix);
  proposals.sort((a, b) => b.closeUnix - a.closeUnix);
  return { markets, proposals, orders };
}

function adoptFallback(): BoardSnapshot {
  const next = fallbackBoard();
  boardSnapshot = next;
  usingFallback = true;
  return next;
}

async function pullBoard(): Promise<BoardSnapshot> {
  try {
    const next = await withBackoff(readBoard);
    if (next.markets.length > 0) {
      boardSnapshot = next;
      usingFallback = false;
      return next;
    }
  } catch {
    // HTTP 429 arrives as a JSON-RPC body. That is not a board.
  } finally {
    lastBoardReadAt = Date.now();
    boardInflight = null;
  }
  if (boardSnapshot && !usingFallback) return boardSnapshot;
  return adoptFallback();
}

function loadSnapshot(): Promise<BoardSnapshot> {
  if (boardInflight) return boardInflight;
  const cooling = lastBoardReadAt > 0 && Date.now() - lastBoardReadAt < READ_INTERVAL_MS;
  if (cooling && boardSnapshot) return Promise.resolve(boardSnapshot);
  boardInflight = pullBoard();
  return boardInflight;
}

export async function loadBoard(): Promise<{
  markets: MarketAccount[];
  proposals: ProposalAccount[];
  orders: OrderAccount[];
}> {
  const board = await loadSnapshot();
  return {
    markets: board.markets.slice(),
    proposals: board.proposals.slice(),
    orders: board.orders.slice(),
  };
}

async function readAccount(pubkey: PublicKey) {
  return withBackoff(() => connection.getAccountInfo(pubkey));
}

export async function fetchAdmin(): Promise<string | null> {
  try {
    const info = await readAccount(configPda());
    if (!info) return null;
    return readPubkey(info.data, 8);
  } catch {
    return null;
  }
}

export async function fetchMarkets(): Promise<MarketAccount[]> {
  return (await loadSnapshot()).markets.slice();
}

export async function fetchProposals(): Promise<ProposalAccount[]> {
  return (await loadSnapshot()).proposals.slice();
}

const ORDER_SIZE = 108;
const POSITION_SIZE = 89;

export async function fetchOwnerOrders(owner: PublicKey): Promise<OrderAccount[]> {
  const rows = await withBackoff(() =>
    connection.getProgramAccounts(PROGRAM_ID, {
      filters: [
        { dataSize: ORDER_SIZE },
        { memcmp: { offset: 40, bytes: owner.toBase58() } },
      ],
    }),
  );
  const orders: OrderAccount[] = [];
  for (const row of rows) {
    const data = row.account.data;
    if (!hasDisc(data, ORDER_DISC)) continue;
    const order = decodeOrder(row.pubkey, data);
    if (order.sharesRemaining > 0n) orders.push(order);
  }
  return orders;
}

export async function fetchOwnerPositions(
  owner: PublicKey,
): Promise<(PositionAccount & { market: string })[]> {
  const rows = await withBackoff(() =>
    connection.getProgramAccounts(PROGRAM_ID, {
      filters: [
        { dataSize: POSITION_SIZE },
        { memcmp: { offset: 40, bytes: owner.toBase58() } },
      ],
    }),
  );
  const positions: (PositionAccount & { market: string })[] = [];
  for (const row of rows) {
    const data = row.account.data;
    if (!hasDisc(data, POSITION_DISC)) continue;
    const yesShares = readU64(data, 8 + 32 + 32);
    const noShares = readU64(data, 8 + 32 + 32 + 8);
    if (yesShares === 0n && noShares === 0n) continue;
    positions.push({
      market: readPubkey(data, 8),
      yesShares,
      noShares,
    });
  }
  return positions;
}

function syncMarketBoard(market: string, orders: OrderAccount[]): void {
  if (!boardSnapshot || usingFallback) return;
  boardSnapshot = {
    ...boardSnapshot,
    orders: [
      ...boardSnapshot.orders.filter((order) => order.market !== market),
      ...orders,
    ],
  };
}

export function invalidateBoard(): void {
  lastBoardReadAt = 0;
}

async function readMarketOrders(market: string): Promise<OrderAccount[]> {
  const rows = await withBackoff(() =>
    connection.getProgramAccounts(PROGRAM_ID, {
      filters: [
        { dataSize: ORDER_SIZE },
        { memcmp: { offset: 8, bytes: market } },
      ],
    }),
  );
  const orders: OrderAccount[] = [];
  for (const row of rows) {
    const data = row.account.data;
    if (!hasDisc(data, ORDER_DISC)) continue;
    const order = decodeOrder(row.pubkey, data);
    if (order.sharesRemaining > 0n && order.market === market) orders.push(order);
  }
  return orders;
}

async function scanOrders(market: string, extraOwner?: PublicKey | null): Promise<OrderAccount[]> {
  const key = new PublicKey(market);
  const info = await withBackoff(() => connection.getAccountInfo(key));
  if (!info || !info.owner.equals(PROGRAM_ID)) return [];
  const decoded = decodeMarket(key, info.data);
  const owners = BOOK_MAKERS.filter((owner, index, all) => all.findIndex((item) => item.equals(owner)) === index);
  if (boardSnapshot && !usingFallback) {
    for (const order of boardSnapshot.orders) {
      if (order.market !== market) continue;
      const owner = new PublicKey(order.owner);
      if (!owners.some((item) => item.equals(owner))) owners.push(owner);
    }
  }
  if (extraOwner && !owners.some((owner) => owner.equals(extraOwner))) owners.push(extraOwner);
  const startId = decoded.nextOrderId > 64n ? decoded.nextOrderId - 64n : 0n;
  const pubs: PublicKey[] = [];
  for (const owner of owners) {
    for (let id = startId; id < decoded.nextOrderId; id += 1n) pubs.push(orderPda(key, owner, id));
  }
  const orders: OrderAccount[] = [];
  for (let offset = 0; offset < pubs.length; offset += 100) {
    const chunk = pubs.slice(offset, offset + 100);
    const rows = await withBackoff(() => connection.getMultipleAccountsInfo(chunk));
    rows.forEach((row, index) => {
      if (!row || !hasDisc(row.data, ORDER_DISC)) return;
      const order = decodeOrder(chunk[index], row.data);
      if (order.sharesRemaining > 0n && order.market === market) orders.push(order);
    });
  }
  return orders;
}

export async function fetchOrders(market: string, extraOwner?: PublicKey | null): Promise<OrderAccount[]> {
  const board = await loadSnapshot();
  if (!usingFallback) {
    const live = board.orders.filter((order) => order.market === market);
    if (live.length > 0 || board.markets.some((item) => item.address === market)) return live;
  }
  try {
    return await readBook(market, extraOwner);
  } catch {
    return [];
  }
}

/** Orders for the open market. Queries all market order accounts directly, falling back to PDA scanning if rate-limited. */
export async function readBook(market: string, extraOwner?: PublicKey | null): Promise<OrderAccount[]> {
  try {
    const live = await readMarketOrders(market);
    syncMarketBoard(market, live);
    return live;
  } catch {
    const scanned = await scanOrders(market, extraOwner);
    const cached =
      boardSnapshot && !usingFallback ? boardSnapshot.orders.filter((order) => order.market === market) : [];
    const known = new Set(BOOK_MAKERS.map((owner) => owner.toBase58()));
    if (extraOwner) known.add(extraOwner.toBase58());
    const merged = new Map<string, OrderAccount>();
    for (const order of cached) {
      if (!known.has(order.owner)) merged.set(order.address, order);
    }
    for (const order of scanned) merged.set(order.address, order);
    const next = [...merged.values()];
    syncMarketBoard(market, next);
    return next;
  }
}

export async function fetchOrder(address: PublicKey): Promise<OrderAccount | null> {
  try {
    const info = await readAccount(address);
    if (!info || !info.owner.equals(PROGRAM_ID) || !hasDisc(info.data, ORDER_DISC)) return null;
    const order = decodeOrder(address, info.data);
    return order.sharesRemaining > 0n ? order : null;
  } catch {
    return null;
  }
}

export async function fetchLiveMarket(address: string): Promise<MarketAccount | null> {
  try {
    const key = new PublicKey(address);
    const info = await readAccount(key);
    if (info && info.owner.equals(PROGRAM_ID)) return decodeMarket(key, info.data);
  } catch {
    // Caller falls back to the currently loaded live market state instead of static fallback.
  }
  return null;
}

export async function fetchMarket(address: string): Promise<MarketAccount | null> {
  const live = await fetchLiveMarket(address);
  if (live) return live;
  if (!usingFallback) {
    const cached = boardSnapshot?.markets.find((market) => market.address === address);
    if (cached) return { ...cached };
  }
  return fallbackMarket(address);
}

export function watchOrders(
  market: string,
  onOrders: (orders: OrderAccount[]) => void,
  extraOwner?: PublicKey | null,
): () => void {
  let stopped = false;
  let inflight = false;
  const pull = () => {
    if (stopped || inflight) return;
    inflight = true;
    readBook(market, extraOwner)
      .then((orders) => {
        if (!stopped) onOrders(orders);
      })
      .catch(() => undefined)
      .finally(() => {
        inflight = false;
      });
  };
  pull();
  const timer = setInterval(pull, 8_000);
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}

export async function fetchPosition(
  market: string,
  owner: PublicKey,
): Promise<PositionAccount | null> {
  const info = await readAccount(positionPda(new PublicKey(market), owner));
  if (!info) return null;
  return {
    yesShares: readU64(info.data, 8 + 32 + 32),
    noShares: readU64(info.data, 8 + 32 + 32 + 8),
  };
}

export function quoteLamports(shares: bigint, priceCents: number): bigint {
  return (shares * SHARE_LAMPORTS * BigInt(priceCents)) / 100n;
}

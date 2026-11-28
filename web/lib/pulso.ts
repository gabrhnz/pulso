import { sha256 } from "@noble/hashes/sha256";
import {
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  type AccountMeta,
} from "@solana/web3.js";
import bs58 from "bs58";

export const PROGRAM_ID = new PublicKey(
  "4XqKPyvd6Jy3nF9ovcBvRV9x32rMsnQnNg6nvSzsuq9x",
);
export const RPC_ENDPOINT =
  process.env.NEXT_PUBLIC_SOLANA_RPC ?? "https://api.devnet.solana.com";
export const SHARE_LAMPORTS = 1_000_000n;
export const SIDE_YES = 1;
export const SIDE_NO = 2;

export const connection = new Connection(RPC_ENDPOINT, "confirmed");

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
};

const MARKET_DISC = disc("account:Market");
const PROPOSAL_DISC = disc("account:Proposal");
const ORDER_DISC = disc("account:Order");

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
      { pubkey: admin, isSigner: true, isWritable: true },
      { pubkey: configPda(), isSigner: false, isWritable: false },
      { pubkey: proposal, isSigner: false, isWritable: true },
      { pubkey: market, isSigner: false, isWritable: true },
      { pubkey: vaultPda(market), isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    Buffer.from(IX.listMarket),
  );
}

export function mintSetIx(
  trader: PublicKey,
  market: PublicKey,
  shares: bigint,
): TransactionInstruction {
  return ix(
    [
      { pubkey: trader, isSigner: true, isWritable: true },
      { pubkey: market, isSigner: false, isWritable: true },
      { pubkey: vaultPda(market), isSigner: false, isWritable: true },
      { pubkey: positionPda(market, trader), isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    Buffer.concat([Buffer.from(IX.mintSet), u64(shares)]),
  );
}

export function placeOrderIx(args: {
  owner: PublicKey;
  market: PublicKey;
  orderId: bigint;
  side: number;
  isBid: boolean;
  priceCents: number;
  shares: bigint;
}): TransactionInstruction {
  return ix(
    [
      { pubkey: args.owner, isSigner: true, isWritable: true },
      { pubkey: args.market, isSigner: false, isWritable: true },
      { pubkey: vaultPda(args.market), isSigner: false, isWritable: true },
      {
        pubkey: orderPda(args.market, args.owner, args.orderId),
        isSigner: false,
        isWritable: true,
      },
      { pubkey: positionPda(args.market, args.owner), isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    Buffer.concat([
      Buffer.from(IX.placeOrder),
      u64(args.orderId),
      Buffer.from([args.side, args.isBid ? 1 : 0, args.priceCents]),
      u64(args.shares),
    ]),
  );
}

export function cancelOrderIx(
  owner: PublicKey,
  market: PublicKey,
  order: PublicKey,
): TransactionInstruction {
  return ix(
    [
      { pubkey: owner, isSigner: true, isWritable: true },
      { pubkey: market, isSigner: false, isWritable: true },
      { pubkey: vaultPda(market), isSigner: false, isWritable: true },
      { pubkey: order, isSigner: false, isWritable: true },
      { pubkey: positionPda(market, owner), isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    Buffer.from(IX.cancelOrder),
  );
}

export function takeOrderIx(args: {
  taker: PublicKey;
  maker: PublicKey;
  market: PublicKey;
  order: PublicKey;
  fillShares: bigint;
}): TransactionInstruction {
  return ix(
    [
      { pubkey: args.taker, isSigner: true, isWritable: true },
      { pubkey: args.maker, isSigner: false, isWritable: true },
      { pubkey: args.market, isSigner: false, isWritable: true },
      { pubkey: vaultPda(args.market), isSigner: false, isWritable: true },
      { pubkey: args.order, isSigner: false, isWritable: true },
      { pubkey: positionPda(args.market, args.taker), isSigner: false, isWritable: true },
      { pubkey: positionPda(args.market, args.maker), isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    Buffer.concat([Buffer.from(IX.takeOrder), u64(args.fillShares)]),
  );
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

export function redeemIx(owner: PublicKey, market: PublicKey): TransactionInstruction {
  return ix(
    [
      { pubkey: owner, isSigner: true, isWritable: true },
      { pubkey: market, isSigner: false, isWritable: true },
      { pubkey: vaultPda(market), isSigner: false, isWritable: true },
      { pubkey: positionPda(market, owner), isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    Buffer.from(IX.redeem),
  );
}

export async function sendIx(
  wallet: {
    publicKey: PublicKey | null;
    sendTransaction: (tx: Transaction, connection: Connection) => Promise<string>;
  },
  instruction: TransactionInstruction,
): Promise<string> {
  if (!wallet.publicKey) throw new Error("Conecta una wallet en devnet.");
  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash("confirmed");
  const tx = new Transaction({
    feePayer: wallet.publicKey,
    blockhash,
    lastValidBlockHeight,
  }).add(instruction);
  const signature = await wallet.sendTransaction(tx, connection);
  await connection.confirmTransaction(
    { signature, blockhash, lastValidBlockHeight },
    "confirmed",
  );
  return signature;
}

export async function sendKeypair(
  payer: { publicKey: PublicKey; secretKey: Uint8Array },
  instruction: TransactionInstruction,
): Promise<string> {
  const { Keypair } = await import("@solana/web3.js");
  const signer = Keypair.fromSecretKey(payer.secretKey);
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: signer.publicKey, blockhash, lastValidBlockHeight }).add(instruction);
  tx.sign(signer);
  const signature = await connection.sendRawTransaction(tx.serialize());
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const status = await connection.getSignatureStatuses([signature]);
    const value = status.value[0];
    if (value?.err) throw new Error(JSON.stringify(value.err));
    if (value?.confirmationStatus === "confirmed" || value?.confirmationStatus === "finalized") {
      return signature;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("La transacción no confirmó a tiempo.");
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

async function accountsOf(discriminator: Uint8Array, extra: { memcmp: { offset: number; bytes: string } }[] = []) {
  return connection.getProgramAccounts(PROGRAM_ID, {
    filters: [{ memcmp: { offset: 0, bytes: bs58.encode(discriminator) } }, ...extra],
  });
}

export async function fetchAdmin(): Promise<string | null> {
  const info = await connection.getAccountInfo(configPda());
  if (!info) return null;
  return readPubkey(info.data, 8);
}

export async function fetchMarkets(): Promise<MarketAccount[]> {
  const rows = await accountsOf(MARKET_DISC);
  return rows
    .map((row) => decodeMarket(row.pubkey, row.account.data))
    .filter((market) => market.question.length >= 8 && market.closeUnix > 1_700_000_000)
    .sort((a, b) => a.closeUnix - b.closeUnix);
}

export async function fetchProposals(): Promise<ProposalAccount[]> {
  const rows = await accountsOf(PROPOSAL_DISC);
  return rows
    .map((row) => decodeProposal(row.pubkey, row.account.data))
    .sort((a, b) => b.closeUnix - a.closeUnix);
}

export async function fetchMarket(address: string): Promise<MarketAccount | null> {
  const key = new PublicKey(address);
  const info = await connection.getAccountInfo(key);
  if (!info || !info.owner.equals(PROGRAM_ID)) return null;
  return decodeMarket(key, info.data);
}

export function watchOrders(market: string, onOrders: (orders: OrderAccount[]) => void): () => void {
  let stopped = false;
  const pull = () => {
    if (stopped) return;
    fetchOrders(market).then((orders) => {
      if (!stopped) onOrders(orders);
    }).catch(() => undefined);
  };
  pull();
  const timer = setInterval(pull, 3000);
  let subscription = 0;
  try {
    subscription = connection.onProgramAccountChange(
      PROGRAM_ID,
      pull,
      "confirmed",
      [
        { memcmp: { offset: 0, bytes: bs58.encode(ORDER_DISC) } },
        { memcmp: { offset: 8, bytes: market } },
      ],
    );
  } catch {
    subscription = 0;
  }
  return () => {
    stopped = true;
    clearInterval(timer);
    if (subscription) connection.removeProgramAccountChangeListener(subscription);
  };
}

export async function fetchOrders(market: string): Promise<OrderAccount[]> {
  const rows = await accountsOf(ORDER_DISC, [
    { memcmp: { offset: 8, bytes: market } },
  ]);
  return rows
    .map((row) => decodeOrder(row.pubkey, row.account.data))
    .filter((order) => order.sharesRemaining > 0n);
}

export async function fetchPosition(
  market: string,
  owner: PublicKey,
): Promise<PositionAccount | null> {
  const info = await connection.getAccountInfo(positionPda(new PublicKey(market), owner));
  if (!info) return null;
  return {
    yesShares: readU64(info.data, 8 + 32 + 32),
    noShares: readU64(info.data, 8 + 32 + 32 + 8),
  };
}

export function quoteLamports(shares: bigint, priceCents: number): bigint {
  return (shares * SHARE_LAMPORTS * BigInt(priceCents)) / 100n;
}

import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex } from "@noble/hashes/utils";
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

export const SIDE_YES = 1;
export const SIDE_NO = 2;
export const OUTCOME_NONE = 0;
export const OUTCOME_YES = 1;
export const OUTCOME_NO = 2;
export const OUTCOME_REFUND = 3;
export const MIN_BET_LAMPORTS = 1_000_000n;

export const connection = new Connection(RPC_ENDPOINT, "confirmed");

export type MarketAccount = {
  address: string;
  creator: string;
  question: string;
  yesPool: bigint;
  noPool: bigint;
  yesShares: bigint;
  noShares: bigint;
  closeUnix: number;
  outcome: number;
};

export type PositionAccount = {
  yesShares: bigint;
  noShares: bigint;
  yesStake: bigint;
  noStake: bigint;
  claimed: boolean;
};

function disc(label: string): Uint8Array {
  return sha256(new TextEncoder().encode(label)).slice(0, 8);
}

const IX_CREATE = disc("global:create_market");
const IX_BET = disc("global:bet");
const IX_RESOLVE = disc("global:resolve");
const IX_CLAIM = disc("global:claim");
const ACCOUNT_MARKET = disc("account:Market");

export function questionHash(question: string): Uint8Array {
  return sha256(new TextEncoder().encode(question));
}

export function marketPda(creator: PublicKey, hash: Uint8Array): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("market"), creator.toBuffer(), Buffer.from(hash)],
    PROGRAM_ID,
  )[0];
}

export function vaultPda(market: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), market.toBuffer()],
    PROGRAM_ID,
  )[0];
}

export function positionPda(market: PublicKey, bettor: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("position"), market.toBuffer(), bettor.toBuffer()],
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

function ix(
  keys: AccountMeta[],
  data: Buffer,
): TransactionInstruction {
  return new TransactionInstruction({ keys, programId: PROGRAM_ID, data });
}

export function createMarketIx(
  creator: PublicKey,
  question: string,
  closeUnix: number,
): TransactionInstruction {
  const hash = questionHash(question);
  const market = marketPda(creator, hash);
  const questionBytes = Buffer.from(new TextEncoder().encode(question));
  const data = Buffer.concat([
    Buffer.from(IX_CREATE),
    Buffer.from(hash),
    u32(questionBytes.length),
    questionBytes,
    i64(BigInt(closeUnix)),
  ]);
  return ix(
    [
      { pubkey: creator, isSigner: true, isWritable: true },
      { pubkey: market, isSigner: false, isWritable: true },
      { pubkey: vaultPda(market), isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  );
}

export function betIx(
  bettor: PublicKey,
  market: PublicKey,
  creator: PublicKey,
  hash: Uint8Array,
  side: number,
  lamports: bigint,
): TransactionInstruction {
  const derived = marketPda(creator, hash);
  if (!derived.equals(market)) {
    throw new Error("El mercado no coincide con el creador y la pregunta.");
  }
  const data = Buffer.concat([
    Buffer.from(IX_BET),
    Buffer.from([side]),
    u64(lamports),
  ]);
  return ix(
    [
      { pubkey: bettor, isSigner: true, isWritable: true },
      { pubkey: market, isSigner: false, isWritable: true },
      { pubkey: vaultPda(market), isSigner: false, isWritable: true },
      { pubkey: positionPda(market, bettor), isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  );
}

export function resolveIx(
  creator: PublicKey,
  market: PublicKey,
  outcome: number,
): TransactionInstruction {
  return ix(
    [
      { pubkey: creator, isSigner: true, isWritable: false },
      { pubkey: market, isSigner: false, isWritable: true },
    ],
    Buffer.concat([Buffer.from(IX_RESOLVE), Buffer.from([outcome])]),
  );
}

export function claimIx(
  bettor: PublicKey,
  market: PublicKey,
): TransactionInstruction {
  return ix(
    [
      { pubkey: bettor, isSigner: true, isWritable: true },
      { pubkey: market, isSigner: false, isWritable: false },
      { pubkey: vaultPda(market), isSigner: false, isWritable: true },
      { pubkey: positionPda(market, bettor), isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    Buffer.from(IX_CLAIM),
  );
}

export async function sendIx(
  wallet: {
    publicKey: PublicKey | null;
    sendTransaction: (
      tx: Transaction,
      connection: Connection,
    ) => Promise<string>;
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

function readU64(data: Uint8Array, offset: number): bigint {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return view.getBigUint64(offset, true);
}

function readI64(data: Uint8Array, offset: number): bigint {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return view.getBigInt64(offset, true);
}

export function decodeMarket(address: PublicKey, data: Uint8Array): MarketAccount {
  let offset = 8;
  const creator = new PublicKey(data.subarray(offset, offset + 32)).toBase58();
  offset += 32;
  offset += 32;
  const qlen = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(
    offset,
    true,
  );
  offset += 4;
  const question = new TextDecoder().decode(data.subarray(offset, offset + qlen));
  offset += qlen;
  const yesPool = readU64(data, offset);
  offset += 8;
  const noPool = readU64(data, offset);
  offset += 8;
  const yesShares = readU64(data, offset);
  offset += 8;
  const noShares = readU64(data, offset);
  offset += 8;
  const closeUnix = Number(readI64(data, offset));
  offset += 8;
  const outcome = data[offset] ?? 0;
  return {
    address: address.toBase58(),
    creator,
    question,
    yesPool,
    noPool,
    yesShares,
    noShares,
    closeUnix,
    outcome,
  };
}

export async function fetchMarkets(): Promise<MarketAccount[]> {
  const accounts = await connection.getProgramAccounts(PROGRAM_ID, {
    filters: [
      { memcmp: { offset: 0, bytes: bs58.encode(ACCOUNT_MARKET) } },
    ],
  });
  return accounts
    .map((account) => decodeMarket(account.pubkey, account.account.data))
    .sort((a, b) => b.closeUnix - a.closeUnix);
}

export async function fetchMarket(address: string): Promise<MarketAccount | null> {
  const key = new PublicKey(address);
  const info = await connection.getAccountInfo(key);
  if (!info || !info.owner.equals(PROGRAM_ID)) return null;
  return decodeMarket(key, info.data);
}

export async function fetchPosition(
  market: string,
  bettor: PublicKey,
): Promise<PositionAccount | null> {
  const key = positionPda(new PublicKey(market), bettor);
  const info = await connection.getAccountInfo(key);
  if (!info) return null;
  let offset = 8 + 32 + 32;
  const yesShares = readU64(info.data, offset);
  offset += 8;
  const noShares = readU64(info.data, offset);
  offset += 8;
  const yesStake = readU64(info.data, offset);
  offset += 8;
  const noStake = readU64(info.data, offset);
  offset += 8;
  const claimed = info.data[offset] === 1;
  return { yesShares, noShares, yesStake, noStake, claimed };
}

export function impliedYes(market: MarketAccount): number {
  const total = market.yesPool + market.noPool;
  if (total === 0n) return 0.5;
  return Number(market.yesPool) / Number(total);
}

export function previewPayout(
  market: MarketAccount,
  side: number,
  lamports: bigint,
): bigint {
  const pool = side === SIDE_YES ? market.yesPool : market.noPool;
  const shares = side === SIDE_YES ? market.yesShares : market.noShares;
  const minted = shares === 0n ? lamports : (lamports * shares) / pool;
  if (minted === 0n) return 0n;
  const pot = market.yesPool + market.noPool + lamports;
  return (minted * pot) / (shares + minted);
}

export function hashHex(question: string): string {
  return bytesToHex(questionHash(question));
}

import { Connection, PublicKey } from "@solana/web3.js";
import { connection as defaultConnection } from "@/lib/pulso";

export const DEVNET_USDC_MINT = new PublicKey("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");
const TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ATA_PROGRAM = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

export function usdcAccount(owner: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [owner.toBuffer(), TOKEN_PROGRAM.toBuffer(), DEVNET_USDC_MINT.toBuffer()],
    ATA_PROGRAM,
  )[0];
}

export async function readUsdcBalance(owner: PublicKey, rpc: Connection = defaultConnection): Promise<bigint> {
  const info = await rpc.getAccountInfo(usdcAccount(owner));
  if (!info || info.data.length < 72) return 0n;
  const view = new DataView(info.data.buffer, info.data.byteOffset, info.data.byteLength);
  return view.getBigUint64(64, true);
}

export function formatUsdc(amount: bigint): string {
  const negative = amount < 0n;
  const value = negative ? -amount : amount;
  const whole = value / 1_000_000n;
  const frac = (value % 1_000_000n).toString().padStart(6, "0").slice(0, 2);
  return `${negative ? "-" : ""}${whole.toLocaleString("es")}.${frac}`;
}

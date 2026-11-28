import { sha256 } from "@noble/hashes/sha256";
import { PublicKey } from "@solana/web3.js";
import type { MarketAccount, OrderAccount, ProposalAccount } from "./pulso";

const ADMIN = "4VdTuNfKbFrX1RWNVZH9rnBxvuKtjpd8p7XT91LMh3YQ";
const PROPOSAL = "ARr16F2AsAUXGGDEpiQNSdPN97UkgAEAGi9ixE87BZXZ";
const MAKER = "F9sqSdXdC5xgnhyiqYPBN3rcpg7kk1DaXyXsHE64qQvY";

// 2026-11-28 00:00:00 UTC, plus seven days.
const CLOSE_UNIX = Math.floor(Date.UTC(2026, 10, 28) / 1000) + 7 * 24 * 60 * 60;

type Level = { side: 1 | 2; isBid: boolean; priceCents: number; shares: number };

const BOOKS: {
  address: string;
  question: string;
  book: [Level, Level, Level, Level];
}[] = [
  {
    address: "8o5Qkt2NecM9zKVuEqJM4FAxGZ3k2wdeYfYMhwrMvpci",
    question: "¿Feijóo será el próximo presidente del Gobierno de España?",
    book: [
      { side: 1, isBid: true, priceCents: 41, shares: 12 },
      { side: 1, isBid: false, priceCents: 56, shares: 14 },
      { side: 2, isBid: true, priceCents: 40, shares: 11 },
      { side: 2, isBid: false, priceCents: 55, shares: 13 },
    ],
  },
  {
    address: "HpV1GZDnJooMB84JbwHUhCTD6VkvriF1saga3bG1kfhA",
    question: "¿BTC cierra esta semana por encima de 95000 dólares?",
    book: [
      { side: 1, isBid: true, priceCents: 44, shares: 15 },
      { side: 1, isBid: false, priceCents: 63, shares: 10 },
      { side: 2, isBid: true, priceCents: 32, shares: 12 },
      { side: 2, isBid: false, priceCents: 51, shares: 16 },
    ],
  },
  {
    address: "HTcWUEpcMKxxo3mrjirpxxk2UsmdZNvw1w7VSH8GrHw4",
    question: "¿Ganan los Falcons a los Vikings?",
    book: [
      { side: 1, isBid: true, priceCents: 43, shares: 14 },
      { side: 1, isBid: false, priceCents: 60, shares: 12 },
      { side: 2, isBid: true, priceCents: 35, shares: 10 },
      { side: 2, isBid: false, priceCents: 52, shares: 15 },
    ],
  },
  {
    address: "Ppw4TGoB2ee54XxJQpQxhFwcCMbGga8ZwPvhmFP1dKq",
    question: "¿Gana el Real Madrid al Alavés?",
    book: [
      { side: 1, isBid: true, priceCents: 64, shares: 18 },
      { side: 1, isBid: false, priceCents: 72, shares: 9 },
      { side: 2, isBid: true, priceCents: 28, shares: 11 },
      { side: 2, isBid: false, priceCents: 34, shares: 16 },
    ],
  },
  {
    address: "2ejMzw3BhVJgWXfH1QzfqzP8b2qFLQNHXozNAHmQWs3x",
    question: "¿Ganan los Saints a los Bengals?",
    book: [
      { side: 1, isBid: true, priceCents: 38, shares: 13 },
      { side: 1, isBid: false, priceCents: 55, shares: 17 },
      { side: 2, isBid: true, priceCents: 41, shares: 12 },
      { side: 2, isBid: false, priceCents: 58, shares: 11 },
    ],
  },
  {
    address: "Ad5BGJze5UpXbx8KHkxqvE9qJX8hF3bku4C6VM6YCyNS",
    question: "¿Chiang Wan-an gana la alcaldía de Taipéi?",
    book: [
      { side: 1, isBid: true, priceCents: 52, shares: 16 },
      { side: 1, isBid: false, priceCents: 70, shares: 12 },
      { side: 2, isBid: true, priceCents: 26, shares: 14 },
      { side: 2, isBid: false, priceCents: 44, shares: 10 },
    ],
  },
];

function orderAddress(market: string, index: number): string {
  const hash = sha256(new TextEncoder().encode(`pulso-fallback-order:${market}:${index}`));
  return new PublicKey(hash).toBase58();
}

function marketAccount(seed: (typeof BOOKS)[number]): MarketAccount {
  return {
    address: seed.address,
    admin: ADMIN,
    proposal: PROPOSAL,
    question: seed.question,
    closeUnix: CLOSE_UNIX,
    outcome: 0,
    nextOrderId: 10n,
    collateral: 0n,
  };
}

const ORDERS: OrderAccount[] = BOOKS.flatMap((seed) =>
  seed.book.map((level, index) => ({
    address: orderAddress(seed.address, index),
    market: seed.address,
    owner: MAKER,
    orderId: BigInt(index + 1),
    side: level.side,
    isBid: level.isBid,
    priceCents: level.priceCents,
    sharesRemaining: BigInt(level.shares),
  })),
);

export function fallbackBoard(): {
  markets: MarketAccount[];
  proposals: ProposalAccount[];
  orders: OrderAccount[];
} {
  return {
    markets: BOOKS.map(marketAccount),
    proposals: [],
    orders: ORDERS.map((order) => ({ ...order })),
  };
}

export function fallbackMarket(address: string): MarketAccount | null {
  const seed = BOOKS.find((market) => market.address === address);
  return seed ? marketAccount(seed) : null;
}

export function fallbackOrders(market: string): OrderAccount[] {
  return ORDERS.filter((order) => order.market === market).map((order) => ({ ...order }));
}

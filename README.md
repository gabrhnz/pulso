# Pulso

Prediction market on Solana with a limit order book.

A proposal does not open a market. An admin lists it in a second transaction. Traders then mint yes/no pairs and rest bids and asks. One winning share pays 0.001 SOL.

Supabase stores optional descriptions and the activity feed. The book, the question, and the payout live on the program.

## Program

| Cluster | Address |
| --- | --- |
| Devnet | `4XqKPyvd6Jy3nF9ovcBvRV9x32rMsnQnNg6nvSzsuq9x` |

Explorer: https://explorer.solana.com/address/4XqKPyvd6Jy3nF9ovcBvRV9x32rMsnQnNg6nvSzsuq9x?cluster=devnet

Live demo: https://pulso-mu-tawny.vercel.app

Instructions: `propose`, `list_market`, `mint_set`, `place_order`, `take_order`, `cancel_order`, `resolve`, `redeem`.

`propose` only stores a review item. `list_market` is admin-only and is what creates the order book.

## Setup

Requirements: Rust, Solana CLI 3.x, Anchor CLI 1.0+, Node 22 or Bun.

```bash
anchor build
anchor test
```

Deploy the already-built program:

```bash
solana program deploy target/deploy/pulso.so \
  --program-id target/deploy/pulso-keypair.json \
  --url devnet
```

The web app:

```bash
cd web
cp ../.env.example .env.local
# fill NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY
bun install
bun run dev
```

Apply `supabase/schema.sql` in the Supabase SQL editor before creating markets. Switch the wallet to Devnet. Fund it from https://faucet.solana.com.

## Demo

1. Open the landing, then Mercados.
2. Show a listed market, its two named outcomes, the resolution source, and the bid/ask book.
3. Mint a yes/no pair, rest a limit order, and take the other side from a second wallet.
4. After the close time, the admin resolves and the winner redeems.

Keep the recording under three minutes. Script: `docs/demo-script.md`.

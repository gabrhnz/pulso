# Pulso

Parimutuel prediction market on Solana. Stake devnet SOL on yes or no. When the creator resolves the market, the winning side splits the whole pool.

The program stores the question, the pools, and the payout rules. Supabase stores the description, the category, and a live activity feed.

## Program

| Cluster | Address |
| --- | --- |
| Devnet | `4XqKPyvd6Jy3nF9ovcBvRV9x32rMsnQnNg6nvSzsuq9x` |

Explorer: https://explorer.solana.com/address/4XqKPyvd6Jy3nF9ovcBvRV9x32rMsnQnNg6nvSzsuq9x?cluster=devnet

Live demo: https://pulso-mu-tawny.vercel.app

Instructions: `create_market`, `bet`, `resolve`, `claim`.

Resolution is the market creator, and only after `close_unix`. If the winning side has no bets, every staker is refunded. A winner's claim is `user_shares / side_shares * (yes_pool + no_pool)`. Integer dust stays in the vault.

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

1. Connect a devnet wallet.
2. Create a market that closes in a few minutes. The question is stored on-chain. The description and category go to Supabase.
3. From a second wallet, bet the other side.
4. After the close time, the creator resolves yes or no.
5. The winner claims. The activity list updates from Supabase realtime.

Keep the recording under three minutes. Script: `docs/demo-script.md`.

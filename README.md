# Pulso

## What it is

Pulso is a binary prediction market on Solana devnet. A question has two outcomes and a limit order book.

`propose` stores a proposal. It does not create a market. `list_market` is admin-only and is what creates the market and the book. Traders mint a yes/no set, rest a limit order with `place_order`, and fill one resting order they select with `take_order`. `take_order` is not an automatic matcher.

One winning share pays 0.001 SOL from the collateral locked when the set was minted.

Instructions: `propose`, `list_market`, `mint_set`, `place_order`, `take_order`, `cancel_order`, `resolve`, `redeem`.

## Program address

Devnet: `4XqKPyvd6Jy3nF9ovcBvRV9x32rMsnQnNg6nvSzsuq9x`

Explorer: https://explorer.solana.com/address/4XqKPyvd6Jy3nF9ovcBvRV9x32rMsnQnNg6nvSzsuq9x?cluster=devnet

Live app: https://pulso-mu-tawny.vercel.app

Repo: https://github.com/gabrhnz/pulso

## What a judge should click

On the live app, in this order. Devnet can be slow. Signing is optional.

1. `/` — landing. Click **Ver los mercados**.
2. `/mercados` — board. Open any listed market.
3. `/market/[address]` — two outcomes, **Resolución**, **Fuente**, **Libro**, and **Tomar** on a resting order that is not yours. The ticket is **Precio (¢)**, **Tamaño**, and **Comprar** (or **Vender**).
4. Footer **Proponer un mercado** (`/proponer`). **Enviar propuesta** only files a proposal. **Listar** is the admin action that opens the book.
5. Footer **Reglas** (`/reglas`), then **Disputas** (`/disputas`).
6. **Entrar** (`/entrar`), then footer **Tu cuenta** (`/cuenta`): address, **Posiciones**, and **Órdenes abiertas**.

**Resolver sí** and **Resolver no** appear only for the admin, and only after the market has closed. **Cobrar** appears after a result is set. A normal visit will not show them.

## What is deliberately not claimed

- `propose` does not create a market. `list_market` is admin-only.
- `resolve` is admin-only, only after the close time, and only once.
- There is no Pyth, Switchboard, or UMA. The source text on each market is a rule the admin is supposed to follow. The program does not read it.
- `take_order` fills a resting order the user selects. It is not an automatic matcher.
- One winning share pays 0.001 SOL from collateral. Winners do not split a prize pool.
- `/disputas` explains a disagreement. The program has no dispute instruction, and a resolve cannot be undone.
- Devnet only. No audit.

## Setup

Program tests use localnet. They do not touch the devnet deployment above.

```bash
anchor build && anchor test
```

Web app, from `web/`:

```bash
bun install && bun run dev
```

Recording, under three minutes: `docs/demo-script.md`.

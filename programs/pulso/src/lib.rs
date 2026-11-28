pub mod constants;
pub mod error;
pub mod instructions;
pub mod math;
pub mod state;
pub mod usdc;

use anchor_lang::prelude::*;

pub use constants::*;
pub use instructions::*;
pub use state::*;

pub use instructions::cancel_order::__client_accounts_cancel_order;
pub use instructions::cancel_order::__cpi_client_accounts_cancel_order;
pub use instructions::init_config::__client_accounts_init_config;
pub use instructions::init_config::__cpi_client_accounts_init_config;
pub use instructions::list_market::__client_accounts_list_market;
pub use instructions::list_market::__cpi_client_accounts_list_market;
pub use instructions::open_usdc::__client_accounts_open_usdc;
pub use instructions::open_usdc::__cpi_client_accounts_open_usdc;
pub use instructions::retire_sol_bid::__client_accounts_retire_sol_bid;
pub use instructions::retire_sol_bid::__cpi_client_accounts_retire_sol_bid;
pub use instructions::merge_set::__client_accounts_merge_set;
pub use instructions::merge_set::__cpi_client_accounts_merge_set;
pub use instructions::mint_set::__client_accounts_mint_set;
pub use instructions::mint_set::__cpi_client_accounts_mint_set;
pub use instructions::place_order::__client_accounts_place_order;
pub use instructions::place_order::__cpi_client_accounts_place_order;
pub use instructions::propose::__client_accounts_propose;
pub use instructions::propose::__cpi_client_accounts_propose;
pub use instructions::redeem::__client_accounts_redeem;
pub use instructions::redeem::__cpi_client_accounts_redeem;
pub use instructions::resolve::__client_accounts_resolve;
pub use instructions::resolve::__cpi_client_accounts_resolve;
pub use instructions::take_order::__client_accounts_take_order;
pub use instructions::take_order::__cpi_client_accounts_take_order;

declare_id!("4XqKPyvd6Jy3nF9ovcBvRV9x32rMsnQnNg6nvSzsuq9x");

pub fn hash_question(question: &str) -> [u8; 32] {
    solana_sha256_hasher::hash(question.as_bytes()).to_bytes()
}

#[program]
pub mod pulso {
    use super::*;

    pub fn init_config(ctx: Context<InitConfig>) -> Result<()> {
        instructions::init_config::handler(ctx)
    }

    pub fn propose(
        ctx: Context<Propose>,
        question_hash: [u8; 32],
        question: String,
        close_unix: i64,
    ) -> Result<()> {
        instructions::propose::handler(ctx, question_hash, question, close_unix)
    }

    pub fn list_market(ctx: Context<ListMarket>) -> Result<()> {
        instructions::list_market::handler(ctx)
    }

    pub fn open_usdc(ctx: Context<OpenUsdc>) -> Result<()> {
        instructions::open_usdc::handler(ctx)
    }

    pub fn retire_sol_bid(ctx: Context<RetireSolBid>) -> Result<()> {
        instructions::retire_sol_bid::handler(ctx)
    }

    pub fn mint_set(ctx: Context<MintSet>, shares: u64) -> Result<()> {
        instructions::mint_set::handler(ctx, shares)
    }

    pub fn merge_set(ctx: Context<MergeSet>, shares: u64) -> Result<()> {
        instructions::merge_set::handler(ctx, shares)
    }

    pub fn place_order(
        ctx: Context<PlaceOrder>,
        order_id: u64,
        side: u8,
        is_bid: bool,
        price_cents: u8,
        shares: u64,
    ) -> Result<()> {
        instructions::place_order::handler(ctx, order_id, side, is_bid, price_cents, shares)
    }

    pub fn cancel_order(ctx: Context<CancelOrder>) -> Result<()> {
        instructions::cancel_order::handler(ctx)
    }

    pub fn take_order(ctx: Context<TakeOrder>, fill_shares: u64) -> Result<()> {
        instructions::take_order::handler(ctx, fill_shares)
    }

    pub fn resolve(ctx: Context<Resolve>, outcome: u8) -> Result<()> {
        instructions::resolve::handler(ctx, outcome)
    }

    pub fn redeem(ctx: Context<Redeem>) -> Result<()> {
        instructions::redeem::handler(ctx)
    }
}

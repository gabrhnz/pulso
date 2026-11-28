pub mod constants;
pub mod error;
pub mod instructions;
pub mod math;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use instructions::*;
pub use state::*;

// Anchor 1.2 generates `crate::__client_accounts_*` at the crate root.
// The account structs live in instruction modules, so re-export those helpers.
pub use instructions::bet::__client_accounts_bet;
pub use instructions::bet::__cpi_client_accounts_bet;
pub use instructions::claim::__client_accounts_claim;
pub use instructions::claim::__cpi_client_accounts_claim;
pub use instructions::create_market::__client_accounts_create_market;
pub use instructions::create_market::__cpi_client_accounts_create_market;
pub use instructions::resolve::__client_accounts_resolve;
pub use instructions::resolve::__cpi_client_accounts_resolve;

declare_id!("4XqKPyvd6Jy3nF9ovcBvRV9x32rMsnQnNg6nvSzsuq9x");

pub fn hash_question(question: &str) -> [u8; 32] {
    solana_sha256_hasher::hash(question.as_bytes()).to_bytes()
}

#[program]
pub mod pulso {
    use super::*;

    pub fn create_market(
        ctx: Context<CreateMarket>,
        question_hash: [u8; 32],
        question: String,
        close_unix: i64,
    ) -> Result<()> {
        instructions::create_market::handler(ctx, question_hash, question, close_unix)
    }

    pub fn bet(ctx: Context<Bet>, side: u8, amount: u64) -> Result<()> {
        instructions::bet::handler(ctx, side, amount)
    }

    pub fn resolve(ctx: Context<Resolve>, outcome: u8) -> Result<()> {
        instructions::resolve::handler(ctx, outcome)
    }

    pub fn claim(ctx: Context<Claim>) -> Result<()> {
        instructions::claim::handler(ctx)
    }
}

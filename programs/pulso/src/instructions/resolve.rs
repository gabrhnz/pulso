use anchor_lang::prelude::*;

use crate::constants::*;
use crate::error::ErrorCode;
use crate::state::{Config, Market};

#[derive(Accounts)]
pub struct Resolve<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ ErrorCode::NotAdmin)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [MARKET_SEED, market.proposal.as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
}

pub fn handler(ctx: Context<Resolve>, outcome: u8) -> Result<()> {
    require!(
        outcome == OUTCOME_YES || outcome == OUTCOME_NO,
        ErrorCode::BadOutcome
    );
    let market = &mut ctx.accounts.market;
    require!(market.outcome == OUTCOME_NONE, ErrorCode::AlreadyResolved);
    require!(
        Clock::get()?.unix_timestamp >= market.close_unix,
        ErrorCode::StillOpen
    );
    market.outcome = outcome;
    Ok(())
}

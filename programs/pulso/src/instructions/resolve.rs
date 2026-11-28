use anchor_lang::prelude::*;

use crate::constants::*;
use crate::error::ErrorCode;
use crate::state::Market;

#[derive(Accounts)]
pub struct Resolve<'info> {
    pub creator: Signer<'info>,
    #[account(
        mut,
        has_one = creator @ ErrorCode::NotCreator,
        seeds = [MARKET_SEED, market.creator.as_ref(), market.question_hash.as_ref()],
        bump = market.bump,
    )]
    pub market: Account<'info, Market>,
}

pub fn handler(ctx: Context<Resolve>, outcome: u8) -> Result<()> {
    require!(
        outcome == OUTCOME_YES || outcome == OUTCOME_NO,
        ErrorCode::BadOutcome
    );

    let market = &mut ctx.accounts.market;
    require!(market.outcome == OUTCOME_NONE, ErrorCode::AlreadyResolved);
    let now = Clock::get()?.unix_timestamp;
    require!(now >= market.close_unix, ErrorCode::StillOpen);

    let winning_shares = if outcome == OUTCOME_YES {
        market.yes_shares
    } else {
        market.no_shares
    };
    market.outcome = if winning_shares == 0 {
        OUTCOME_REFUND
    } else {
        outcome
    };

    emit!(MarketResolved {
        market: market.key(),
        outcome: market.outcome,
    });
    Ok(())
}

#[event]
pub struct MarketResolved {
    pub market: Pubkey,
    pub outcome: u8,
}

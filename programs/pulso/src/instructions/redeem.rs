use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};

use crate::constants::*;
use crate::error::ErrorCode;
use crate::state::{Market, Position};

#[derive(Accounts)]
pub struct Redeem<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, seeds = [MARKET_SEED, market.proposal.as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
    #[account(mut, seeds = [VAULT_SEED, market.key().as_ref()], bump = market.vault_bump)]
    /// CHECK: market vault PDA.
    pub vault: UncheckedAccount<'info>,
    #[account(
        mut,
        seeds = [POSITION_SEED, market.key().as_ref(), owner.key().as_ref()],
        bump = position.bump
    )]
    pub position: Account<'info, Position>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<Redeem>) -> Result<()> {
    let market = &mut ctx.accounts.market;
    require!(market.outcome != OUTCOME_NONE, ErrorCode::NotResolved);
    let winning = match market.outcome {
        OUTCOME_YES => ctx.accounts.position.yes_shares,
        OUTCOME_NO => ctx.accounts.position.no_shares,
        _ => return err!(ErrorCode::BadOutcome),
    };
    require!(winning > 0, ErrorCode::NoWinningShares);
    let payout = winning
        .checked_mul(SHARE_LAMPORTS)
        .ok_or(ErrorCode::Overflow)?;
    require!(market.collateral >= payout, ErrorCode::InsufficientVault);
    ctx.accounts.position.yes_shares = 0;
    ctx.accounts.position.no_shares = 0;
    market.collateral -= payout;

    let market_key = market.key();
    let bump = market.vault_bump;
    let seeds: &[&[u8]] = &[VAULT_SEED, market_key.as_ref(), &[bump]];
    system_program::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.system_program.key(),
            Transfer {
                from: ctx.accounts.vault.to_account_info(),
                to: ctx.accounts.owner.to_account_info(),
            },
            &[seeds],
        ),
        payout,
    )
}

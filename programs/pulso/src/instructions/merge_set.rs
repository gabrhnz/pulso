use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};

use crate::constants::*;
use crate::error::ErrorCode;
use crate::math::sets_cost;
use crate::state::{Market, Position};

#[derive(Accounts)]
pub struct MergeSet<'info> {
    #[account(mut)]
    pub trader: Signer<'info>,
    #[account(mut, seeds = [MARKET_SEED, market.proposal.as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
    #[account(mut, seeds = [VAULT_SEED, market.key().as_ref()], bump = market.vault_bump)]
    /// CHECK: market vault PDA.
    pub vault: UncheckedAccount<'info>,
    #[account(
        mut,
        seeds = [POSITION_SEED, market.key().as_ref(), trader.key().as_ref()],
        bump = position.bump
    )]
    pub position: Account<'info, Position>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<MergeSet>, shares: u64) -> Result<()> {
    let market = &mut ctx.accounts.market;
    require!(market.outcome == OUTCOME_NONE, ErrorCode::AlreadyResolved);
    let refund = sets_cost(shares)?;
    require!(market.collateral >= refund, ErrorCode::InsufficientVault);
    ctx.accounts.position.debit(SIDE_YES, shares)?;
    ctx.accounts.position.debit(SIDE_NO, shares)?;
    market.collateral -= refund;
    market.outstanding = market
        .outstanding
        .checked_sub(shares)
        .ok_or(ErrorCode::Overflow)?;
    pay_from_vault(ctx.accounts, refund)
}

fn pay_from_vault(accounts: &mut MergeSet, lamports: u64) -> Result<()> {
    let market_key = accounts.market.key();
    let bump = accounts.market.vault_bump;
    let seeds: &[&[u8]] = &[VAULT_SEED, market_key.as_ref(), &[bump]];
    system_program::transfer(
        CpiContext::new_with_signer(
            accounts.system_program.key(),
            Transfer {
                from: accounts.vault.to_account_info(),
                to: accounts.trader.to_account_info(),
            },
            &[seeds],
        ),
        lamports,
    )
}

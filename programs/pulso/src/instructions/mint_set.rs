use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};

use crate::constants::*;
use crate::error::ErrorCode;
use crate::math::sets_cost;
use crate::state::{Market, Position};

#[derive(Accounts)]
pub struct MintSet<'info> {
    #[account(mut)]
    pub trader: Signer<'info>,
    #[account(
        mut,
        seeds = [MARKET_SEED, market.proposal.as_ref()],
        bump = market.bump
    )]
    pub market: Account<'info, Market>,
    #[account(mut, seeds = [VAULT_SEED, market.key().as_ref()], bump = market.vault_bump)]
    /// CHECK: market vault PDA.
    pub vault: UncheckedAccount<'info>,
    #[account(
        init_if_needed,
        payer = trader,
        space = 8 + Position::INIT_SPACE,
        seeds = [POSITION_SEED, market.key().as_ref(), trader.key().as_ref()],
        bump
    )]
    pub position: Account<'info, Position>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<MintSet>, shares: u64) -> Result<()> {
    let market = &mut ctx.accounts.market;
    require!(market.outcome == OUTCOME_NONE, ErrorCode::AlreadyResolved);
    require!(
        Clock::get()?.unix_timestamp < market.close_unix,
        ErrorCode::TradingClosed
    );
    let cost = sets_cost(shares)?;
    open_position(&mut ctx.accounts.position, market.key(), ctx.accounts.trader.key(), ctx.bumps.position);
    ctx.accounts.position.credit(SIDE_YES, shares)?;
    ctx.accounts.position.credit(SIDE_NO, shares)?;
    market.collateral = market
        .collateral
        .checked_add(cost)
        .ok_or(ErrorCode::Overflow)?;
    market.outstanding = market
        .outstanding
        .checked_add(shares)
        .ok_or(ErrorCode::Overflow)?;
    system_program::transfer(
        CpiContext::new(
            ctx.accounts.system_program.key(),
            Transfer {
                from: ctx.accounts.trader.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
            },
        ),
        cost,
    )?;
    Ok(())
}

pub fn open_position(position: &mut Position, market: Pubkey, owner: Pubkey, bump: u8) {
    if position.owner == Pubkey::default() {
        position.market = market;
        position.owner = owner;
        position.bump = bump;
    }
}

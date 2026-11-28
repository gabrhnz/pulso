use anchor_lang::prelude::*;
use anchor_spl::token::{Token, TokenAccount};

use crate::constants::*;
use crate::error::ErrorCode;
use crate::math::sets_cost;
use crate::state::{Market, Position};
use crate::usdc::{self, USDC_MINT, USDC_VAULT_SEED};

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
    /// CHECK: SOL rent vault. USDC lives in usdc_vault.
    pub vault: UncheckedAccount<'info>,
    #[account(mut, address = USDC_MINT)]
    pub usdc_mint: Account<'info, anchor_spl::token::Mint>,
    #[account(mut, token::mint = usdc_mint, token::authority = trader)]
    pub trader_usdc: Account<'info, TokenAccount>,
    #[account(
        init_if_needed,
        payer = trader,
        seeds = [USDC_VAULT_SEED, market.key().as_ref()],
        bump,
        token::mint = usdc_mint,
        token::authority = market
    )]
    pub usdc_vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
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
    usdc::pull(
        &ctx.accounts.token_program.to_account_info(),
        &ctx.accounts.trader_usdc.to_account_info(),
        &ctx.accounts.usdc_vault.to_account_info(),
        &ctx.accounts.trader.to_account_info(),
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

use anchor_lang::prelude::*;
use anchor_spl::token::{Token, TokenAccount};

use crate::constants::*;
use crate::error::ErrorCode;
use crate::math::sets_cost;
use crate::state::{Market, Position};
use crate::usdc::{self, USDC_MINT, USDC_VAULT_SEED};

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
    #[account(mut, address = USDC_MINT)]
    pub usdc_mint: Account<'info, anchor_spl::token::Mint>,
    #[account(mut, token::mint = usdc_mint, token::authority = trader)]
    pub trader_usdc: Account<'info, TokenAccount>,
    #[account(
        mut,
        seeds = [USDC_VAULT_SEED, market.key().as_ref()],
        bump,
        token::mint = usdc_mint,
        token::authority = market
    )]
    pub usdc_vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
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

fn pay_from_vault(accounts: &mut MergeSet, amount: u64) -> Result<()> {
    let proposal = accounts.market.proposal;
    let bump = accounts.market.bump;
    let seeds: &[&[u8]] = &[MARKET_SEED, proposal.as_ref(), &[bump]];
    usdc::push(
        &accounts.token_program.to_account_info(),
        &accounts.usdc_vault.to_account_info(),
        &accounts.trader_usdc.to_account_info(),
        &accounts.market.to_account_info(),
        &[seeds],
        amount,
    )
}

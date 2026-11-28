use anchor_lang::prelude::*;
use anchor_spl::token::{Token, TokenAccount};

use crate::constants::*;
use crate::error::ErrorCode;
use crate::state::{Market, Position};
use crate::usdc::{self, USDC_MINT, USDC_VAULT_SEED};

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
    #[account(mut, address = USDC_MINT)]
    pub usdc_mint: Account<'info, anchor_spl::token::Mint>,
    #[account(mut, token::mint = usdc_mint, token::authority = owner)]
    pub owner_usdc: Account<'info, TokenAccount>,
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

    let proposal = market.proposal;
    let bump = market.bump;
    let seeds: &[&[u8]] = &[MARKET_SEED, proposal.as_ref(), &[bump]];
    usdc::push(
        &ctx.accounts.token_program.to_account_info(),
        &ctx.accounts.usdc_vault.to_account_info(),
        &ctx.accounts.owner_usdc.to_account_info(),
        &ctx.accounts.market.to_account_info(),
        &[seeds],
        payout,
    )
}

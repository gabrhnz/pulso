use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};

use crate::constants::*;
use crate::error::ErrorCode;
use crate::state::{Config, Cutover, Market, Order};

/// Returns SOL that a bid locked before USDC settlement and closes that bid.
#[derive(Accounts)]
pub struct RetireSolBid<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [MARKET_SEED, market.proposal.as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
    #[account(mut, seeds = [VAULT_SEED, market.key().as_ref()], bump = market.vault_bump)]
    /// CHECK: system-owned SOL vault PDA.
    pub vault: UncheckedAccount<'info>,
    #[account(mut, has_one = market @ ErrorCode::BadOrderId)]
    pub order: Account<'info, Order>,
    #[account(mut, address = order.owner @ ErrorCode::BadOrderId)]
    /// CHECK: receives the SOL that this bid locked.
    pub owner: UncheckedAccount<'info>,
    #[account(seeds = [CUTOVER_SEED, market.key().as_ref()], bump = cutover.bump)]
    pub cutover: Account<'info, Cutover>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<RetireSolBid>) -> Result<()> {
    let authority = ctx.accounts.authority.key();
    require!(
        authority == ctx.accounts.order.owner || authority == ctx.accounts.config.admin,
        ErrorCode::NotAdmin
    );
    require!(ctx.accounts.order.is_bid, ErrorCode::BadSide);
    require!(
        ctx.accounts.order.order_id < ctx.accounts.cutover.first_usdc_order,
        ErrorCode::LegacyBid
    );
    let escrow = ctx.accounts.order.escrow;
    let remaining = ctx.accounts.order.shares_remaining;
    require!(remaining > 0 && escrow > 0, ErrorCode::OrderEmpty);
    require!(
        ctx.accounts.market.bid_escrow >= escrow,
        ErrorCode::InsufficientVault
    );

    let liquid = ctx
        .accounts
        .vault
        .lamports()
        .saturating_sub(ctx.accounts.market.reserve);
    require!(liquid >= escrow, ErrorCode::InsufficientVault);

    let bump = ctx.accounts.market.vault_bump;
    let market_key = ctx.accounts.market.key();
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
        escrow,
    )?;

    ctx.accounts.market.bid_escrow -= escrow;
    ctx.accounts.order.shares_remaining = 0;
    ctx.accounts.order.escrow = 0;
    Ok(())
}

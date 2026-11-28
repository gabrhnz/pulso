use anchor_lang::prelude::*;
use anchor_spl::token::{Token, TokenAccount};

use crate::constants::*;
use crate::error::ErrorCode;
use crate::state::{Cutover, Market, Order, Position};
use crate::usdc::{self, USDC_MINT, USDC_VAULT_SEED};

#[derive(Accounts)]
pub struct CancelOrder<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, seeds = [MARKET_SEED, market.proposal.as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,
    #[account(mut, seeds = [VAULT_SEED, market.key().as_ref()], bump = market.vault_bump)]
    /// CHECK: market vault PDA.
    pub vault: UncheckedAccount<'info>,
    #[account(mut, has_one = owner @ ErrorCode::NotAdmin, has_one = market @ ErrorCode::BadOrderId)]
    pub order: Box<Account<'info, Order>>,
    #[account(
        mut,
        seeds = [POSITION_SEED, market.key().as_ref(), owner.key().as_ref()],
        bump = position.bump
    )]
    pub position: Box<Account<'info, Position>>,
    #[account(mut, address = USDC_MINT)]
    pub usdc_mint: Account<'info, anchor_spl::token::Mint>,
    #[account(mut, token::mint = usdc_mint, token::authority = owner)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        seeds = [USDC_VAULT_SEED, market.key().as_ref()],
        bump,
        token::mint = usdc_mint,
        token::authority = market
    )]
    pub usdc_vault: Box<Account<'info, TokenAccount>>,
    #[account(seeds = [CUTOVER_SEED, market.key().as_ref()], bump = cutover.bump)]
    pub cutover: Box<Account<'info, Cutover>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<CancelOrder>) -> Result<()> {
    let remaining = ctx.accounts.order.shares_remaining;
    require!(remaining > 0, ErrorCode::OrderEmpty);
    let is_bid = ctx.accounts.order.is_bid;
    let side = ctx.accounts.order.side;
    let escrow = ctx.accounts.order.escrow;
    let order_id = ctx.accounts.order.order_id;

    if is_bid {
        require!(
            order_id >= ctx.accounts.cutover.first_usdc_order,
            ErrorCode::LegacyBid
        );
        require!(
            ctx.accounts.market.bid_escrow >= escrow,
            ErrorCode::InsufficientVault
        );
        ctx.accounts.market.bid_escrow -= escrow;
        let proposal = ctx.accounts.market.proposal;
        let bump = ctx.accounts.market.bump;
        let seeds: &[&[u8]] = &[MARKET_SEED, proposal.as_ref(), &[bump]];
        usdc::push(
            &ctx.accounts.token_program.to_account_info(),
            &ctx.accounts.usdc_vault.to_account_info(),
            &ctx.accounts.owner_usdc.to_account_info(),
            &ctx.accounts.market.to_account_info(),
            &[seeds],
            escrow,
        )?;
    } else {
        ctx.accounts.position.credit(side, remaining)?;
    }

    let order = &mut ctx.accounts.order;
    order.shares_remaining = 0;
    order.escrow = 0;
    Ok(())
}

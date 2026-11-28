use anchor_lang::prelude::*;
use anchor_spl::token::{Token, TokenAccount};

use crate::constants::*;
use crate::error::ErrorCode;
use crate::math::quote_lamports;
use crate::state::{Market, Order, Position};
use crate::usdc::{self, USDC_MINT, USDC_VAULT_SEED};

#[derive(Accounts)]
#[instruction(order_id: u64)]
pub struct PlaceOrder<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, seeds = [MARKET_SEED, market.proposal.as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
    #[account(mut, seeds = [VAULT_SEED, market.key().as_ref()], bump = market.vault_bump)]
    /// CHECK: market vault PDA.
    pub vault: UncheckedAccount<'info>,
    #[account(
        init,
        payer = owner,
        space = 8 + Order::INIT_SPACE,
        seeds = [ORDER_SEED, market.key().as_ref(), owner.key().as_ref(), &order_id.to_le_bytes()],
        bump
    )]
    pub order: Account<'info, Order>,
    #[account(
        init_if_needed,
        payer = owner,
        space = 8 + Position::INIT_SPACE,
        seeds = [POSITION_SEED, market.key().as_ref(), owner.key().as_ref()],
        bump
    )]
    pub position: Account<'info, Position>,
    #[account(mut, address = USDC_MINT)]
    pub usdc_mint: Account<'info, anchor_spl::token::Mint>,
    #[account(mut, token::mint = usdc_mint, token::authority = owner)]
    pub owner_usdc: Account<'info, TokenAccount>,
    #[account(
        init_if_needed,
        payer = owner,
        seeds = [USDC_VAULT_SEED, market.key().as_ref()],
        bump,
        token::mint = usdc_mint,
        token::authority = market
    )]
    pub usdc_vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handler(
    ctx: Context<PlaceOrder>,
    order_id: u64,
    side: u8,
    is_bid: bool,
    price_cents: u8,
    shares: u64,
) -> Result<()> {
    require!(side == SIDE_YES || side == SIDE_NO, ErrorCode::BadSide);
    let market = &mut ctx.accounts.market;
    require!(market.outcome == OUTCOME_NONE, ErrorCode::AlreadyResolved);
    require!(
        Clock::get()?.unix_timestamp < market.close_unix,
        ErrorCode::TradingClosed
    );
    require!(order_id == market.next_order_id, ErrorCode::BadOrderId);
    let cost = quote_lamports(shares, price_cents)?;

    if ctx.accounts.position.owner == Pubkey::default() {
        ctx.accounts.position.market = market.key();
        ctx.accounts.position.owner = ctx.accounts.owner.key();
        ctx.accounts.position.bump = ctx.bumps.position;
    }

    if is_bid {
        market.bid_escrow = market
            .bid_escrow
            .checked_add(cost)
            .ok_or(ErrorCode::Overflow)?;
        usdc::pull(
            &ctx.accounts.token_program.to_account_info(),
            &ctx.accounts.owner_usdc.to_account_info(),
            &ctx.accounts.usdc_vault.to_account_info(),
            &ctx.accounts.owner.to_account_info(),
            cost,
        )?;
    } else {
        ctx.accounts.position.debit(side, shares)?;
    }

    let order = &mut ctx.accounts.order;
    order.market = market.key();
    order.owner = ctx.accounts.owner.key();
    order.order_id = order_id;
    order.side = side;
    order.is_bid = is_bid;
    order.price_cents = price_cents;
    order.shares_total = shares;
    order.shares_remaining = shares;
    order.escrow = if is_bid { cost } else { 0 };
    order.bump = ctx.bumps.order;
    market.next_order_id = market
        .next_order_id
        .checked_add(1)
        .ok_or(ErrorCode::Overflow)?;
    Ok(())
}

use anchor_lang::prelude::*;
use anchor_spl::token::{Token, TokenAccount};

use crate::constants::*;
use crate::error::ErrorCode;
use crate::math::quote_lamports;
use crate::state::{Cutover, Market, Order, Position};
use crate::usdc::{self, USDC_MINT, USDC_VAULT_SEED};

#[derive(Accounts)]
pub struct TakeOrder<'info> {
    #[account(mut)]
    pub taker: Signer<'info>,
    #[account(mut, address = order.owner @ ErrorCode::BadOrderId)]
    /// CHECK: maker of the order. An ask pays this wallet's USDC account.
    pub maker: UncheckedAccount<'info>,
    #[account(mut, seeds = [MARKET_SEED, market.proposal.as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,
    #[account(mut, seeds = [VAULT_SEED, market.key().as_ref()], bump = market.vault_bump)]
    /// CHECK: market vault PDA.
    pub vault: UncheckedAccount<'info>,
    #[account(mut, has_one = market @ ErrorCode::BadOrderId)]
    pub order: Box<Account<'info, Order>>,
    #[account(
        init_if_needed,
        payer = taker,
        space = 8 + Position::INIT_SPACE,
        seeds = [POSITION_SEED, market.key().as_ref(), taker.key().as_ref()],
        bump
    )]
    pub taker_position: Box<Account<'info, Position>>,
    #[account(
        mut,
        seeds = [POSITION_SEED, market.key().as_ref(), order.owner.as_ref()],
        bump = maker_position.bump
    )]
    pub maker_position: Box<Account<'info, Position>>,
    #[account(mut, address = USDC_MINT)]
    pub usdc_mint: Account<'info, anchor_spl::token::Mint>,
    #[account(mut, token::mint = usdc_mint, token::authority = taker)]
    pub taker_usdc: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = usdc_mint, token::authority = maker)]
    pub maker_usdc: Box<Account<'info, TokenAccount>>,
    #[account(
        init_if_needed,
        payer = taker,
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

pub fn handler(ctx: Context<TakeOrder>, fill_shares: u64) -> Result<()> {
    require!(fill_shares > 0, ErrorCode::AmountTooSmall);
    require!(
        ctx.accounts.taker.key() != ctx.accounts.order.owner,
        ErrorCode::SelfTrade
    );
    require!(
        ctx.accounts.order.shares_remaining >= fill_shares,
        ErrorCode::OrderEmpty
    );
    require!(
        ctx.accounts.market.outcome == OUTCOME_NONE,
        ErrorCode::AlreadyResolved
    );
    require!(
        Clock::get()?.unix_timestamp < ctx.accounts.market.close_unix,
        ErrorCode::TradingClosed
    );

    let payment = quote_lamports(fill_shares, ctx.accounts.order.price_cents)?;
    let side = ctx.accounts.order.side;
    let is_bid = ctx.accounts.order.is_bid;

    if ctx.accounts.taker_position.owner == Pubkey::default() {
        ctx.accounts.taker_position.market = ctx.accounts.market.key();
        ctx.accounts.taker_position.owner = ctx.accounts.taker.key();
        ctx.accounts.taker_position.bump = ctx.bumps.taker_position;
    }

    if is_bid {
        require!(
            ctx.accounts.order.escrow >= payment,
            ErrorCode::InsufficientVault
        );
        require!(
            ctx.accounts.market.bid_escrow >= payment,
            ErrorCode::InsufficientVault
        );
        ctx.accounts.taker_position.debit(side, fill_shares)?;
        ctx.accounts.maker_position.credit(side, fill_shares)?;
        require!(
            ctx.accounts.order.order_id >= ctx.accounts.cutover.first_usdc_order,
            ErrorCode::LegacyBid
        );
        ctx.accounts.order.escrow -= payment;
        ctx.accounts.order.shares_remaining -= fill_shares;
        ctx.accounts.market.bid_escrow -= payment;
        let proposal = ctx.accounts.market.proposal;
        let bump = ctx.accounts.market.bump;
        let seeds: &[&[u8]] = &[MARKET_SEED, proposal.as_ref(), &[bump]];
        usdc::push(
            &ctx.accounts.token_program.to_account_info(),
            &ctx.accounts.usdc_vault.to_account_info(),
            &ctx.accounts.taker_usdc.to_account_info(),
            &ctx.accounts.market.to_account_info(),
            &[seeds],
            payment,
        )?;
    } else {
        ctx.accounts.taker_position.credit(side, fill_shares)?;
        ctx.accounts.order.shares_remaining -= fill_shares;
        usdc::pull(
            &ctx.accounts.token_program.to_account_info(),
            &ctx.accounts.taker_usdc.to_account_info(),
            &ctx.accounts.maker_usdc.to_account_info(),
            &ctx.accounts.taker.to_account_info(),
            payment,
        )?;
    }
    Ok(())
}

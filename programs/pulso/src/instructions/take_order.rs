use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};

use crate::constants::*;
use crate::error::ErrorCode;
use crate::math::quote_lamports;
use crate::state::{Market, Order, Position};

#[derive(Accounts)]
pub struct TakeOrder<'info> {
    #[account(mut)]
    pub taker: Signer<'info>,
    #[account(mut, address = order.owner @ ErrorCode::BadOrderId)]
    /// CHECK: maker receives SOL when the taker buys their ask.
    pub maker: UncheckedAccount<'info>,
    #[account(mut, seeds = [MARKET_SEED, market.proposal.as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
    #[account(mut, seeds = [VAULT_SEED, market.key().as_ref()], bump = market.vault_bump)]
    /// CHECK: market vault PDA.
    pub vault: UncheckedAccount<'info>,
    #[account(mut, has_one = market @ ErrorCode::BadOrderId)]
    pub order: Account<'info, Order>,
    #[account(
        init_if_needed,
        payer = taker,
        space = 8 + Position::INIT_SPACE,
        seeds = [POSITION_SEED, market.key().as_ref(), taker.key().as_ref()],
        bump
    )]
    pub taker_position: Account<'info, Position>,
    #[account(
        mut,
        seeds = [POSITION_SEED, market.key().as_ref(), order.owner.as_ref()],
        bump = maker_position.bump
    )]
    pub maker_position: Account<'info, Position>,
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
        ctx.accounts.order.escrow -= payment;
        ctx.accounts.order.shares_remaining -= fill_shares;
        ctx.accounts.market.bid_escrow -= payment;
        let market_key = ctx.accounts.market.key();
        let bump = ctx.accounts.market.vault_bump;
        let seeds: &[&[u8]] = &[VAULT_SEED, market_key.as_ref(), &[bump]];
        system_program::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.system_program.key(),
                Transfer {
                    from: ctx.accounts.vault.to_account_info(),
                    to: ctx.accounts.taker.to_account_info(),
                },
                &[seeds],
            ),
            payment,
        )?;
    } else {
        ctx.accounts.taker_position.credit(side, fill_shares)?;
        ctx.accounts.order.shares_remaining -= fill_shares;
        system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.key(),
                Transfer {
                    from: ctx.accounts.taker.to_account_info(),
                    to: ctx.accounts.maker.to_account_info(),
                },
            ),
            payment,
        )?;
    }
    Ok(())
}

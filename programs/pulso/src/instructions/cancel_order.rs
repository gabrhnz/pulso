use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};

use crate::constants::*;
use crate::error::ErrorCode;
use crate::state::{Market, Order, Position};

#[derive(Accounts)]
pub struct CancelOrder<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, seeds = [MARKET_SEED, market.proposal.as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
    #[account(mut, seeds = [VAULT_SEED, market.key().as_ref()], bump = market.vault_bump)]
    /// CHECK: market vault PDA.
    pub vault: UncheckedAccount<'info>,
    #[account(mut, has_one = owner @ ErrorCode::NotAdmin, has_one = market @ ErrorCode::BadOrderId)]
    pub order: Account<'info, Order>,
    #[account(
        mut,
        seeds = [POSITION_SEED, market.key().as_ref(), owner.key().as_ref()],
        bump = position.bump
    )]
    pub position: Account<'info, Position>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<CancelOrder>) -> Result<()> {
    let remaining = ctx.accounts.order.shares_remaining;
    require!(remaining > 0, ErrorCode::OrderEmpty);
    let is_bid = ctx.accounts.order.is_bid;
    let side = ctx.accounts.order.side;
    let escrow = ctx.accounts.order.escrow;

    if is_bid {
        require!(
            ctx.accounts.market.bid_escrow >= escrow,
            ErrorCode::InsufficientVault
        );
        ctx.accounts.market.bid_escrow -= escrow;
        let market_key = ctx.accounts.market.key();
        let bump = ctx.accounts.market.vault_bump;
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
    } else {
        ctx.accounts.position.credit(side, remaining)?;
    }

    let order = &mut ctx.accounts.order;
    order.shares_remaining = 0;
    order.escrow = 0;
    Ok(())
}

use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};

use crate::constants::*;
use crate::error::ErrorCode;
use crate::math::shares_minted;
use crate::state::{Market, Position};

#[derive(Accounts)]
pub struct Bet<'info> {
    #[account(mut)]
    pub bettor: Signer<'info>,
    #[account(
        mut,
        seeds = [MARKET_SEED, market.creator.as_ref(), market.question_hash.as_ref()],
        bump = market.bump,
    )]
    pub market: Account<'info, Market>,
    #[account(
        mut,
        seeds = [VAULT_SEED, market.key().as_ref()],
        bump = market.vault_bump,
    )]
    /// CHECK: SOL vault PDA recorded at creation.
    pub vault: UncheckedAccount<'info>,
    #[account(
        init_if_needed,
        payer = bettor,
        space = 8 + Position::INIT_SPACE,
        seeds = [POSITION_SEED, market.key().as_ref(), bettor.key().as_ref()],
        bump
    )]
    pub position: Account<'info, Position>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<Bet>, side: u8, amount: u64) -> Result<()> {
    require!(
        side == SIDE_YES || side == SIDE_NO,
        ErrorCode::BadSide
    );
    require!(amount >= MIN_BET_LAMPORTS, ErrorCode::AmountTooSmall);

    let market = &mut ctx.accounts.market;
    require!(market.outcome == OUTCOME_NONE, ErrorCode::AlreadyResolved);
    let now = Clock::get()?.unix_timestamp;
    require!(now < market.close_unix, ErrorCode::BettingClosed);

    let (pool, shares) = if side == SIDE_YES {
        (market.yes_pool, market.yes_shares)
    } else {
        (market.no_pool, market.no_shares)
    };
    let minted = shares_minted(pool, shares, amount)?;

    if side == SIDE_YES {
        market.yes_pool = market
            .yes_pool
            .checked_add(amount)
            .ok_or(ErrorCode::Overflow)?;
        market.yes_shares = market
            .yes_shares
            .checked_add(minted)
            .ok_or(ErrorCode::Overflow)?;
    } else {
        market.no_pool = market
            .no_pool
            .checked_add(amount)
            .ok_or(ErrorCode::Overflow)?;
        market.no_shares = market
            .no_shares
            .checked_add(minted)
            .ok_or(ErrorCode::Overflow)?;
    }

    let position = &mut ctx.accounts.position;
    if position.bettor == Pubkey::default() {
        position.market = market.key();
        position.bettor = ctx.accounts.bettor.key();
        position.bump = ctx.bumps.position;
        position.claimed = false;
    }

    if side == SIDE_YES {
        position.yes_shares = position
            .yes_shares
            .checked_add(minted)
            .ok_or(ErrorCode::Overflow)?;
        position.yes_stake = position
            .yes_stake
            .checked_add(amount)
            .ok_or(ErrorCode::Overflow)?;
    } else {
        position.no_shares = position
            .no_shares
            .checked_add(minted)
            .ok_or(ErrorCode::Overflow)?;
        position.no_stake = position
            .no_stake
            .checked_add(amount)
            .ok_or(ErrorCode::Overflow)?;
    }

    system_program::transfer(
        CpiContext::new(
            ctx.accounts.system_program.key(),
            Transfer {
                from: ctx.accounts.bettor.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
            },
        ),
        amount,
    )?;

    emit!(BetPlaced {
        market: market.key(),
        bettor: ctx.accounts.bettor.key(),
        side,
        amount,
        shares: minted,
    });
    Ok(())
}

#[event]
pub struct BetPlaced {
    pub market: Pubkey,
    pub bettor: Pubkey,
    pub side: u8,
    pub amount: u64,
    pub shares: u64,
}

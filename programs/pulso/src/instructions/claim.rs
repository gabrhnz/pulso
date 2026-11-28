use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};

use crate::constants::*;
use crate::error::ErrorCode;
use crate::math::claim_amount;
use crate::state::{Market, Position};

#[derive(Accounts)]
pub struct Claim<'info> {
    #[account(mut)]
    pub bettor: Signer<'info>,
    #[account(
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
        mut,
        seeds = [POSITION_SEED, market.key().as_ref(), bettor.key().as_ref()],
        bump = position.bump,
        has_one = bettor @ ErrorCode::NoWinningShares,
        has_one = market @ ErrorCode::NoWinningShares,
    )]
    pub position: Account<'info, Position>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<Claim>) -> Result<()> {
    let market = &ctx.accounts.market;
    require!(market.outcome != OUTCOME_NONE, ErrorCode::NotResolved);

    let position = &mut ctx.accounts.position;
    require!(!position.claimed, ErrorCode::AlreadyClaimed);

    let payout = match market.outcome {
        OUTCOME_YES => claim_amount(position.yes_shares, market.yes_shares, pot(market)?)?,
        OUTCOME_NO => claim_amount(position.no_shares, market.no_shares, pot(market)?)?,
        OUTCOME_REFUND => {
            let yes = claim_amount(position.yes_shares, market.yes_shares, market.yes_pool)?;
            let no = claim_amount(position.no_shares, market.no_shares, market.no_pool)?;
            yes.checked_add(no).ok_or(ErrorCode::Overflow)?
        }
        _ => return err!(ErrorCode::BadOutcome),
    };
    require!(payout > 0, ErrorCode::NoWinningShares);

    let available = ctx
        .accounts
        .vault
        .lamports()
        .checked_sub(market.reserve)
        .ok_or(ErrorCode::InsufficientVault)?;
    require!(payout <= available, ErrorCode::InsufficientVault);

    position.claimed = true;

    let market_key = market.key();
    let bump = market.vault_bump;
    let seeds: &[&[u8]] = &[VAULT_SEED, market_key.as_ref(), &[bump]];
    system_program::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.system_program.key(),
            Transfer {
                from: ctx.accounts.vault.to_account_info(),
                to: ctx.accounts.bettor.to_account_info(),
            },
            &[seeds],
        ),
        payout,
    )?;

    emit!(WinningsClaimed {
        market: market_key,
        bettor: ctx.accounts.bettor.key(),
        payout,
    });
    Ok(())
}

fn pot(market: &Market) -> Result<u64> {
    market
        .yes_pool
        .checked_add(market.no_pool)
        .ok_or(error!(ErrorCode::Overflow))
}

#[event]
pub struct WinningsClaimed {
    pub market: Pubkey,
    pub bettor: Pubkey,
    pub payout: u64,
}

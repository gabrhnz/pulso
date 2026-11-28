use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};

use crate::constants::*;
use crate::error::ErrorCode;
use crate::state::{Config, Market, Proposal};

#[derive(Accounts)]
pub struct ListMarket<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ ErrorCode::NotAdmin)]
    pub config: Account<'info, Config>,
    #[account(mut)]
    pub proposal: Account<'info, Proposal>,
    #[account(
        init,
        payer = admin,
        space = 8 + Market::INIT_SPACE,
        seeds = [MARKET_SEED, proposal.key().as_ref()],
        bump
    )]
    pub market: Account<'info, Market>,
    #[account(mut, seeds = [VAULT_SEED, market.key().as_ref()], bump)]
    /// CHECK: SOL vault PDA, funded with the rent reserve below.
    pub vault: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<ListMarket>) -> Result<()> {
    let proposal = &mut ctx.accounts.proposal;
    require!(proposal.status == PROPOSAL_OPEN, ErrorCode::NotProposed);
    let now = Clock::get()?.unix_timestamp;
    require!(proposal.close_unix > now, ErrorCode::CloseWindow);

    let reserve = Rent::get()?.minimum_balance(0);
    system_program::transfer(
        CpiContext::new(
            ctx.accounts.system_program.key(),
            Transfer {
                from: ctx.accounts.admin.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
            },
        ),
        reserve,
    )?;

    let market = &mut ctx.accounts.market;
    market.admin = ctx.accounts.admin.key();
    market.proposal = proposal.key();
    market.question_hash = proposal.question_hash;
    market.question = proposal.question.clone();
    market.close_unix = proposal.close_unix;
    market.outcome = OUTCOME_NONE;
    market.bump = ctx.bumps.market;
    market.vault_bump = ctx.bumps.vault;
    market.reserve = reserve;
    market.collateral = 0;
    market.bid_escrow = 0;
    market.outstanding = 0;
    market.next_order_id = 0;

    proposal.status = PROPOSAL_LISTED;
    proposal.market = market.key();
    Ok(())
}

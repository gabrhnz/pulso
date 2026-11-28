use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};

use crate::constants::*;
use crate::error::ErrorCode;
use crate::state::Market;

#[derive(Accounts)]
#[instruction(question_hash: [u8; 32])]
pub struct CreateMarket<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(
        init,
        payer = creator,
        space = 8 + Market::INIT_SPACE,
        seeds = [MARKET_SEED, creator.key().as_ref(), question_hash.as_ref()],
        bump
    )]
    pub market: Account<'info, Market>,
    #[account(
        mut,
        seeds = [VAULT_SEED, market.key().as_ref()],
        bump
    )]
    /// CHECK: SOL vault PDA. Funded below with the rent reserve. System-owned.
    pub vault: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

pub fn handler(
    ctx: Context<CreateMarket>,
    question_hash: [u8; 32],
    question: String,
    close_unix: i64,
) -> Result<()> {
    let digest = solana_sha256_hasher::hash(question.as_bytes()).to_bytes();
    require!(digest == question_hash, ErrorCode::QuestionHashMismatch);
    let len = question.len();
    require!(
        (8..=MAX_QUESTION_BYTES).contains(&len),
        ErrorCode::QuestionLength
    );

    let now = Clock::get()?.unix_timestamp;
    require!(
        close_unix >= now.saturating_add(MIN_CLOSE_DELAY_SECONDS)
            && close_unix <= now.saturating_add(MAX_CLOSE_DELAY_SECONDS),
        ErrorCode::CloseWindow
    );

    let reserve = Rent::get()?.minimum_balance(0);
    system_program::transfer(
        CpiContext::new(
            ctx.accounts.system_program.key(),
            Transfer {
                from: ctx.accounts.creator.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
            },
        ),
        reserve,
    )?;

    let market = &mut ctx.accounts.market;
    market.creator = ctx.accounts.creator.key();
    market.question_hash = question_hash;
    market.question = question;
    market.yes_pool = 0;
    market.no_pool = 0;
    market.yes_shares = 0;
    market.no_shares = 0;
    market.close_unix = close_unix;
    market.outcome = OUTCOME_NONE;
    market.bump = ctx.bumps.market;
    market.vault_bump = ctx.bumps.vault;
    market.reserve = reserve;

    emit!(MarketCreated {
        market: market.key(),
        creator: market.creator,
        close_unix,
    });
    Ok(())
}

#[event]
pub struct MarketCreated {
    pub market: Pubkey,
    pub creator: Pubkey,
    pub close_unix: i64,
}

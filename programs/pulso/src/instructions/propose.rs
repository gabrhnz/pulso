use anchor_lang::prelude::*;

use crate::constants::*;
use crate::error::ErrorCode;
use crate::state::Proposal;

#[derive(Accounts)]
#[instruction(question_hash: [u8; 32])]
pub struct Propose<'info> {
    #[account(mut)]
    pub proposer: Signer<'info>,
    #[account(
        init,
        payer = proposer,
        space = 8 + Proposal::INIT_SPACE,
        seeds = [PROPOSAL_SEED, proposer.key().as_ref(), question_hash.as_ref()],
        bump
    )]
    pub proposal: Account<'info, Proposal>,
    pub system_program: Program<'info, System>,
}

pub fn handler(
    ctx: Context<Propose>,
    question_hash: [u8; 32],
    question: String,
    close_unix: i64,
) -> Result<()> {
    let digest = solana_sha256_hasher::hash(question.as_bytes()).to_bytes();
    require!(digest == question_hash, ErrorCode::QuestionHashMismatch);
    require!(
        (8..=MAX_QUESTION_BYTES).contains(&question.len()),
        ErrorCode::QuestionLength
    );
    let now = Clock::get()?.unix_timestamp;
    require!(
        close_unix >= now.saturating_add(MIN_CLOSE_DELAY_SECONDS)
            && close_unix <= now.saturating_add(MAX_CLOSE_DELAY_SECONDS),
        ErrorCode::CloseWindow
    );

    let proposal = &mut ctx.accounts.proposal;
    proposal.proposer = ctx.accounts.proposer.key();
    proposal.question_hash = question_hash;
    proposal.question = question;
    proposal.close_unix = close_unix;
    proposal.status = PROPOSAL_OPEN;
    proposal.market = Pubkey::default();
    proposal.bump = ctx.bumps.proposal;
    Ok(())
}

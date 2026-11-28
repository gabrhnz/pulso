use anchor_lang::prelude::*;
use anchor_spl::token::{Token, TokenAccount};

use crate::constants::*;
use crate::error::ErrorCode;
use crate::state::{Config, Cutover, Market};
use crate::usdc::{USDC_MINT, USDC_VAULT_SEED};

#[derive(Accounts)]
pub struct OpenUsdc<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ ErrorCode::NotAdmin)]
    pub config: Account<'info, Config>,
    #[account(seeds = [MARKET_SEED, market.proposal.as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
    #[account(mut, address = USDC_MINT)]
    pub usdc_mint: Account<'info, anchor_spl::token::Mint>,
    #[account(
        init_if_needed,
        payer = admin,
        seeds = [USDC_VAULT_SEED, market.key().as_ref()],
        bump,
        token::mint = usdc_mint,
        token::authority = market
    )]
    pub usdc_vault: Account<'info, TokenAccount>,
    #[account(
        init,
        payer = admin,
        space = 8 + Cutover::INIT_SPACE,
        seeds = [CUTOVER_SEED, market.key().as_ref()],
        bump
    )]
    pub cutover: Account<'info, Cutover>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<OpenUsdc>) -> Result<()> {
    ctx.accounts.cutover.first_usdc_order = ctx.accounts.market.next_order_id;
    ctx.accounts.cutover.bump = ctx.bumps.cutover;
    Ok(())
}

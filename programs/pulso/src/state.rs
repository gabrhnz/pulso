use anchor_lang::prelude::*;

use crate::constants::{SIDE_NO, SIDE_YES};
use crate::error::ErrorCode;

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Proposal {
    pub proposer: Pubkey,
    pub question_hash: [u8; 32],
    #[max_len(140)]
    pub question: String,
    pub close_unix: i64,
    /// 0 waiting, 1 listed. Listing is a separate admin transaction.
    pub status: u8,
    pub market: Pubkey,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Market {
    pub admin: Pubkey,
    pub proposal: Pubkey,
    pub question_hash: [u8; 32],
    #[max_len(140)]
    pub question: String,
    pub close_unix: i64,
    pub outcome: u8,
    pub bump: u8,
    pub vault_bump: u8,
    pub reserve: u64,
    /// USDC base units (6 decimals) backing minted complete sets.
    pub collateral: u64,
    /// USDC base units locked by resting bids.
    pub bid_escrow: u64,
    pub outstanding: u64,
    pub next_order_id: u64,
}

#[account]
#[derive(InitSpace)]
pub struct Position {
    pub market: Pubkey,
    pub owner: Pubkey,
    pub yes_shares: u64,
    pub no_shares: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Order {
    pub market: Pubkey,
    pub owner: Pubkey,
    pub order_id: u64,
    pub side: u8,
    pub is_bid: bool,
    pub price_cents: u8,
    pub shares_total: u64,
    pub shares_remaining: u64,
    pub escrow: u64,
    pub bump: u8,
}

/// Orders with `order_id < first_usdc_order` locked SOL, not USDC.
#[account]
#[derive(InitSpace)]
pub struct Cutover {
    pub first_usdc_order: u64,
    pub bump: u8,
}

impl Position {
    pub fn credit(&mut self, side: u8, shares: u64) -> Result<()> {
        let slot = self.slot_mut(side)?;
        *slot = slot.checked_add(shares).ok_or(ErrorCode::Overflow)?;
        Ok(())
    }

    pub fn debit(&mut self, side: u8, shares: u64) -> Result<()> {
        let slot = self.slot_mut(side)?;
        require!(*slot >= shares, ErrorCode::NotEnoughShares);
        *slot -= shares;
        Ok(())
    }

    fn slot_mut(&mut self, side: u8) -> Result<&mut u64> {
        match side {
            SIDE_YES => Ok(&mut self.yes_shares),
            SIDE_NO => Ok(&mut self.no_shares),
            _ => err!(ErrorCode::BadSide),
        }
    }
}

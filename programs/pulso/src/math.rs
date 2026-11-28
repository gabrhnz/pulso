use crate::error::ErrorCode;
use anchor_lang::prelude::*;

/// Parimutuel shares. The first deposit on a side mints 1 share per lamport.
/// Later deposits mint `amount * shares / pool`, so each share is a slice of that side.
pub fn shares_minted(pool: u64, shares: u64, amount: u64) -> Result<u64> {
    if amount == 0 {
        return err!(ErrorCode::AmountTooSmall);
    }
    if shares == 0 {
        return Ok(amount);
    }
    if pool == 0 {
        return err!(ErrorCode::Overflow);
    }
    let minted = (amount as u128)
        .checked_mul(shares as u128)
        .ok_or(ErrorCode::Overflow)?
        .checked_div(pool as u128)
        .ok_or(ErrorCode::Overflow)? as u64;
    if minted == 0 {
        return err!(ErrorCode::AmountTooSmall);
    }
    Ok(minted)
}

/// Winner payout is `user_shares / side_shares * pot`.
/// Pot is both sides. Integer dust stays in the vault.
pub fn claim_amount(user_shares: u64, side_shares: u64, pot: u64) -> Result<u64> {
    if user_shares == 0 || side_shares == 0 || pot == 0 {
        return Ok(0);
    }
    let payout = (user_shares as u128)
        .checked_mul(pot as u128)
        .ok_or(ErrorCode::Overflow)?
        .checked_div(side_shares as u128)
        .ok_or(ErrorCode::Overflow)? as u64;
    Ok(payout)
}

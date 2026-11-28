use crate::constants::SHARE_LAMPORTS;
use crate::error::ErrorCode;
use anchor_lang::prelude::*;

pub fn quote_lamports(shares: u64, price_cents: u8) -> Result<u64> {
    require!((1..=99).contains(&price_cents), ErrorCode::BadPrice);
    require!(shares > 0, ErrorCode::AmountTooSmall);
    let cost = (shares as u128)
        .checked_mul(SHARE_LAMPORTS as u128)
        .ok_or(ErrorCode::Overflow)?
        .checked_mul(price_cents as u128)
        .ok_or(ErrorCode::Overflow)?
        / 100;
    let cost = u64::try_from(cost).map_err(|_| ErrorCode::Overflow)?;
    require!(cost > 0, ErrorCode::AmountTooSmall);
    Ok(cost)
}

pub fn sets_cost(shares: u64) -> Result<u64> {
    require!(shares > 0, ErrorCode::AmountTooSmall);
    shares
        .checked_mul(SHARE_LAMPORTS)
        .ok_or(error!(ErrorCode::Overflow))
}

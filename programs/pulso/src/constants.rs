pub const MARKET_SEED: &[u8] = b"market";
pub const VAULT_SEED: &[u8] = b"vault";
pub const POSITION_SEED: &[u8] = b"position";

pub const SIDE_YES: u8 = 1;
pub const SIDE_NO: u8 = 2;

pub const OUTCOME_NONE: u8 = 0;
pub const OUTCOME_YES: u8 = 1;
pub const OUTCOME_NO: u8 = 2;
pub const OUTCOME_REFUND: u8 = 3;

/// 0.001 SOL. Keeps dust bets from minting zero shares.
pub const MIN_BET_LAMPORTS: u64 = 1_000_000;

pub const MIN_CLOSE_DELAY_SECONDS: i64 = 30;
pub const MAX_CLOSE_DELAY_SECONDS: i64 = 14 * 24 * 60 * 60;
pub const MAX_QUESTION_BYTES: usize = 140;

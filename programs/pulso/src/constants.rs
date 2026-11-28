pub const CONFIG_SEED: &[u8] = b"config";
pub const PROPOSAL_SEED: &[u8] = b"proposal";
pub const MARKET_SEED: &[u8] = b"market";
pub const VAULT_SEED: &[u8] = b"vault";
pub const POSITION_SEED: &[u8] = b"position";
pub const ORDER_SEED: &[u8] = b"order";
pub const CUTOVER_SEED: &[u8] = b"cutover";

pub const SIDE_YES: u8 = 1;
pub const SIDE_NO: u8 = 2;

pub const OUTCOME_NONE: u8 = 0;
pub const OUTCOME_YES: u8 = 1;
pub const OUTCOME_NO: u8 = 2;

pub const PROPOSAL_OPEN: u8 = 0;
pub const PROPOSAL_LISTED: u8 = 1;

/// One winning share pays this many USDC base units (6 decimals).
pub const SHARE_LAMPORTS: u64 = 1_000_000;

pub const MIN_CLOSE_DELAY_SECONDS: i64 = 30;
pub const MAX_CLOSE_DELAY_SECONDS: i64 = 180 * 24 * 60 * 60;
pub const MAX_QUESTION_BYTES: usize = 140;

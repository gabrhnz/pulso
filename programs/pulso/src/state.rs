use anchor_lang::prelude::*;

#[account]
#[derive(InitSpace)]
pub struct Market {
    pub creator: Pubkey,
    pub question_hash: [u8; 32],
    #[max_len(140)]
    pub question: String,
    pub yes_pool: u64,
    pub no_pool: u64,
    pub yes_shares: u64,
    pub no_shares: u64,
    pub close_unix: i64,
    /// 0 open, 1 yes, 2 no, 3 refund (winning side had no bets).
    pub outcome: u8,
    pub bump: u8,
    pub vault_bump: u8,
    /// Lamports that stay in the vault so the account is not purged.
    pub reserve: u64,
}

#[account]
#[derive(InitSpace)]
pub struct Position {
    pub market: Pubkey,
    pub bettor: Pubkey,
    pub yes_shares: u64,
    pub no_shares: u64,
    pub yes_stake: u64,
    pub no_stake: u64,
    pub claimed: bool,
    pub bump: u8,
}

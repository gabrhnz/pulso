use anchor_lang::prelude::*;

#[error_code]
pub enum ErrorCode {
    #[msg("Question hash does not match the question")]
    QuestionHashMismatch,
    #[msg("Question must be 8 to 140 bytes")]
    QuestionLength,
    #[msg("Market must close between 30 seconds and 14 days from now")]
    CloseWindow,
    #[msg("Market is already resolved")]
    AlreadyResolved,
    #[msg("Market is still open")]
    StillOpen,
    #[msg("Market is not resolved yet")]
    NotResolved,
    #[msg("Betting is closed")]
    BettingClosed,
    #[msg("Side must be yes (1) or no (2)")]
    BadSide,
    #[msg("Bet is below the minimum or mints zero shares")]
    AmountTooSmall,
    #[msg("Only the market creator can resolve it")]
    NotCreator,
    #[msg("Outcome must be yes (1) or no (2)")]
    BadOutcome,
    #[msg("This position has no winning shares")]
    NoWinningShares,
    #[msg("Winnings already claimed")]
    AlreadyClaimed,
    #[msg("Vault cannot cover the payout")]
    InsufficientVault,
    #[msg("Arithmetic overflow")]
    Overflow,
}

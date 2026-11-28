use anchor_lang::prelude::*;

#[error_code]
pub enum ErrorCode {
    #[msg("Question hash does not match the question")]
    QuestionHashMismatch,
    #[msg("Question must be 8 to 140 bytes")]
    QuestionLength,
    #[msg("Market must close between 30 seconds and 180 days from now")]
    CloseWindow,
    #[msg("Market is already resolved")]
    AlreadyResolved,
    #[msg("Market is still open")]
    StillOpen,
    #[msg("Market is not resolved yet")]
    NotResolved,
    #[msg("Trading is closed")]
    TradingClosed,
    #[msg("Side must be yes (1) or no (2)")]
    BadSide,
    #[msg("Price must be between 1 and 99 cents")]
    BadPrice,
    #[msg("Size is too small")]
    AmountTooSmall,
    #[msg("Only the admin can do this")]
    NotAdmin,
    #[msg("Outcome must be yes (1) or no (2)")]
    BadOutcome,
    #[msg("No winning shares to redeem")]
    NoWinningShares,
    #[msg("Vault cannot cover the payout")]
    InsufficientVault,
    #[msg("Arithmetic overflow")]
    Overflow,
    #[msg("Proposal is not waiting for review")]
    NotProposed,
    #[msg("Not enough shares")]
    NotEnoughShares,
    #[msg("Cannot trade against your own order")]
    SelfTrade,
    #[msg("Order has nothing left")]
    OrderEmpty,
    #[msg("Order id does not match the next id")]
    BadOrderId,
    #[msg("Bid was locked in SOL before USDC settlement")]
    LegacyBid,
}

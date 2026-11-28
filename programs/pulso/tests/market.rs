#![cfg(feature = "litesvm-tests")]
use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::{instruction::Instruction, system_program},
        InstructionData, ToAccountMetas,
    },
    litesvm::LiteSVM,
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

fn start() -> (LiteSVM, Keypair) {
    let mut svm = LiteSVM::new();
    let payer = Keypair::new();
    svm.add_program(pulso::id(), include_bytes!("../../../target/deploy/pulso.so"))
        .unwrap();
    svm.airdrop(&payer.pubkey(), 5_000_000_000).unwrap();
    warp(&mut svm, 1_700_000_000);
    (svm, payer)
}

fn warp(svm: &mut LiteSVM, unix_timestamp: i64) {
    let mut clock = svm.get_sysvar::<anchor_lang::prelude::Clock>();
    clock.unix_timestamp = unix_timestamp;
    svm.set_sysvar(&clock);
}

fn send(svm: &mut LiteSVM, payer: &Keypair, instruction: Instruction) {
    let result = try_send(svm, payer, instruction);
    if let Err(err) = &result {
        panic!("transaction failed: {err:?}");
    }
}

fn try_send(
    svm: &mut LiteSVM,
    payer: &Keypair,
    instruction: Instruction,
) -> Result<(), String> {
    let blockhash = svm.latest_blockhash();
    let msg = Message::new_with_blockhash(&[instruction], Some(&payer.pubkey()), &blockhash);
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &[payer]).unwrap();
    svm.send_transaction(tx).map(|_| ()).map_err(|err| format!("{err:?}"))
}

fn config_pda() -> Pubkey {
    Pubkey::find_program_address(&[b"config"], &pulso::id()).0
}

fn proposal_pda(proposer: &Pubkey, question: &str) -> (Pubkey, [u8; 32]) {
    let question_hash = pulso::hash_question(question);
    let (proposal, _) = Pubkey::find_program_address(
        &[b"proposal", proposer.as_ref(), question_hash.as_ref()],
        &pulso::id(),
    );
    (proposal, question_hash)
}

fn market_pda(proposal: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[b"market", proposal.as_ref()], &pulso::id()).0
}

fn vault_pda(market: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[b"vault", market.as_ref()], &pulso::id()).0
}

fn position_pda(market: &Pubkey, owner: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(
        &[b"position", market.as_ref(), owner.as_ref()],
        &pulso::id(),
    )
    .0
}

fn order_pda(market: &Pubkey, owner: &Pubkey, order_id: u64) -> Pubkey {
    Pubkey::find_program_address(
        &[
            b"order",
            market.as_ref(),
            owner.as_ref(),
            &order_id.to_le_bytes(),
        ],
        &pulso::id(),
    )
    .0
}

#[test]
#[ignore]
fn proposal_does_not_open_a_market_until_admin_lists_it() {
    let (mut svm, admin) = start();
    let question = "Will the book stay closed?";
    let (proposal, question_hash) = proposal_pda(&admin.pubkey(), question);
    let market = market_pda(&proposal);

    send(
        &mut svm,
        &admin,
        Instruction::new_with_bytes(
            pulso::id(),
            &pulso::instruction::InitConfig {}.data(),
            pulso::accounts::InitConfig {
                admin: admin.pubkey(),
                config: config_pda(),
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        ),
    );
    send(
        &mut svm,
        &admin,
        Instruction::new_with_bytes(
            pulso::id(),
            &pulso::instruction::Propose {
                question_hash,
                question: question.to_string(),
                close_unix: 1_700_000_000 + 3_600,
            }
            .data(),
            pulso::accounts::Propose {
                proposer: admin.pubkey(),
                proposal,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        ),
    );
    assert!(svm.get_account(&market).is_none());

    let stranger = Keypair::new();
    svm.airdrop(&stranger.pubkey(), 1_000_000_000).unwrap();
    let denied = try_send(
        &mut svm,
        &stranger,
        Instruction::new_with_bytes(
            pulso::id(),
            &pulso::instruction::ListMarket {}.data(),
            pulso::accounts::ListMarket {
                admin: stranger.pubkey(),
                config: config_pda(),
                proposal,
                market,
                vault: vault_pda(&market),
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        ),
    );
    assert!(denied.is_err());
    assert!(svm.get_account(&market).is_none());
}

#[test]
#[ignore]
fn order_book_fills_a_resting_ask_and_bid() {
    let (mut svm, admin) = start();
    let question = "Does the yes bid clear?";
    let (proposal, question_hash) = proposal_pda(&admin.pubkey(), question);
    let market = market_pda(&proposal);
    let vault = vault_pda(&market);
    let close_unix = 1_700_000_000 + 3_600;

    send(
        &mut svm,
        &admin,
        Instruction::new_with_bytes(
            pulso::id(),
            &pulso::instruction::InitConfig {}.data(),
            pulso::accounts::InitConfig {
                admin: admin.pubkey(),
                config: config_pda(),
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        ),
    );
    send(
        &mut svm,
        &admin,
        Instruction::new_with_bytes(
            pulso::id(),
            &pulso::instruction::Propose {
                question_hash,
                question: question.to_string(),
                close_unix,
            }
            .data(),
            pulso::accounts::Propose {
                proposer: admin.pubkey(),
                proposal,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        ),
    );
    send(
        &mut svm,
        &admin,
        Instruction::new_with_bytes(
            pulso::id(),
            &pulso::instruction::ListMarket {}.data(),
            pulso::accounts::ListMarket {
                admin: admin.pubkey(),
                config: config_pda(),
                proposal,
                market,
                vault,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        ),
    );

    let alice = Keypair::new();
    let bob = Keypair::new();
    svm.airdrop(&alice.pubkey(), 2_000_000_000).unwrap();
    svm.airdrop(&bob.pubkey(), 2_000_000_000).unwrap();

    send(
        &mut svm,
        &alice,
        Instruction::new_with_bytes(
            pulso::id(),
            &pulso::instruction::MintSet { shares: 100 }.data(),
            pulso::accounts::MintSet {
                trader: alice.pubkey(),
                market,
                vault,
                position: position_pda(&market, &alice.pubkey()),
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        ),
    );

    let ask = order_pda(&market, &alice.pubkey(), 0);
    send(
        &mut svm,
        &alice,
        Instruction::new_with_bytes(
            pulso::id(),
            &pulso::instruction::PlaceOrder {
                order_id: 0,
                side: pulso::SIDE_YES,
                is_bid: false,
                price_cents: 60,
                shares: 40,
            }
            .data(),
            pulso::accounts::PlaceOrder {
                owner: alice.pubkey(),
                market,
                vault,
                order: ask,
                position: position_pda(&market, &alice.pubkey()),
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        ),
    );

    let alice_before = svm.get_balance(&alice.pubkey()).unwrap();
    send(
        &mut svm,
        &bob,
        Instruction::new_with_bytes(
            pulso::id(),
            &pulso::instruction::TakeOrder { fill_shares: 40 }.data(),
            pulso::accounts::TakeOrder {
                taker: bob.pubkey(),
                maker: alice.pubkey(),
                market,
                vault,
                order: ask,
                taker_position: position_pda(&market, &bob.pubkey()),
                maker_position: position_pda(&market, &alice.pubkey()),
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        ),
    );
    let alice_after = svm.get_balance(&alice.pubkey()).unwrap();
    assert!(alice_after > alice_before);

    let bid = order_pda(&market, &bob.pubkey(), 1);
    send(
        &mut svm,
        &bob,
        Instruction::new_with_bytes(
            pulso::id(),
            &pulso::instruction::PlaceOrder {
                order_id: 1,
                side: pulso::SIDE_YES,
                is_bid: true,
                price_cents: 40,
                shares: 20,
            }
            .data(),
            pulso::accounts::PlaceOrder {
                owner: bob.pubkey(),
                market,
                vault,
                order: bid,
                position: position_pda(&market, &bob.pubkey()),
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        ),
    );
    send(
        &mut svm,
        &alice,
        Instruction::new_with_bytes(
            pulso::id(),
            &pulso::instruction::TakeOrder { fill_shares: 20 }.data(),
            pulso::accounts::TakeOrder {
                taker: alice.pubkey(),
                maker: bob.pubkey(),
                market,
                vault,
                order: bid,
                taker_position: position_pda(&market, &alice.pubkey()),
                maker_position: position_pda(&market, &bob.pubkey()),
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        ),
    );
}

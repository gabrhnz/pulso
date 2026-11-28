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
    let program_id = pulso::id();
    let payer = Keypair::new();
    let mut svm = LiteSVM::new();
    let bytes = include_bytes!("../../../target/deploy/pulso.so");
    svm.add_program(program_id, bytes).unwrap();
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
    let blockhash = svm.latest_blockhash();
    let msg = Message::new_with_blockhash(&[instruction], Some(&payer.pubkey()), &blockhash);
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &[payer]).unwrap();
    let result = svm.send_transaction(tx);
    if let Err(err) = &result {
        panic!("transaction failed: {err:?}");
    }
}

fn market_pda(creator: &Pubkey, question: &str) -> (Pubkey, Pubkey, [u8; 32]) {
    let question_hash = pulso::hash_question(question);
    let (market, _) = Pubkey::find_program_address(
        &[b"market", creator.as_ref(), question_hash.as_ref()],
        &pulso::id(),
    );
    let (vault, _) = Pubkey::find_program_address(&[b"vault", market.as_ref()], &pulso::id());
    (market, vault, question_hash)
}

fn position_pda(market: &Pubkey, bettor: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(
        &[b"position", market.as_ref(), bettor.as_ref()],
        &pulso::id(),
    )
    .0
}

#[test]
fn yes_bettor_takes_the_pot() {
    let (mut svm, creator) = start();
    let question = "Will the demo settle on devnet?";
    let (market, vault, question_hash) = market_pda(&creator.pubkey(), question);
    let close_unix = 1_700_000_000 + 120;

    send(
        &mut svm,
        &creator,
        Instruction::new_with_bytes(
            pulso::id(),
            &pulso::instruction::CreateMarket {
                question_hash,
                question: question.to_string(),
                close_unix,
            }
            .data(),
            pulso::accounts::CreateMarket {
                creator: creator.pubkey(),
                market,
                vault,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        ),
    );

    let yes = Keypair::new();
    let no = Keypair::new();
    svm.airdrop(&yes.pubkey(), 2_000_000_000).unwrap();
    svm.airdrop(&no.pubkey(), 2_000_000_000).unwrap();

    let bet = |svm: &mut LiteSVM, bettor: &Keypair, side: u8, amount: u64| {
        let position = position_pda(&market, &bettor.pubkey());
        send(
            svm,
            bettor,
            Instruction::new_with_bytes(
                pulso::id(),
                &pulso::instruction::Bet { side, amount }.data(),
                pulso::accounts::Bet {
                    bettor: bettor.pubkey(),
                    market,
                    vault,
                    position,
                    system_program: system_program::ID,
                }
                .to_account_metas(None),
            ),
        );
    };

    bet(&mut svm, &yes, pulso::SIDE_YES, 1_000_000_000);
    bet(&mut svm, &no, pulso::SIDE_NO, 500_000_000);

    let yes_before = svm.get_balance(&yes.pubkey()).unwrap();
    warp(&mut svm, close_unix);

    send(
        &mut svm,
        &creator,
        Instruction::new_with_bytes(
            pulso::id(),
            &pulso::instruction::Resolve {
                outcome: pulso::OUTCOME_YES,
            }
            .data(),
            pulso::accounts::Resolve {
                creator: creator.pubkey(),
                market,
            }
            .to_account_metas(None),
        ),
    );

    let position = position_pda(&market, &yes.pubkey());
    send(
        &mut svm,
        &yes,
        Instruction::new_with_bytes(
            pulso::id(),
            &pulso::instruction::Claim {}.data(),
            pulso::accounts::Claim {
                bettor: yes.pubkey(),
                market,
                vault,
                position,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        ),
    );

    let yes_after = svm.get_balance(&yes.pubkey()).unwrap();
    let gained = yes_after - yes_before;
    assert!(
        gained > 1_400_000_000,
        "winner should receive both sides, gained {gained}"
    );
}

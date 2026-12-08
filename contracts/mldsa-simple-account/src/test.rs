extern crate std;

use crate::{test_vectors as v, MlDsaAccount, MlDsaAccountClient};
use soroban_sdk::{Address, Bytes, BytesN, Env, IntoVal, InvokeError, Vec};

fn hex<const N: usize>(e: &Env, s: &str) -> BytesN<N> {
    let raw: std::vec::Vec<u8> = (0..s.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap())
        .collect();
    Bytes::from_slice(e, &raw).try_into().unwrap()
}

fn setup() -> (Env, Address) {
    let e = Env::default();
    let pk: BytesN<1952> = hex(&e, v::PUBLIC_KEY);
    let id = e.register(MlDsaAccount, (pk,));
    (e, id)
}

fn check_auth(e: &Env, account: &Address, payload: &BytesN<32>, sig: &BytesN<3309>) -> bool {
    e.try_invoke_contract_check_auth::<InvokeError>(account, payload, sig.into_val(e), &Vec::new(e))
        .is_ok()
}

#[test]
fn constructor_stores_the_public_key() {
    let (e, id) = setup();
    let client = MlDsaAccountClient::new(&e, &id);
    assert_eq!(client.public_key(), hex::<1952>(&e, v::PUBLIC_KEY));
}

#[test]
fn valid_signature_is_accepted() {
    let (e, id) = setup();
    assert!(check_auth(&e, &id, &hex(&e, v::PAYLOAD), &hex(&e, v::SIGNATURE)));
}

#[test]
fn signature_over_another_payload_is_rejected() {
    let (e, id) = setup();
    let other: BytesN<32> = e.crypto().sha256(&Bytes::from_slice(&e, b"another payload")).to_bytes();
    assert!(!check_auth(&e, &id, &other, &hex(&e, v::SIGNATURE)));
}

#[test]
fn signature_by_another_key_is_rejected() {
    let (e, id) = setup();
    assert!(!check_auth(&e, &id, &hex(&e, v::PAYLOAD), &hex(&e, v::SIGNATURE_BY_OTHER_KEY)));
}

#[test]
fn signature_with_a_context_string_is_rejected() {
    // The account verifies with an empty context, so a signer that set one fails.
    let (e, id) = setup();
    assert!(!check_auth(&e, &id, &hex(&e, v::PAYLOAD), &hex(&e, v::SIGNATURE_WITH_CONTEXT)));
}

#[test]
fn flipped_bit_is_rejected() {
    let (e, id) = setup();
    let mut raw: [u8; 3309] = hex::<3309>(&e, v::SIGNATURE).to_array();
    raw[100] ^= 0x01;
    assert!(!check_auth(&e, &id, &hex(&e, v::PAYLOAD), &BytesN::from_array(&e, &raw)));
}

#[test]
fn wrong_signature_type_is_rejected() {
    // A 64-byte Ed25519-sized value does not decode as BytesN<3309>.
    let (e, id) = setup();
    let short = BytesN::from_array(&e, &[7u8; 64]);
    let res = e.try_invoke_contract_check_auth::<InvokeError>(&id, &hex(&e, v::PAYLOAD), short.into_val(&e), &Vec::new(&e));
    assert!(res.is_err());
}

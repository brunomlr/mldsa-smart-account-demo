extern crate std;

use crate::{test_vectors as v, Error, MlDsaVerifier, MlDsaVerifierClient, SigData};
use soroban_sdk::{
    xdr::{FromXdr, ToXdr},
    Bytes, BytesN, Env, Vec,
};

fn hex(e: &Env, s: &str) -> Bytes {
    let raw: std::vec::Vec<u8> = (0..s.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap())
        .collect();
    Bytes::from_slice(e, &raw)
}

struct Setup<'a> {
    e: Env,
    client: MlDsaVerifierClient<'a>,
    digest: Bytes,
    key_data: BytesN<32>,
}

fn setup<'a>() -> Setup<'a> {
    let e = Env::default();
    let id = e.register(MlDsaVerifier, ());
    let client = MlDsaVerifierClient::new(&e, &id);
    let digest = hex(&e, v::DIGEST);
    let key_data = hex(&e, v::KEY_DATA).try_into().unwrap();
    Setup { e, client, digest, key_data }
}

fn sig_data(e: &Env, public_key: Bytes, signature: Bytes) -> Bytes {
    SigData { public_key, signature }.to_xdr(e)
}

#[test]
fn valid_signature_verifies() {
    let s = setup();
    let sig = hex(&s.e, v::SIG_DATA);
    assert!(s.client.verify(&s.digest, &s.key_data, &sig));
}

#[test]
fn generated_sig_data_matches_the_contract_encoding() {
    // The TypeScript encoder and the contract type produce identical XDR.
    let s = setup();
    let ours = sig_data(&s.e, hex(&s.e, v::PUBLIC_KEY), hex(&s.e, v::SIGNATURE));
    assert_eq!(ours, hex(&s.e, v::SIG_DATA));
}

#[test]
fn wrong_key_fingerprint_returns_false() {
    let s = setup();
    let other: BytesN<32> = s.e.crypto().sha256(&Bytes::from_slice(&s.e, b"another key")).to_bytes();
    let sig = hex(&s.e, v::SIG_DATA);
    assert!(!s.client.verify(&s.digest, &other, &sig));
}

#[test]
fn wrong_public_key_length_is_rejected() {
    let s = setup();
    let pk = hex(&s.e, v::PUBLIC_KEY).slice(..1951);
    let sig = sig_data(&s.e, pk, hex(&s.e, v::SIGNATURE));
    let res = s.client.try_verify(&s.digest, &s.key_data, &sig);
    assert_eq!(res, Err(Ok(Error::PublicKeyLength.into())));
}

#[test]
fn wrong_signature_length_is_rejected() {
    let s = setup();
    let signature = hex(&s.e, v::SIGNATURE).slice(..3308);
    let sig = sig_data(&s.e, hex(&s.e, v::PUBLIC_KEY), signature);
    let res = s.client.try_verify(&s.digest, &s.key_data, &sig);
    assert_eq!(res, Err(Ok(Error::SignatureLength.into())));
}

// A signature that does not verify makes the ML-DSA host function trap with
// Error(Crypto, InvalidInput); the host function has no boolean form.

#[test]
#[should_panic(expected = "Error(Crypto, InvalidInput)")]
fn tampered_signature_traps() {
    let s = setup();
    let decoded = SigData::from_xdr(&s.e, &hex(&s.e, v::SIG_DATA)).unwrap();
    let mut signature = decoded.signature.clone();
    signature.set(100, signature.get(100).unwrap() ^ 0x01);
    let sig = sig_data(&s.e, decoded.public_key, signature);
    s.client.verify(&s.digest, &s.key_data, &sig);
}

#[test]
#[should_panic(expected = "Error(Crypto, InvalidInput)")]
fn wrong_context_traps() {
    let s = setup();
    let sig = hex(&s.e, v::SIG_DATA_WRONG_CONTEXT);
    s.client.verify(&s.digest, &s.key_data, &sig);
}

#[test]
#[should_panic(expected = "Error(Crypto, InvalidInput)")]
fn signature_over_another_digest_traps() {
    let s = setup();
    let other = s.e.crypto().sha256(&Bytes::from_slice(&s.e, b"other")).to_bytes().into();
    s.client.verify(&other, &s.key_data, &hex(&s.e, v::SIG_DATA));
}

#[test]
fn wrong_digest_length_is_rejected() {
    let s = setup();
    let short = s.digest.slice(..31);
    let res = s.client.try_verify(&short, &s.key_data, &hex(&s.e, v::SIG_DATA));
    assert_eq!(res, Err(Ok(Error::DigestLength.into())));
}

#[test]
fn sig_data_of_another_type_is_rejected() {
    // Valid XDR, but of a plain Bytes value rather than the SigData struct.
    let s = setup();
    let wrong = hex(&s.e, v::SIGNATURE).to_xdr(&s.e);
    let res = s.client.try_verify(&s.digest, &s.key_data, &wrong);
    assert_eq!(res, Err(Ok(Error::SigDataEncoding.into())));
}

#[test]
fn canonical_key_is_the_fingerprint() {
    let s = setup();
    let expected: Bytes = s.key_data.clone().into();
    assert_eq!(s.client.canonicalize_key(&s.key_data), expected);
    let batch = s.client.batch_canonicalize_key(&Vec::from_array(&s.e, [s.key_data.clone()]));
    assert_eq!(batch, Vec::from_array(&s.e, [expected]));
}


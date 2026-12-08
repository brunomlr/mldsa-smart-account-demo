#![cfg(test)]
extern crate std;

use ml_dsa::{Keypair, MlDsa65, Seed, SigningKey};
use soroban_sdk::{
    testutils::{Address as _, BytesN as _},
    token::{StellarAssetClient, TokenClient},
    vec,
    xdr::{
        self, HashIdPreimage, HashIdPreimageSorobanAuthorization, InvokeContractArgs, Limits,
        ScSymbol, SorobanAddressCredentials, SorobanAuthorizationEntry,
        SorobanAuthorizedFunction, SorobanAuthorizedInvocation, SorobanCredentials, WriteXdr,
    },
    Address, Bytes, BytesN, Env, Error, IntoVal, TryFromVal, Val,
};

use crate::{test_vectors as v, MlDsaAccount, MlDsaAccountClient};

/// An ML-DSA-65 key derived from a fixed seed, so the tests are reproducible.
struct Key {
    signing: ml_dsa::ExpandedSigningKey<MlDsa65>,
    public: [u8; 1952],
}

fn key(seed: u8) -> Key {
    let sk = SigningKey::<MlDsa65>::from_seed(&Seed::from([seed; 32]));
    let public: [u8; 1952] = sk.verifying_key().encode().into();
    Key { signing: sk.expanded_key().clone(), public }
}

/// Pure ML-DSA-65 over the payload with an empty context, as the account expects.
fn sign_with_context(e: &Env, key: &Key, payload: &[u8; 32], context: &[u8]) -> BytesN<3309> {
    let sig: [u8; 3309] = key.signing.sign_deterministic(payload, context).unwrap().encode().into();
    BytesN::from_array(e, &sig)
}

fn sign(e: &Env, key: &Key, payload: &[u8; 32]) -> BytesN<3309> {
    sign_with_context(e, key, payload, b"")
}

fn deploy(e: &Env, key: &Key) -> Address {
    let public_key = BytesN::from_array(e, &key.public);
    e.register(MlDsaAccount, (public_key,))
}

/// `__check_auth` can't be called directly; this test utility calls it the way
/// the host does during `require_auth`.
fn check_auth(e: &Env, account: &Address, payload: &BytesN<32>, signature: Val) -> Result<(), Result<Error, soroban_sdk::InvokeError>> {
    e.try_invoke_contract_check_auth::<Error>(account, payload, signature, &vec![e])
}

/// The host's error when ML-DSA verification fails: Error(Crypto, InvalidInput).
fn crypto_invalid_input() -> Error {
    Error::from_type_and_code(xdr::ScErrorType::Crypto, xdr::ScErrorCode::InvalidInput)
}

#[test]
fn constructor_stores_the_public_key() {
    let e = Env::default();
    let k = key(1);
    let account = deploy(&e, &k);
    assert_eq!(MlDsaAccountClient::new(&e, &account).public_key(), BytesN::from_array(&e, &k.public));
}

#[test]
fn valid_signature_is_accepted() {
    let e = Env::default();
    let k = key(1);
    let account = deploy(&e, &k);
    let payload = BytesN::<32>::random(&e);
    let signature = sign(&e, &k, &payload.to_array());
    check_auth(&e, &account, &payload, signature.into_val(&e)).unwrap();
}

#[test]
fn signature_over_another_payload_is_rejected() {
    let e = Env::default();
    let k = key(1);
    let account = deploy(&e, &k);
    let payload = BytesN::<32>::random(&e);
    let signature = sign(&e, &k, &[9u8; 32]);
    assert_eq!(check_auth(&e, &account, &payload, signature.into_val(&e)), Err(Ok(crypto_invalid_input())));
}

#[test]
fn signature_by_another_key_is_rejected() {
    let e = Env::default();
    let account = deploy(&e, &key(1));
    let payload = BytesN::<32>::random(&e);
    let signature = sign(&e, &key(2), &payload.to_array());
    assert_eq!(check_auth(&e, &account, &payload, signature.into_val(&e)), Err(Ok(crypto_invalid_input())));
}

#[test]
fn signature_with_a_context_string_is_rejected() {
    // The account verifies with an empty context, so a signer that sets one fails.
    let e = Env::default();
    let k = key(1);
    let account = deploy(&e, &k);
    let payload = BytesN::<32>::random(&e);
    let signature = sign_with_context(&e, &k, &payload.to_array(), b"some-context");
    assert_eq!(check_auth(&e, &account, &payload, signature.into_val(&e)), Err(Ok(crypto_invalid_input())));
}

#[test]
fn flipped_bit_is_rejected() {
    let e = Env::default();
    let k = key(1);
    let account = deploy(&e, &k);
    let payload = BytesN::<32>::random(&e);
    let mut raw = sign(&e, &k, &payload.to_array()).to_array();
    raw[100] ^= 0x01;
    let signature = BytesN::from_array(&e, &raw);
    assert_eq!(check_auth(&e, &account, &payload, signature.into_val(&e)), Err(Ok(crypto_invalid_input())));
}

#[test]
fn wrong_signature_type_is_rejected() {
    // A 64-byte, Ed25519-sized value does not convert to BytesN<3309>, so the
    // contract's entry point fails before __check_auth runs.
    let e = Env::default();
    let account = deploy(&e, &key(1));
    let payload = BytesN::<32>::random(&e);
    let short = BytesN::<64>::random(&e);
    let conversion = Error::from_type_and_code(xdr::ScErrorType::WasmVm, xdr::ScErrorCode::InvalidAction);
    assert_eq!(check_auth(&e, &account, &payload, short.into_val(&e)), Err(Ok(conversion)));
}

#[test]
fn signature_from_the_javascript_client_is_accepted() {
    // test_vectors.rs is made by @noble/post-quantum, the library the client
    // script uses, so the host accepts exactly what the client produces.
    let e = Env::default();
    let public_key: BytesN<1952> = hex(&e, v::PUBLIC_KEY);
    let account = e.register(MlDsaAccount, (public_key,));
    let payload: BytesN<32> = hex(&e, v::PAYLOAD);
    let signature: BytesN<3309> = hex(&e, v::SIGNATURE);
    check_auth(&e, &account, &payload, signature.into_val(&e)).unwrap();
}

#[test]
fn token_transfer_is_authorized_by_an_ml_dsa_signature() {
    // The full path: a Stellar Asset Contract's `transfer` calls require_auth
    // on the account, and the host runs __check_auth with a real authorization
    // entry, signature payload and nonce.
    let e = Env::default();
    let k = key(1);
    let account = deploy(&e, &k);
    let recipient = Address::generate(&e);

    let issuer = Address::generate(&e);
    let sac = e.register_stellar_asset_contract_v2(issuer);
    e.mock_all_auths();
    StellarAssetClient::new(&e, &sac.address()).mint(&account, &1_000);
    e.set_auths(&[]);

    let token = TokenClient::new(&e, &sac.address());
    let args = vec![&e, account.into_val(&e), recipient.into_val(&e), 300_i128.into_val(&e)];
    let entry = signed_entry(&e, &k, &account, &sac.address(), "transfer", args, 1, 1_000);
    e.set_auths(&[entry.clone()]);
    token.transfer(&account, &recipient, &300);
    assert_eq!(token.balance(&account), 700);
    assert_eq!(token.balance(&recipient), 300);

    // The same entry again: the host rejects the reused nonce.
    e.set_auths(&[entry]);
    assert!(token.try_transfer(&account, &recipient, &300).is_err());
    assert_eq!(token.balance(&account), 700);
}

/// An authorization entry for `contract.function(args)` signed by `key`, the
/// way a client builds one (legacy address credentials).
#[allow(clippy::too_many_arguments)]
fn signed_entry(
    e: &Env,
    key: &Key,
    account: &Address,
    contract: &Address,
    function: &str,
    args: soroban_sdk::Vec<Val>,
    nonce: i64,
    expiration_ledger: u32,
) -> SorobanAuthorizationEntry {
    let invocation = SorobanAuthorizedInvocation {
        function: SorobanAuthorizedFunction::ContractFn(InvokeContractArgs {
            contract_address: contract.into(),
            function_name: ScSymbol(function.try_into().unwrap()),
            args: args
                .iter()
                .map(|a| xdr::ScVal::try_from_val(e, &a).unwrap())
                .collect::<std::vec::Vec<_>>()
                .try_into()
                .unwrap(),
        }),
        sub_invocations: Default::default(),
    };
    let preimage = HashIdPreimage::SorobanAuthorization(HashIdPreimageSorobanAuthorization {
        network_id: xdr::Hash(e.ledger().network_id().to_array()),
        nonce,
        signature_expiration_ledger: expiration_ledger,
        invocation: invocation.clone(),
    });
    let payload = e.crypto().sha256(&Bytes::from_slice(e, &preimage.to_xdr(Limits::none()).unwrap()));
    let signature = sign(e, key, &payload.to_array());
    SorobanAuthorizationEntry {
        credentials: SorobanCredentials::Address(SorobanAddressCredentials {
            address: account.into(),
            nonce,
            signature_expiration_ledger: expiration_ledger,
            signature: xdr::ScVal::try_from_val(e, &IntoVal::<Env, Val>::into_val(&signature, e)).unwrap(),
        }),
        root_invocation: invocation,
    }
}

fn hex<const N: usize>(e: &Env, s: &str) -> BytesN<N> {
    let raw: std::vec::Vec<u8> = (0..s.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap())
        .collect();
    Bytes::from_slice(e, &raw).try_into().unwrap()
}

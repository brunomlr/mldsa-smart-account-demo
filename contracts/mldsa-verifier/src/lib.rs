//! ML-DSA-65 verifier for OpenZeppelin smart accounts (stellar-contracts v0.9.0-rc.1).
//!
//! An account names this contract in a `Signer::External(verifier, key_data)`
//! entry. When the account checks authorization it calls
//! `verify(hash, key_data, sig_data)` here.
//!
//! Wire format, shared with the Starseal, Perch and Nido verifiers:
//! - `key_data`: SHA-256 of the 1,952-byte ML-DSA-65 public key (32 bytes).
//!   The account caps external key data at 256 bytes, so it stores this
//!   fingerprint and every signature carries the full key.
//! - `sig_data`: XDR of [`SigData`] `{ public_key, signature }`.
//! - The signature is pure ML-DSA-65 (FIPS 204) over the 32-byte digest the
//!   account passes as `hash`, with the context string [`CONTEXT`].
//!
//! Results:
//! - Malformed input traps with an [`Error`].
//! - A public key whose SHA-256 differs from `key_data` returns `false`.
//! - A well-formed signature that does not verify traps inside the host
//!   function, which has no boolean form.
//! - Otherwise `verify` returns `true`.
//!
//! The contract has no storage, no admin and no upgrade entry point.
//! Testnet demo code. Not audited.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, panic_with_error, xdr::FromXdr, Bytes,
    BytesN, Env, Vec,
};

/// FIPS 204 context string bound into every signature.
pub const CONTEXT: &[u8] = b"nido-mldsa-v1";

pub const DIGEST_LEN: u32 = 32;
pub const PUBLIC_KEY_LEN: u32 = 1952;
pub const SIGNATURE_LEN: u32 = 3309;

/// What a signer submits as `sig_data`, XDR-encoded.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SigData {
    /// Encoded ML-DSA-65 public key. Its SHA-256 is the signer's `key_data`.
    pub public_key: Bytes,
    /// Encoded ML-DSA-65 signature over the 32-byte digest.
    pub signature: Bytes,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// `hash` is not 32 bytes.
    DigestLength = 1,
    /// `sig_data` is XDR of another type. (Bytes that are not XDR at all
    /// trap in the host's decoder before this check.)
    SigDataEncoding = 2,
    /// The public key is not 1,952 bytes.
    PublicKeyLength = 3,
    /// The signature is not 3,309 bytes.
    SignatureLength = 4,
}

#[contract]
pub struct MlDsaVerifier;

#[contractimpl]
impl MlDsaVerifier {
    /// Checks that `sig_data` proves the key fingerprinted by `key_data`
    /// signed `hash`.
    pub fn verify(e: Env, hash: Bytes, key_data: BytesN<32>, sig_data: Bytes) -> bool {
        if hash.len() != DIGEST_LEN {
            panic_with_error!(&e, Error::DigestLength);
        }
        let sig = SigData::from_xdr(&e, &sig_data)
            .unwrap_or_else(|_| panic_with_error!(&e, Error::SigDataEncoding));
        let public_key: BytesN<1952> = sig
            .public_key
            .try_into()
            .unwrap_or_else(|_| panic_with_error!(&e, Error::PublicKeyLength));
        let signature: BytesN<3309> = sig
            .signature
            .try_into()
            .unwrap_or_else(|_| panic_with_error!(&e, Error::SignatureLength));

        if e.crypto().sha256(public_key.as_ref()).to_bytes() != key_data {
            return false;
        }

        // Traps if the signature does not verify.
        e.crypto().ml_dsa_65_verify(&public_key, &hash, &signature, &Bytes::from_slice(&e, CONTEXT));
        true
    }

    /// The canonical form of a signer's key is the fingerprint itself: each
    /// public key has exactly one encoding, so exactly one SHA-256.
    pub fn canonicalize_key(_e: Env, key_data: BytesN<32>) -> Bytes {
        key_data.into()
    }

    /// [`Self::canonicalize_key`] for each key, in input order.
    pub fn batch_canonicalize_key(e: Env, key_data: Vec<BytesN<32>>) -> Vec<Bytes> {
        Vec::from_iter(&e, key_data.iter().map(Bytes::from))
    }
}

#[cfg(test)]
mod test;
#[cfg(test)]
mod test_vectors;

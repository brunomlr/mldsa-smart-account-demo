//! A minimal account contract controlled by one ML-DSA-65 key.
//!
//! The ML-DSA-65 counterpart of soroban-examples `simple_account`: the
//! constructor stores a public key, and `__check_auth` accepts an
//! authorization only when it carries a valid ML-DSA-65 signature of the
//! signature payload by that key.
//!
//! - Public key: 1,952 bytes, FIPS 204 encoding, kept in instance storage.
//!   Every authorization extends the instance's TTL (and the code's), so an
//!   account in use stays live.
//! - Signature: 3,309 bytes, pure ML-DSA-65 (FIPS 204) over the 32-byte
//!   signature payload, with an empty context string.
//!
//! The contract has no admin, no key rotation and no upgrade entry point.
//! Testnet example code. Not audited.
#![no_std]

use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contracterror, contractimpl, contracttype,
    crypto::Hash,
    Bytes, BytesN, Env, Vec,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// No public key in storage. Unreachable after the constructor ran.
    NotInitialized = 1,
}

/// About one day of ledgers at 5 seconds per ledger.
const DAY_IN_LEDGERS: u32 = 17_280;
/// The TTL an authorization extends the instance and code to.
const TTL_EXTEND_TO: u32 = 7 * DAY_IN_LEDGERS;
/// Extend only when less than this many ledgers remain, so most calls pay no
/// extension rent (the same values as the soroban-examples token contract).
const TTL_THRESHOLD: u32 = TTL_EXTEND_TO - DAY_IN_LEDGERS;

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Owner,
}

#[contract]
pub struct MlDsaAccount;

#[contractimpl]
impl MlDsaAccount {
    /// Runs once, at deployment. Stores the owner's ML-DSA-65 public key.
    pub fn __constructor(env: Env, public_key: BytesN<1952>) {
        env.storage().instance().set(&DataKey::Owner, &public_key);
    }

    /// The owner's public key.
    pub fn public_key(env: Env) -> Result<BytesN<1952>, Error> {
        env.storage().instance().get(&DataKey::Owner).ok_or(Error::NotInitialized)
    }
}

#[contractimpl]
impl CustomAccountInterface for MlDsaAccount {
    type Signature = BytesN<3309>;
    type Error = Error;

    /// Called by the host for every `require_auth` on this contract's address.
    ///
    /// `signature_payload` is the SHA-256 of the authorization entry's
    /// preimage: network id, nonce, expiration ledger and invocation tree,
    /// plus this account's address for `SOROBAN_CREDENTIALS_ADDRESS_V2`
    /// entries (CAP-71). The host rejects a reused nonce and an expired entry.
    ///
    /// This account allows any call the owner signs, including contract
    /// deployments, so it does not inspect `auth_contexts`.
    fn __check_auth(
        env: Env,
        signature_payload: Hash<32>,
        signature: BytesN<3309>,
        _auth_contexts: Vec<Context>,
    ) -> Result<(), Error> {
        let public_key: BytesN<1952> = env
            .storage()
            .instance()
            .get(&DataKey::Owner)
            .ok_or(Error::NotInitialized)?;

        // Traps if the signature does not verify.
        env.crypto().ml_dsa_65_verify(
            &public_key,
            &signature_payload.into(),
            &signature,
            &Bytes::new(&env),
        );

        env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
        Ok(())
    }
}

#[cfg(test)]
mod test;
#[cfg(test)]
mod test_vectors;

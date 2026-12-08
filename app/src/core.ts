// Everything on-chain comes from packages/core; the SDK is re-exported only for
// types, XDR decoding and address validation.
export * from '@mldsa-demo/core';
export { Address, Contract, StrKey, xdr } from '@stellar/stellar-sdk';

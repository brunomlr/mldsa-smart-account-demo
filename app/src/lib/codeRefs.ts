// Which library declarations performed each step. The app shows them, cut
// from packages/core/src at build time.

export interface CodeRef {
  file: string; // file name in packages/core/src
  name: string;
}

export const STEP_CODE: Record<number, CodeRef[]> = {
  2: [
    { file: 'keys.ts', name: 'generatePhrase' },
    { file: 'keys.ts', name: 'deriveKeys' },
    { file: 'keys.ts', name: 'sep5Key' },
    { file: 'mldsa.ts', name: 'mldsaFingerprint' },
  ],
  3: [
    { file: 'network.ts', name: 'fundWithFriendbot' },
    { file: 'transfer.ts', name: 'xlmBalance' },
  ],
  4: [
    { file: 'signers.ts', name: 'mldsaAccountSigner' },
    { file: 'account.ts', name: 'externalSigner' },
    { file: 'account.ts', name: 'deploySmartAccount' },
    { file: 'tx.ts', name: 'deployContract' },
    { file: 'account.ts', name: 'getContextRule' },
  ],
  5: [
    { file: 'transfer.ts', name: 'transferFromClassic' },
    { file: 'transfer.ts', name: 'transferOp' },
    { file: 'tx.ts', name: 'submitOp' },
  ],
  6: [
    { file: 'pipeline.ts', name: 'runSmartAccountCall' },
    { file: 'pipeline.ts', name: 'prepareSmartAccountCall' },
    { file: 'pipeline.ts', name: 'signSmartAccountAuth' },
    { file: 'account.ts', name: 'authDigest' },
    { file: 'account.ts', name: 'authDigestPreimage' },
    { file: 'mldsa.ts', name: 'mldsaSign' },
    { file: 'mldsa.ts', name: 'encodeMldsaSigData' },
    { file: 'account.ts', name: 'authPayload' },
    { file: 'pipeline.ts', name: 'assembleSignedCall' },
    { file: 'pipeline.ts', name: 'signAndSubmit' },
    { file: 'tx.ts', name: 'feeSplit' },
    { file: 'tx.ts', name: 'transactionCpu' },
  ],
  7: [
    { file: 'signers.ts', name: 'ed25519AccountSigner' },
    { file: 'account.ts', name: 'deploySmartAccount' },
    { file: 'pipeline.ts', name: 'runSmartAccountCall' },
    { file: 'tx.ts', name: 'feeSplit' },
    { file: 'tx.ts', name: 'rentChanges' },
  ],
  8: [
    { file: 'account.ts', name: 'addSignerOp' },
    { file: 'pipeline.ts', name: 'runSmartAccountCall' },
    { file: 'account.ts', name: 'authPayload' },
    { file: 'account.ts', name: 'compareScVal' },
    { file: 'pipeline.ts', name: 'simulateSmartAccountCall' },
  ],
};

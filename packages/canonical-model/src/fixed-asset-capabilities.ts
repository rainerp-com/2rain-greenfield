/**
 * FIXED-ASSETS-WIRING-1: what the ledger engine's four fixed-asset
 * capabilities accept: their steps, capability ids and argument keys. The
 * company page (domain bookkeeping) and the gateway's executor and review
 * both read this one contract, so the generic gateway code imports no
 * first-party module.
 */
export const FIXED_ASSET_STEPS = [
  'accounts',
  'register',
  'run',
  'dispose',
] as const;
export type FixedAssetStep = (typeof FIXED_ASSET_STEPS)[number];

export const FIXED_ASSET_CAPABILITY_IDS: Readonly<
  Record<FixedAssetStep, string>
> = Object.freeze({
  accounts: 'northstar.ledger:capability.ledger_fixed_asset_accounts',
  register: 'northstar.ledger:capability.ledger_fixed_asset_register',
  run: 'northstar.ledger:capability.ledger_fixed_asset_run',
  dispose: 'northstar.ledger:capability.ledger_fixed_asset_dispose',
});

/** The argument keys of each step, in input order. */
export const FIXED_ASSET_ARGUMENTS: Readonly<
  Record<FixedAssetStep, readonly string[]>
> = Object.freeze({
  accounts: [
    'accumulatedAccountCode',
    'expenseAccountCode',
    'disposalAccountCode',
  ],
  register: [
    'description',
    'entryNumber',
    'lineNumber',
    'inService',
    'lifeMonths',
    'residual',
    'withdrawAssetNumber',
    // WEAR-1: or a way of wear, for one asset or for what is new on an account,
    // with the seal of what was read. The company page asks none of them.
    'wearAccountCode',
    'wearAssetNumber',
    'wearWay',
    'wearRate',
    'wearHalfFirst',
    'wearSeen',
  ],
  run: ['month', 'digest', 'reverseAssetNumber'],
  dispose: [
    'assetNumber',
    'date',
    'proceeds',
    'proceedsAccountCode',
    'expectedGain',
  ],
});

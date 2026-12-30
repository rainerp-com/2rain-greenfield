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
];
export const FIXED_ASSET_CAPABILITY_IDS = Object.freeze({
    accounts: 'northstar.ledger:capability.ledger_fixed_asset_accounts',
    register: 'northstar.ledger:capability.ledger_fixed_asset_register',
    run: 'northstar.ledger:capability.ledger_fixed_asset_run',
    dispose: 'northstar.ledger:capability.ledger_fixed_asset_dispose',
});
/** The argument keys of each step, in input order. */
export const FIXED_ASSET_ARGUMENTS = Object.freeze({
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

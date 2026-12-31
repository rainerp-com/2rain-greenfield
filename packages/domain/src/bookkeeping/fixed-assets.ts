import {
  FIXED_ASSET_CAPABILITY_IDS,
  FIXED_ASSET_STEPS,
  type FixedAssetStep,
} from '../../../canonical-model/src/fixed-asset-capabilities.js';

/**
 * FIXED-ASSETS-WIRING-1: the fixed-asset register (FIXED-ASSETS-1, migration
 * `fixed_asset_register`) reached from the company page. Four
 * confirmation-class operations on the company record, each run by its own
 * ledger capability (migration `fixed_asset_gateway` holds every check) under
 * one of three permissions, named for the engine's own: configure (choose the
 * company's fixed-asset accounts; put a posted cost line in service), depreciate
 * (confirm a month's run, or reverse one asset's month: the company page holds
 * at most 24 Tasks, so both share one) and dispose. Every input is
 * text: accounts by code, the cost line by the entry number the journal shows,
 * an asset by its number, amounts as decimals. Nothing here names an
 * owner-built record type: the asset is its own record until a later packet
 * lets an owner-built record be declared its source (owner ruling B). The
 * register Task also takes back an asset put in service by mistake
 * (withdrawal, owner ruling C), as the run Task also reverses a month.
 */
const PERMISSION_OF: Readonly<
  Record<FixedAssetStep, 'configure' | 'depreciate' | 'dispose'>
> = Object.freeze({
  accounts: 'configure',
  register: 'configure',
  run: 'depreciate',
  dispose: 'dispose',
});

const LABELS: Readonly<Record<FixedAssetStep, string>> = Object.freeze({
  accounts: 'Set fixed asset accounts',
  register: 'Put asset in service',
  run: 'Depreciate fixed assets',
  dispose: 'Dispose of asset',
});

export function bookkeepingFixedAssetIds(namespace: string) {
  return {
    operations: FIXED_ASSET_STEPS.map((step) => ({
      step,
      operationId: `${namespace}:operation.bookkeeping_fixed_asset_${step}`,
      capabilityId: FIXED_ASSET_CAPABILITY_IDS[step],
      permissionId: `${namespace}:permission.bookkeeping_fixed_asset_${PERMISSION_OF[step]}`,
      label: LABELS[step],
    })),
    permissions: [
      {
        permissionId: `${namespace}:permission.bookkeeping_fixed_asset_configure`,
        label:
          'Choose fixed asset accounts, put assets in service and take one back',
      },
      {
        permissionId: `${namespace}:permission.bookkeeping_fixed_asset_depreciate`,
        label: 'Depreciate fixed assets and reverse a depreciation',
      },
      {
        permissionId: `${namespace}:permission.bookkeeping_fixed_asset_dispose`,
        label: 'Dispose of fixed assets',
      },
    ],
  } as const;
}

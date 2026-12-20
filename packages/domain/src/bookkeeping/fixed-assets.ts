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

type Id = (kind: string, name: string) => string;

/** assetNumber -> asset_number (canonical IDs are lower case). */
const snake = (name: string) =>
  name.replace(/[A-Z]/gu, (c) => '_' + c.toLowerCase());

const INPUTS: Readonly<
  Record<FixedAssetStep, readonly (readonly [string, string, boolean?])[]>
> = Object.freeze({
  accounts: [
    ['accumulatedAccountCode', 'Accumulated depreciation: account code'],
    ['expenseAccountCode', 'Depreciation expense: account code'],
    ['disposalAccountCode', 'Gain or loss on disposal: account code'],
  ],
  // Optional on the page so a withdrawal can leave them empty; the apply
  // requires each of them to put an asset in service.
  register: [
    ['description', 'Description', true],
    ['entryNumber', 'Purchase: journal entry number', true],
    ['lineNumber', 'Purchase: line number of the asset cost', true],
    ['inService', 'In service from (YYYY-MM-DD)', true],
    ['lifeMonths', 'Useful life in months', true],
    ['residual', 'Residual value (for example 100.00)', true],
    [
      'withdrawAssetNumber',
      'To take back an asset put in service by mistake instead: asset number (leave the rest empty)',
      true,
    ],
  ],
  run: [
    ['month', 'Month (YYYY-MM)'],
    ['digest', 'Review code (leave empty; the review fills it)', true],
    [
      'reverseAssetNumber',
      'To undo that month for one asset instead: asset number',
      true,
    ],
  ],
  dispose: [
    ['assetNumber', 'Asset number'],
    ['date', 'Disposed on (YYYY-MM-DD)'],
    ['proceeds', 'Sale proceeds (for example 700.00; empty if none)', true],
    ['proceedsAccountCode', 'Proceeds received into: account code', true],
    ['expectedGain', 'Gain or loss (leave empty; the review fills it)', true],
  ],
});

const DESCRIPTIONS: Readonly<Record<FixedAssetStep, string>> = Object.freeze({
  accounts:
    'Choose the accounts assets put in service from now on use: accumulated depreciation, depreciation expense, and gain or loss on disposal.',
  register:
    'Puts a bought asset in service from its posted purchase line on a fixed asset account. Nothing is posted; depreciation starts in the in-service month, which must be open. With only an asset number, takes back an asset put in service by mistake while none of it is depreciated (reverse its months first) or disposed of; its history is kept.',
  run: "Posts a month's straight-line depreciation for every asset due; the review lists each asset and amount. With an asset number, undoes that asset's latest posted month instead.",
  dispose:
    'Removes an asset from the books on a day, with any sale proceeds, once every earlier month is depreciated. The review shows the gain or loss.',
});

const ORDER: Readonly<Record<FixedAssetStep, number>> = Object.freeze({
  accounts: 200,
  register: 210,
  run: 220,
  dispose: 230,
});

/** The company page's fixed-asset Tasks, in the books Tasks' shape. */
export function bookkeepingFixedAssetActions(
  id: Id,
): Record<string, unknown>[] {
  return FIXED_ASSET_STEPS.map((step) => {
    const name = `bookkeeping_fixed_asset_${step}`;
    const inputId = (argument: string) =>
      id('input', `${name}_${snake(argument)}`);
    return {
      actionId: id('action', name),
      label: LABELS[step],
      description: DESCRIPTIONS[step],
      orderKey: ORDER[step],
      conditions: [],
      inputs: INPUTS[step].map(([argument, label, optional], index) => ({
        inputId: inputId(argument),
        label,
        orderKey: (index + 1) * 10,
        type: 'text',
        required: optional !== true,
      })),
      steps: [
        {
          stepId: id('step', name),
          operation: {
            kind: 'operationReference',
            schemaVersion: 'v6',
            targetId: id('operation', name),
          },
          bindings: [
            {
              path: ['recordId'],
              value: { source: 'record', field: 'recordId' },
            },
            {
              path: ['expectedRevision'],
              value: { source: 'record', field: 'revision' },
            },
            ...INPUTS[step].map(([argument]) => ({
              path: ['arguments', argument],
              value: { source: 'input', inputId: inputId(argument) },
            })),
          ],
        },
      ],
    };
  });
}

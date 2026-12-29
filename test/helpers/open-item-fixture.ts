/**
 * OPEN-ITEM-1 slices 1 and 2: tenant-declared receivables, built by Customize
 * patches and then given the open-item role as data. A "fee note" is a
 * debit-side item with lines; a "receipt" is a line-less credit-side item
 * with an entered amount; a "credit note" is a separate credit-side document
 * with lines, in its own number series. A "receipt application" moves an
 * amount from one receipt to fee notes, a "credit application" from one
 * credit note to fee notes. No Customize member declares the role yet, so
 * the test edits the authored package the patches produced: the generated
 * issue and void transitions become the core's issue and void operations,
 * an application type's create becomes the core's apply and its archive the
 * core's unapply, and its other generic operations go (the type is
 * capability owned).
 *
 * Fee notes and receipts are a test case only: every block is general
 * (rule 17), and nothing here is code under packages/.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  narrowAcknowledgementToDeclared,
  readUnboundPermissionAcknowledgementFor,
} from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  canonicalize,
  normalizeApplicationPackage,
  OPEN_ITEM_APPLY_CAPABILITY,
  OPEN_ITEM_CARRY_IN_CAPABILITY,
  OPEN_ITEM_ISSUE_CAPABILITY,
  OPEN_ITEM_UNAPPLY_CAPABILITY,
  OPEN_ITEM_VOID_CAPABILITY,
} from '../../packages/canonical-model/src/index.js';
import {
  compileApplicationRelease,
  DEFAULT_COMPILER_LIMITS,
  expectedActiveReleaseFrom,
  MODULE_COMPILER_PROFILE,
  type CompileResult,
} from '../../packages/compiler/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

export const NS = 'northstar.app';
const entity = (local: string) => `${NS}:entity.custom_${local}`;
const field = (local: string) => `${NS}:field.custom_${local}`;
const relation = (local: string) => `${NS}:relation.custom_${local}`;
const state = (local: string) => `${NS}:state.custom_${local}`;
export const operation = (local: string) => `${NS}:operation.custom_${local}`;
export const query = (local: string) => `${NS}:query.custom_${local}`;

export const ACCOUNT = entity('account');
/** OO-1: the company-owned counterparty type `companyOwnedAccount` builds instead. */
export const SUPPLIER = entity('supplier');
export const NOTE = entity('fee_note');
export const NOTE_LINES = entity('fee_note_lines');
export const RECEIPT = entity('receipt');
export const APPLICATION = entity('receipt_application');
export const CREDIT = entity('credit_note');
export const CREDIT_LINES = entity('credit_note_lines');
export const CREDIT_APPLICATION = entity('credit_application');
export const note = (local: string) => field(`fee_note_${local}`);
export const line = (local: string) => field(`fee_note_lines_${local}`);
export const receipt = (local: string) => field(`receipt_${local}`);
export const applied = (local: string) => field(`receipt_application_${local}`);
export const credit = (local: string) => field(`credit_note_${local}`);
export const creditLine = (local: string) =>
  field(`credit_note_lines_${local}`);
export const credited = (local: string) => field(`credit_application_${local}`);
export const NOTE_ACCOUNT = relation('fee_note_account');
export const NOTE_LINES_PARENT = relation('fee_note_lines_parent');
export const RECEIPT_ACCOUNT = relation('receipt_account');
export const APPLICATION_SOURCE = relation('receipt_application_receipt');
export const APPLICATION_TARGET = relation('receipt_application_fee_note');
export const CREDIT_ACCOUNT = relation('credit_note_account');
export const CREDIT_LINES_PARENT = relation('credit_note_lines_parent');
export const CREDIT_SOURCE = relation('credit_application_credit_note');
export const CREDIT_TARGET = relation('credit_application_fee_note');
export const ISSUE_NOTE = operation('fee_note_action_issue');
export const ISSUE_RECEIPT = operation('receipt_action_issue');
export const APPLY = operation('receipt_application_create');
/** The core's operations on one application type: its create and archive. */
export const UNAPPLY = operation('receipt_application_archive');
export const APPLY_CREDIT = operation('credit_application_create');
export const UNAPPLY_CREDIT = operation('credit_application_archive');
/** ACCT-DOC-CORE: issue the receipt and apply its total in one confirmation. */
export const ISSUE_APPLY_RECEIPT = operation('receipt_action_issue_apply');
export const NOTE_STOCK = line('stock');
/** DEFERRED-REVENUE-1: the fee note lines' recognition dates. */
export const NOTE_RECOGNIZE_FROM = line('recognize_from');
export const NOTE_RECOGNIZE_UNTIL = line('recognize_until');
export const NOTE_RECOGNITION_PERIODS = line('recognition_periods');
/** DEFERRED-REVENUE-1: the credit note's link to the invoice it credits. */
export const CREDIT_CREDITS_INVOICE = relation('credit_note_credits_invoice');
/** ACCT-DOC-CORE (BILL-CLAIM amendment 1): the fee note lines' stock links. */
export const PART = entity('part');
export const DELIVERY = entity('delivery');
export const NOTE_PART = relation('fee_note_lines_part');
export const NOTE_DELIVERY = relation('fee_note_lines_delivery');
export const NOTE_QUANTITY = line('quantity');
/** OO-2a: the fee note's carry-in and its original-gross evidence field. */
export const CARRY_IN_NOTE = operation('fee_note_action_carry_in');
export const NOTE_ORIGINAL_GROSS = note('original_gross');
/** OO-1: the receipt's carry-in (a credit-side item carried at cut-over). */
export const CARRY_IN_RECEIPT = operation('receipt_action_carry_in');
/** The item types and application types of the fixture. */
const ITEMS = ['fee_note', 'receipt', 'credit_note'] as const;
const APPLICATIONS = ['receipt_application', 'credit_application'] as const;

const money = {
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const figures = ['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({
  label,
  ...money,
}));
const lifecycle = (local: string) => ({
  kind: 'declareLifecycle',
  entity: entity(local),
  initial: 'Draft',
  states: [
    { label: 'Draft' },
    { label: 'Open' },
    { label: 'Partially settled' },
    { label: 'Settled' },
    { label: 'Void' },
  ],
  transitions: [
    { label: 'Issue', from: 'Draft', to: 'Open' },
    { label: 'Void', from: 'Open', to: 'Void' },
  ],
});

export const patches = [
  {
    kind: 'addRecordType',
    label: 'Account',
    companyOwnership: 'tenantShared',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addRecordType',
    label: 'Fee note',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Currency', type: 'currency', required: true },
      { label: 'Number', type: 'text' },
      { label: 'Document date', type: 'date' },
      ...figures,
    ],
  },
  lifecycle('fee_note'),
  {
    kind: 'addLineTable',
    entity: NOTE,
    label: 'Lines',
    fields: [
      { label: 'Item', type: 'text' },
      { label: 'Amount', ...money },
    ],
  },
  {
    kind: 'addLink',
    entity: NOTE,
    label: 'Account',
    target: ACCOUNT,
    required: true,
  },
  {
    kind: 'addRecordType',
    label: 'Receipt',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Currency', type: 'currency', required: true },
      { label: 'Number', type: 'text' },
      { label: 'Document date', type: 'date' },
      { label: 'Amount', ...money },
      ...figures,
    ],
  },
  lifecycle('receipt'),
  {
    kind: 'addLink',
    entity: RECEIPT,
    label: 'Account',
    target: ACCOUNT,
    required: true,
  },
  {
    kind: 'addRecordType',
    label: 'Receipt application',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Amount', type: 'decimal', scale: 2 },
    ],
  },
  {
    kind: 'addLink',
    entity: APPLICATION,
    label: 'Receipt',
    target: RECEIPT,
    required: true,
  },
  {
    kind: 'addLink',
    entity: APPLICATION,
    label: 'Fee note',
    target: NOTE,
    required: true,
  },
  {
    kind: 'addRecordType',
    label: 'Credit note',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Currency', type: 'currency', required: true },
      { label: 'Number', type: 'text' },
      { label: 'Document date', type: 'date' },
      ...figures,
    ],
  },
  lifecycle('credit_note'),
  {
    kind: 'addLineTable',
    entity: CREDIT,
    label: 'Lines',
    fields: [
      { label: 'Item', type: 'text' },
      { label: 'Amount', ...money },
    ],
  },
  {
    kind: 'addLink',
    entity: CREDIT,
    label: 'Account',
    target: ACCOUNT,
    required: true,
  },
  {
    kind: 'addRecordType',
    label: 'Credit application',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Amount', type: 'decimal', scale: 2 },
    ],
  },
  {
    kind: 'addLink',
    entity: CREDIT_APPLICATION,
    label: 'Credit note',
    target: CREDIT,
    required: true,
  },
  {
    kind: 'addLink',
    entity: CREDIT_APPLICATION,
    label: 'Fee note',
    target: NOTE,
    required: true,
  },
];

/**
 * OPEN-ITEM-1 slice 3: the same role declared from inside the app, by the
 * Customize members `declareOpenItem` and `declareOpenItemApplication`
 * (no edit of the authored package). It compiles to exactly what the
 * hand-declared role below compiles to (test/unit/open-item-customize.test.ts).
 */
const prefixes: Record<string, string> = {
  fee_note: 'FN',
  receipt: 'RC',
  credit_note: 'CN',
};
export const declareItem = (
  local: string,
  side: 'debit' | 'credit',
  amount:
    | { lines: { relation: string; amountField: string } }
    | { amountField: string },
  direction: 'receivable' | 'payable' = 'receivable',
) => ({
  kind: 'declareOpenItem',
  entity: entity(local),
  direction,
  side,
  counterparty: relation(`${local}_account`),
  currencyField: field(`${local}_currency`),
  numberField: field(`${local}_number`),
  subtotalField: field(`${local}_subtotal`),
  totalField: field(`${local}_total`),
  appliedField: field(`${local}_applied`),
  balanceField: field(`${local}_balance`),
  ...amount,
  states: {
    draft: state(`${local}_draft`),
    open: state(`${local}_open`),
    partiallySettled: state(`${local}_partially_settled`),
    settled: state(`${local}_settled`),
    void: state(`${local}_void`),
  },
  issue: `${NS}:transition.custom_${local}_issue`,
  void: `${NS}:transition.custom_${local}_void`,
  numbering: { prefix: prefixes[local] ?? 'DOC' },
});
export const declareApplication = (local: string, source: string) => ({
  kind: 'declareOpenItemApplication',
  entity: entity(local),
  source: relation(`${local}_${source}`),
  target: relation(`${local}_fee_note`),
  amountField: field(`${local}_amount`),
});
export const rolePatches = [
  declareItem('fee_note', 'debit', {
    lines: { relation: NOTE_LINES_PARENT, amountField: line('amount') },
  }),
  declareItem('receipt', 'credit', { amountField: receipt('amount') }),
  declareItem('credit_note', 'credit', {
    lines: {
      relation: CREDIT_LINES_PARENT,
      amountField: creditLine('amount'),
    },
  }),
  declareApplication('receipt_application', 'receipt'),
  declareApplication('credit_application', 'credit_note'),
];

/**
 * A validation rule on the fee note (Customize's addValidation): a release
 * declaring open items AND formula rules, which the request runtime view
 * refused before slice 3 (its rule-consumption flag excluded open items).
 */
export const REFUSED_NOTE_NAME = 'Refused visit';
const v = 'v6';
export const noteValidation = {
  kind: 'addValidation',
  rule: {
    kind: 'validationRule',
    schemaVersion: v,
    ruleId: `${NS}:rule.custom_fee_note_name_allowed`,
    targetId: NOTE,
    boundOperationIds: [
      operation('fee_note_create'),
      operation('fee_note_update'),
    ],
    trigger: { schemaVersion: v, kind: 'afterDefaultsOrChangedFields' },
    absence: { schemaVersion: v, kind: 'validationThreeValued' },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message: 'This name is not allowed on a fee note.',
    fieldAnchors: [note('name')],
    predicate: {
      schemaVersion: v,
      kind: 'not',
      term: {
        schemaVersion: v,
        kind: 'comparison',
        operator: 'equal',
        left: {
          schemaVersion: v,
          kind: 'field',
          fieldId: note('name'),
          select: 'value',
        },
        right: {
          schemaVersion: v,
          kind: 'literal',
          scalar: { kind: 'text', value: REFUSED_NOTE_NAME },
        },
      },
    },
  },
};

/** The patched package with the role declared by the Customize members. */
export function openItemCustomized(extra: readonly unknown[] = []): {
  authored: Authored;
  bindings: readonly unknown[];
} {
  const base = JSON.parse(
    readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
  ) as Record<string, unknown>;
  const result = customization.applyCustomizationPatches(
    base,
    [...patches, ...rolePatches, ...extra].map((patch) =>
      customization.CustomizationPatchSchema.parse(patch),
    ),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return {
    authored: result.authored as Authored,
    bindings: result.permissionBindings,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Authored = Record<string, any>;

let cached: { authored: Authored; bindings: readonly unknown[] } | null = null;
function patched(
  extra: readonly unknown[] = [],
  counterparty = ACCOUNT,
  authoredBase?: Authored,
  accountOwnership?: 'entityOwned',
): {
  authored: Authored;
  bindings: readonly unknown[];
} {
  const customized =
    extra.length > 0 ||
    counterparty !== ACCOUNT ||
    authoredBase !== undefined ||
    accountOwnership !== undefined;
  if (!cached || customized) {
    const base =
      authoredBase ??
      (JSON.parse(
        readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
      ) as Record<string, unknown>);
    const result = customization.applyCustomizationPatches(
      base,
      [
        ...patches.map((patch) =>
          patch.kind === 'addLink' &&
          'target' in patch &&
          patch.target === ACCOUNT
            ? { ...patch, target: counterparty }
            : patch.kind === 'addRecordType' &&
                'label' in patch &&
                patch.label === 'Account' &&
                accountOwnership
              ? {
                  ...patch,
                  label: 'Supplier',
                  companyOwnership: accountOwnership,
                }
              : patch,
        ),
        ...extra,
      ].map((patch) => customization.CustomizationPatchSchema.parse(patch)),
    );
    assert.ok(result.status === 'applied', JSON.stringify(result));
    const applied = {
      authored: result.authored as Authored,
      bindings: result.permissionBindings,
    };
    if (customized) return applied;
    cached = applied;
  }
  return structuredClone(cached);
}

const ref = (kind: string, targetId: string) => ({
  kind,
  schemaVersion: 'v6',
  targetId,
});
const draftOnly = (local: string) => ({
  field: ref(
    'fieldReference',
    `${NS}:derived_state_field.machine.custom_${local}`,
  ),
  kind: 'fieldComparisonPredicate',
  operator: 'equals',
  schemaVersion: 'v6',
  value: {
    kind: 'textValue',
    schemaVersion: 'v6',
    value: state(`${local}_draft`),
  },
});
const capabilityRequirement = (capabilityId: string) => ({
  capabilityId,
  capabilityVersion: 1,
  declaredEffects: ['recordMutation'],
  kind: 'capabilityRequirement',
  requiredProjections: [
    'storage',
    'policy',
    'query',
    'operation',
    'surface',
    'agent',
    'reporting',
    'verification',
  ],
  schemaVersion: 'v6',
  supportStatus: 'supported',
});
const openItem = (
  local: string,
  side: 'debit' | 'credit',
  amount: { lines?: unknown; amountFieldId?: string },
) => ({
  schemaVersion: 'v6',
  entityId: entity(local),
  direction: 'receivable',
  side,
  counterpartyRelationId: relation(`${local}_account`),
  currencyFieldId: field(`${local}_currency`),
  numberFieldId: field(`${local}_number`),
  subtotalFieldId: field(`${local}_subtotal`),
  totalFieldId: field(`${local}_total`),
  appliedFieldId: field(`${local}_applied`),
  balanceFieldId: field(`${local}_balance`),
  ...amount,
  states: {
    machineId: `${NS}:machine.custom_${local}`,
    draft: state(`${local}_draft`),
    open: state(`${local}_open`),
    partiallySettled: state(`${local}_partially_settled`),
    settled: state(`${local}_settled`),
    void: state(`${local}_void`),
  },
  issue: {
    operationId: operation(`${local}_action_issue`),
    transitionId: `${NS}:transition.custom_${local}_issue`,
  },
  void: {
    operationId: operation(`${local}_action_void`),
    transitionId: `${NS}:transition.custom_${local}_void`,
  },
});

export interface OpenItemOptions {
  readonly counterparty?: string;
  readonly hostedCollection?: boolean;
  readonly posting?: boolean | readonly (typeof ITEMS)[number][];
  /** Leave the generated issue transition generic (amendment 7's refusal). */
  readonly genericIssue?: boolean;
  /** Leave archive and restore without the draft-only precondition. */
  readonly looseArchive?: boolean;
  /** Declare the receipt payable (amendment 4's refusal). */
  readonly payableReceipt?: boolean;
  /** A required link on the receipt application the core never writes. */
  readonly requiredApplicationLink?: boolean;
  /** Keep the receipt application's name required (Customize's default). */
  readonly requiredApplicationName?: boolean;
  /**
   * Declare the role with the Customize members instead (slice 3), with
   * these further patches after them; the options above do not apply.
   */
  readonly customize?: readonly unknown[];
  /**
   * TAX-2: declare document tax (the declareDocumentTax member) on the fee
   * note (with line exemptions) and the credit note (with its tax point),
   * every item in this direction (payable: a purchase bill's input tax).
   */
  readonly tax?: 'receivable' | 'payable';
  /** SALES-TAX-T7A: with `tax` payable, the fee note takes the tax as printed,
   * at most this many cents from ours. */
  readonly printedTax?: number;
  /** BATCH-272: with `tax` receivable, the fee note's lines take their code from
   * the company's rules (SALES-TAX-T4A), its place typed on the note. */
  readonly taxRules?: true;
  /** More Customize patches after the fixture's own (BILLING-1 s3b). */
  readonly extraPatches?: readonly unknown[];
  /**
   * ACCT-DOC-CORE: the receipt application declares issue-with-application,
   * a second person-confirmed operation on the receipt.
   */
  readonly issueWithApplication?: boolean;
  /**
   * OPEN-ITEM-TARGET-TRANSACTION-1: the receipt application declares target
   * issue (`openItem.issueApply/v2`). The fee note's own issue operation
   * then issues the fee note and applies one named, already posted receipt
   * to it for its whole total, in one transaction; the fee note has no bare
   * issue left. Needs `posting` on both ends; not with `issueWithApplication`.
   */
  readonly targetIssue?: boolean;
  /** ACCT-DOC-CORE: every item payable and untaxed (a supplier's bill). */
  readonly payable?: boolean;
  /** ACCT-DOC-CORE: a yes/no "Stock" line field the fee note's rule declares. */
  readonly stockLines?: boolean;
  /**
   * DEFERRED-REVENUE-1: the fee note's rule recognizes lines over time, by a
   * "Recognize from" date and both a "Recognize until" date and a
   * "Recognition periods" count on its lines; `endDate` declares the end
   * date, `periods` the count. The credit note gains a "Credits invoice"
   * link and its rule declares it (credit notes against a deferred invoice).
   */
  readonly recognition?: 'endDate' | 'periods';
  /**
   * PREPAID-SPREAD-1 (with `payable`): the fee note is a bill whose dated
   * lines wait on this asset role and are booked in equal months.
   */
  readonly spreadCosts?: 'prepaid_expense' | 'other_current_asset';
  /** BILL-ACCOUNT-1: the lines of the fee note say their account, and those
   * of the credit note of a customer. */
  readonly lineAccounts?: true;
  /** BATCH-281 (with `payable`): a bill's line may also be a machine. */
  readonly machines?: true;
  /**
   * ACCT-DOC-CORE (BILL-CLAIM amendment 1): the fee note's rule declares
   * `stockLines` (a Part link, a Delivery link and a Quantity on its lines).
   */
  readonly stockLineMember?: boolean;
  /**
   * OO-2a: the fee note declares its carry-in (a second person-confirmed
   * operation on the fee note); `originalGross` adds the evidence field.
   */
  readonly carryIn?: boolean | 'originalGross';
  /** OO-1: the receipt declares its carry-in too (needs `carryIn`). */
  readonly carryInReceipt?: boolean;
  /** OO-1: each item type's number series starts here (default 1). */
  readonly numberStart?: number;
  /** OO-1: the counterparty type is a company-owned Supplier, not Account. */
  readonly companyOwnedAccount?: boolean;
}

/** The patched package with the open-item role given as data. */
export function openItemAuthored(
  options: OpenItemOptions = {},
  authoredBase?: Authored,
): {
  authored: Authored;
  bindings: readonly unknown[];
} {
  const { authored: patchedAuthored, bindings: patchedBindings } = patched(
    [
      ...(options.requiredApplicationLink
        ? [
            {
              kind: 'addLink',
              entity: APPLICATION,
              label: 'Account',
              target: ACCOUNT,
              required: true,
            },
          ]
        : []),
      ...(options.stockLines
        ? [
            {
              kind: 'addField',
              entity: NOTE_LINES,
              field: { type: 'yesNo', label: 'Stock' },
            },
          ]
        : []),
      ...(options.spreadCosts
        ? [
            {
              kind: 'addField',
              entity: NOTE_LINES,
              field: { type: 'date', label: 'Recognize from' },
            },
            {
              kind: 'addField',
              entity: NOTE_LINES,
              field: { type: 'number', label: 'Recognition periods' },
            },
          ]
        : []),
      ...(options.recognition
        ? [
            {
              kind: 'addLink',
              entity: CREDIT,
              label: 'Credits invoice',
              target: NOTE,
              required: false,
            },
            {
              kind: 'addField',
              entity: NOTE_LINES,
              field: { type: 'date', label: 'Recognize from' },
            },
            {
              kind: 'addField',
              entity: NOTE_LINES,
              field: { type: 'date', label: 'Recognize until' },
            },
            {
              kind: 'addField',
              entity: NOTE_LINES,
              field: { type: 'number', label: 'Recognition periods' },
            },
          ]
        : []),
      ...(options.stockLineMember
        ? [
            {
              kind: 'addRecordType',
              label: 'Part',
              companyOwnership: 'tenantShared',
              fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
              kind: 'addRecordType',
              label: 'Delivery',
              companyOwnership: 'tenantShared',
              fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
              kind: 'addLink',
              entity: NOTE_LINES,
              label: 'Part',
              target: PART,
            },
            {
              kind: 'addLink',
              entity: NOTE_LINES,
              label: 'Delivery',
              target: DELIVERY,
            },
            {
              kind: 'addField',
              entity: NOTE_LINES,
              field: { type: 'decimal', scale: 4, label: 'Quantity' },
            },
          ]
        : []),
      ...(options.carryIn === 'originalGross'
        ? [
            {
              kind: 'addField',
              entity: NOTE,
              field: { label: 'Original gross', ...money },
            },
          ]
        : []),
      ...(options.extraPatches ?? []),
    ],
    options.companyOwnedAccount ? SUPPLIER : options.counterparty,
    authoredBase,
    options.companyOwnedAccount ? 'entityOwned' : undefined,
  );
  let authored = patchedAuthored;
  let bindings = patchedBindings;
  const prefix: Record<string, string> = {
    fee_note: 'FN',
    receipt: 'RC',
    credit_note: 'CN',
  };
  // A person-confirmed core operation in place of a generated one.
  const toCore = (operationId: string, capabilityId: string) => {
    const entry = authored.operations.find(
      (candidate: Authored) => candidate.operationId === operationId,
    );
    entry.effect = {
      capability: ref('capabilityReference', capabilityId),
      kind: 'registeredCapabilityEffect',
      schemaVersion: 'v6',
    };
    entry.tier = 'o1';
    entry.confirmation = 'humanRequired';
    delete entry.precondition;
  };
  for (const local of ITEMS) {
    const number = authored.fields.find(
      (entry: Authored) => entry.fieldId === field(`${local}_number`),
    );
    number.numbering = {
      kind: 'documentSequence',
      sequenceId: `${NS}:sequence.custom_${local}_number`,
      prefix: prefix[local],
      minimumDigits: 6,
      start: options.numberStart ?? 1,
      assignOn: { transitionId: `${NS}:transition.custom_${local}_issue` },
      scope: 'legalEntity',
    };
    for (const verb of ['update', 'archive', 'restore'])
      if (!options.looseArchive)
        authored.operations.find(
          (entry: Authored) =>
            entry.operationId === operation(`${local}_${verb}`),
        ).precondition = draftOnly(local);
    // The generated transitions become the core's issue and void.
    if (!options.genericIssue)
      toCore(operation(`${local}_action_issue`), OPEN_ITEM_ISSUE_CAPABILITY);
    toCore(operation(`${local}_action_void`), OPEN_ITEM_VOID_CAPABILITY);
  }
  // A core-written figure is nobody's input, so no editor offers it.
  const written = new Set(
    ITEMS.flatMap((local) =>
      ['number', 'subtotal', 'total', 'applied', 'balance'].map((role) =>
        field(`${local}_${role}`),
      ),
    ),
  );
  for (const surface of authored.surfaces) {
    const editor = surface.documentEditor;
    if (!editor) continue;
    for (const key of ['headerFields', 'lineFields', 'createValues'])
      if (Array.isArray(editor[key]))
        editor[key] = editor[key].filter(
          (entry: Authored) => !written.has(entry.fieldId),
        );
  }
  for (const local of APPLICATIONS) {
    // Only the core writes an application, so its name is optional.
    if (!(options.requiredApplicationName && local === 'receipt_application'))
      authored.fields.find(
        (entry: Authored) => entry.fieldId === field(`${local}_name`),
      ).presence = 'optional';
    // The type is capability owned: its create becomes the apply, its
    // archive the unapply, and its other generic writes go.
    const generic = ['update', 'restore'].map((verb) =>
      operation(`${local}_${verb}`),
    );
    authored.operations = authored.operations.filter(
      (entry: Authored) => !generic.includes(entry.operationId),
    );
    toCore(operation(`${local}_create`), OPEN_ITEM_APPLY_CAPABILITY);
    toCore(operation(`${local}_archive`), OPEN_ITEM_UNAPPLY_CAPABILITY);
  }
  authored.capabilityRequirements = [
    ...authored.capabilityRequirements,
    capabilityRequirement(OPEN_ITEM_ISSUE_CAPABILITY),
    capabilityRequirement(OPEN_ITEM_APPLY_CAPABILITY),
    capabilityRequirement(OPEN_ITEM_VOID_CAPABILITY),
    capabilityRequirement(OPEN_ITEM_UNAPPLY_CAPABILITY),
  ];
  authored.createOnlyFields = ITEMS.map((local) => ({
    schemaVersion: 'v6',
    fieldId: field(`${local}_currency`),
    entityId: entity(local),
  }));
  authored.openItems = [
    openItem('fee_note', 'debit', {
      lines: { relationId: NOTE_LINES_PARENT, amountFieldId: line('amount') },
    }),
    {
      ...openItem('receipt', 'credit', { amountFieldId: receipt('amount') }),
      ...(options.payableReceipt ? { direction: 'payable' } : {}),
    },
    openItem('credit_note', 'credit', {
      lines: {
        relationId: CREDIT_LINES_PARENT,
        amountFieldId: creditLine('amount'),
      },
    }),
  ];
  if (options.payable)
    for (const item of authored.openItems) item.direction = 'payable';
  if (options.tax) {
    for (const item of authored.openItems) {
      if (item.entityId === NOTE)
        item.documentDateFieldId = note('document_date');
      if (item.entityId === CREDIT)
        item.documentDateFieldId = credit('document_date');
      if (options.tax === 'payable') item.direction = 'payable';
    }
  }
  authored.openItemApplications = [
    {
      schemaVersion: 'v6',
      entityId: APPLICATION,
      sourceRelationId: APPLICATION_SOURCE,
      targetRelationId: APPLICATION_TARGET,
      amountFieldId: applied('amount'),
      applyOperationId: APPLY,
      unapplyOperationId: UNAPPLY,
    },
    {
      schemaVersion: 'v6',
      entityId: CREDIT_APPLICATION,
      sourceRelationId: CREDIT_SOURCE,
      targetRelationId: CREDIT_TARGET,
      amountFieldId: credited('amount'),
      applyOperationId: APPLY_CREDIT,
      unapplyOperationId: UNAPPLY_CREDIT,
    },
  ];
  if (options.tax) {
    const taxed = customization.applyCustomizationPatches(
      authored,
      [
        {
          kind: 'declareDocumentTax',
          schemaVersion: 'v6',
          entity: NOTE,
          lineExemptions: true,
          ...(options.printedTax !== undefined && {
            printedTax: { limitCents: options.printedTax },
          }),
          ...(options.taxRules && { rules: { places: [] } }),
        },
        {
          kind: 'declareDocumentTax',
          schemaVersion: 'v6',
          entity: CREDIT,
          taxPoint: true,
          ...(options.printedTax !== undefined && {
            printedTax: { limitCents: options.printedTax },
          }),
        },
      ].map((patch) => customization.CustomizationPatchSchema.parse(patch)),
    );
    assert.ok(taxed.status === 'applied', JSON.stringify(taxed));
    authored = taxed.authored as Authored;
    bindings = [
      ...bindings,
      ...taxed.permissionBindings.filter(
        (entry) =>
          !bindings.some(
            (known) => JSON.stringify(known) === JSON.stringify(entry),
          ),
      ),
    ];
  }
  if (options.posting) {
    for (const [i, local] of ITEMS.entries()) {
      authored.openItems[i].documentDateFieldId = field(
        `${local}_document_date`,
      );
    }
    const role = (name: string) => `northstar.ledger:role.${name}`;
    const postingItems = options.posting === true ? ITEMS : options.posting;
    if (postingItems.length)
      authored.openItemPostings = postingItems.map((local) => ({
        id: `${NS}:posting.custom_${local}`,
        version: 1,
        openItemEntityId: entity(local),
        counterRole:
          (options.tax === 'payable' || options.payable) && local !== 'receipt'
            ? {
                lineRoleFieldId:
                  local === 'fee_note' ? line('item') : creditLine('item'),
                defaultRoleId: role('expense'),
                allowedRoleIds: [
                  role('expense'),
                  ...(options.machines ? [role('fixed_asset')] : []),
                  role('other_expense'),
                ],
              }
            : local === 'fee_note'
              ? {
                  lineRoleFieldId: line('item'),
                  defaultRoleId: role('revenue'),
                  allowedRoleIds: [role('other_income'), role('revenue')],
                }
              : {
                  defaultRoleId: role(
                    local === 'receipt' ? 'undeposited_funds' : 'revenue',
                  ),
                  allowedRoleIds: [
                    role(local === 'receipt' ? 'undeposited_funds' : 'revenue'),
                  ],
                },
      }));
  }
  if (options.stockLines)
    for (const rule of authored.openItemPostings ?? [])
      if (rule.openItemEntityId === NOTE)
        rule.counterRole = {
          ...rule.counterRole,
          stockLineFieldId: NOTE_STOCK,
          // A receivable line may take an expense counter too, so the guard
          // is proven in both directions.
          ...(!options.payable && {
            allowedRoleIds: [
              ...rule.counterRole.allowedRoleIds,
              'northstar.ledger:role.other_expense',
            ],
          }),
        };
  if (options.recognition)
    for (const rule of authored.openItemPostings ?? [])
      if (rule.openItemEntityId === CREDIT)
        rule.counterRole = {
          ...rule.counterRole,
          recognition: { creditsRelationId: CREDIT_CREDITS_INVOICE },
        };
      else if (rule.openItemEntityId === NOTE)
        rule.counterRole = {
          ...rule.counterRole,
          recognition: {
            startFieldId: NOTE_RECOGNIZE_FROM,
            ...(options.recognition === 'endDate'
              ? { endFieldId: NOTE_RECOGNIZE_UNTIL }
              : { periodsFieldId: NOTE_RECOGNITION_PERIODS }),
          },
        };
  if (options.spreadCosts)
    for (const rule of authored.openItemPostings ?? [])
      if (rule.openItemEntityId === NOTE)
        rule.counterRole = {
          ...rule.counterRole,
          recognition: {
            startFieldId: NOTE_RECOGNIZE_FROM,
            periodsFieldId: NOTE_RECOGNITION_PERIODS,
            holdingRoleId: `northstar.ledger:role.${options.spreadCosts}`,
          },
        };
  if (options.lineAccounts) {
    // BILL-ACCOUNT-1: as Customize adds it to a type that posts already.
    const said = customization.applyCustomizationPatches(
      authored,
      (options.payable ? [NOTE] : [NOTE, CREDIT]).map((type) => {
        const { counterRole } = authored.openItemPostings.find(
          (rule: Authored) => rule.openItemEntityId === type,
        );
        return customization.CustomizationPatchSchema.parse({
          kind: 'declareOpenItemPosting',
          entity: type,
          defaultRoleId: counterRole.defaultRoleId,
          allowedRoleIds: counterRole.allowedRoleIds,
          lineChoosesAccount: counterRole.lineRoleFieldId !== undefined,
          lineAccounts: true,
        });
      }),
    );
    assert.ok(said.status === 'applied', JSON.stringify(said));
    authored = said.authored as Authored;
  }
  if (options.stockLineMember)
    for (const rule of authored.openItemPostings ?? [])
      if (rule.openItemEntityId === NOTE)
        rule.counterRole = {
          ...rule.counterRole,
          stockLines: {
            itemFieldId: NOTE_PART,
            quantityFieldId: NOTE_QUANTITY,
            receiptLink: NOTE_DELIVERY,
          },
        };
  if (options.issueWithApplication) {
    // The same person-confirmed issue, under its own operation ID.
    const issue = authored.operations.find(
      (entry: Authored) => entry.operationId === ISSUE_RECEIPT,
    );
    authored.operations = [
      ...authored.operations,
      { ...structuredClone(issue), operationId: ISSUE_APPLY_RECEIPT },
    ];
    authored.openItemApplications[0].issueWithApplication = {
      operationId: ISSUE_APPLY_RECEIPT,
    };
  }
  if (options.targetIssue)
    // The fee note's own issue becomes the combined operation it replaces.
    authored.openItemApplications[0].targetIssue = { operationId: ISSUE_NOTE };
  if (options.carryIn) {
    // The fee note's issue, under its own operation on the carry-in capability.
    const issue = authored.operations.find(
      (entry: Authored) => entry.operationId === ISSUE_NOTE,
    );
    const carry = {
      ...structuredClone(issue),
      operationId: CARRY_IN_NOTE,
      label: 'Carry in',
    };
    authored.operations = [...authored.operations, carry];
    toCore(CARRY_IN_NOTE, OPEN_ITEM_CARRY_IN_CAPABILITY);
    authored.capabilityRequirements = [
      ...authored.capabilityRequirements,
      capabilityRequirement(OPEN_ITEM_CARRY_IN_CAPABILITY),
    ];
    authored.openItems.find(
      (item: Authored) => item.entityId === NOTE,
    ).carryIn = {
      operationId: CARRY_IN_NOTE,
      ...(options.carryIn === 'originalGross'
        ? { legacyGrossFieldId: NOTE_ORIGINAL_GROSS }
        : {}),
    };
  }
  if (options.carryIn && options.carryInReceipt) {
    const issue = authored.operations.find(
      (entry: Authored) => entry.operationId === ISSUE_RECEIPT,
    );
    authored.operations = [
      ...authored.operations,
      {
        ...structuredClone(issue),
        operationId: CARRY_IN_RECEIPT,
        label: 'Carry in',
      },
    ];
    toCore(CARRY_IN_RECEIPT, OPEN_ITEM_CARRY_IN_CAPABILITY);
    authored.openItems.find(
      (item: Authored) => item.entityId === RECEIPT,
    ).carryIn = { operationId: CARRY_IN_RECEIPT };
  }
  if (options.hostedCollection) {
    authored.fields.find(
      (f: Authored) => f.fieldId === receipt('name'),
    ).presence = 'optional';
    authored.cardCollections = [
      {
        schemaVersion: 'v6',
        receiptEntityId: RECEIPT,
        applicationEntityId: APPLICATION,
        channels: ['payLink'],
      },
    ];
  }
  return { authored, bindings };
}

/**
 * Compile a fixture package directly after the retained bootstrap, with the
 * patches' own permission bindings and first-party provenance (no Customize
 * member declares the role in slice 1, as the line-totals fixture does).
 */
export function compileOpenItems(
  authored: Authored,
  bindings: readonly unknown[],
  predecessor?: Parameters<typeof expectedActiveReleaseFrom>[0],
): CompileResult {
  const authoredPath = resolve('apps/web/release/app.authored.json');
  const parent =
    predecessor ??
    parseCompiledApplication(
      readCompiledRelease('apps/web/release/app.compiled'),
    ).bootstrap.compiled;
  const normalized = normalizeApplicationPackage({
    ...authored,
    package: { ...authored.package, provenance: 'firstParty' },
  });
  // Narrowed to this package's own census, as the release build narrows a
  // recorded revision: an archived base cannot acknowledge permissions
  // declared after it (CLOSE-1's books close and reopen).
  const acknowledgement = narrowAcknowledgementToDeclared(
    readUnboundPermissionAcknowledgementFor(
      authoredPath,
      normalized.package.packageId,
    ),
    new Set(
      normalized.permissions.map((permission) => permission.permissionId),
    ),
  );
  return compileApplicationRelease(
    {
      kind: 'compilerInput',
      dependencies: [],
      expectedActiveRelease: expectedActiveReleaseFrom(parent),
      limits: { ...DEFAULT_COMPILER_LIMITS },
      normalizedDefinitionBytes: new TextEncoder().encode(
        canonicalize(normalized),
      ),
      profile: {
        ...MODULE_COMPILER_PROFILE,
        languageVersion: normalized.languageVersion,
        normalizationProfileVersion: normalized.normalizationProfileVersion,
      },
    },
    {
      ...acknowledgement,
      evaluatorBindings: [
        ...(acknowledgement.evaluatorBindings ?? []),
        ...(bindings as NonNullable<typeof acknowledgement.evaluatorBindings>),
      ],
    },
  );
}

/** The installable compiled application for the fixture package. */
export function openItemApplication(
  options: OpenItemOptions = {},
  /** BUTTON-ACTS-2: what the company places on its pages. */
  place?: (authored: Authored) => void,
) {
  const made = options.customize
    ? openItemCustomized(options.customize)
    : openItemAuthored(options);
  place?.(made.authored);
  return applicationFromFixture(made);
}

export function installableOpenItems(
  authored: Authored,
  bindings: readonly unknown[],
) {
  return applicationFromFixture({ authored, bindings });
}

export function applicationFromFixture({
  authored,
  bindings,
}: {
  authored: Authored;
  bindings: readonly unknown[];
}) {
  const { bootstrap } = parseCompiledApplication(
    readCompiledRelease('apps/web/release/app.compiled'),
  );
  const compiled = compileOpenItems(authored, bindings);
  assert.ok(
    compiled.status === 'compiled',
    JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics),
  );
  return {
    schemaVersion: 'northstar.web:compiled-application-release/v1',
    application: customization.serializeRelease({
      compiled,
      normalizedDefinitionBytes: new TextEncoder().encode(
        canonicalize(
          normalizeApplicationPackage({
            ...authored,
            package: { ...authored.package, provenance: 'firstParty' },
          }),
        ),
      ),
    }),
    bootstrap: customization.serializeRelease(bootstrap),
  };
}

/** A roles-only parent and a distinct hosted-collection child. */
export function hostedCardLineage(authoredBase: Authored) {
  const { authored, bindings } = openItemAuthored(
    {
      posting: true,
      hostedCollection: true,
    },
    authoredBase,
  );
  const { cardCollections, ...parentDefinition } = authored;
  assert.ok(cardCollections);
  const parent = compileOpenItems(parentDefinition, bindings);
  assert.ok(
    parent.status === 'compiled',
    JSON.stringify(parent.status === 'compiled' ? [] : parent.diagnostics),
  );
  const child = compileOpenItems(authored, bindings, parent);
  assert.ok(
    child.status === 'compiled',
    JSON.stringify(child.status === 'compiled' ? [] : child.diagnostics),
  );
  const serialize = (definition: Authored, compiled: typeof parent) =>
    customization.serializeRelease({
      compiled,
      normalizedDefinitionBytes: new TextEncoder().encode(
        canonicalize(
          normalizeApplicationPackage({
            ...definition,
            package: { ...definition.package, provenance: 'firstParty' },
          }),
        ),
      ),
    });
  const { bootstrap } = parseCompiledApplication(
    readCompiledRelease('apps/web/release/app.compiled'),
  );
  return {
    parentRoot: parent.releaseRoot,
    envelope: {
      schemaVersion: 'northstar.web:compiled-application-release/v2',
      bootstrap: customization.serializeRelease(bootstrap),
      applications: [
        serialize(parentDefinition, parent),
        serialize(authored, child),
      ],
    },
  };
}

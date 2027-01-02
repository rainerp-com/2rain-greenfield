/**
 * Authoring contracts shared by source packages and Customize. The release
 * contains only their expansion (ADR-0013), never these patch objects.
 */
import { z } from 'zod';
import { COMPANY_ACCESS_INDEX, CURRENCY_MINOR_UNITS_V0 } from './constants.js';
import {
  STORED_CURRENCY_CODES,
  LOGICAL_DECIMAL_MAXIMUM_SCALE,
  UnitLabelSchema,
} from './logical-field.js';
import { olderRecords } from './older-may-lack.js';
import { UniqueScopeSchema } from './unique-scope.js';
import { slug } from './record-field.js';

export const canonicalId = z
  .string()
  .min(5)
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
export const label = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/[\p{L}\p{N}]/u, 'a label needs at least one letter or digit');

export const CUSTOM_FIELD_TYPES = [
  'text',
  'number',
  'date',
  'yesNo',
  'choice',
  // CUSTOMIZE-6: exact decimals, money, quantities and paragraphs.
  'decimal',
  'money',
  'quantity',
  'longText',
  'currency',
] as const;
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

// These optional fields are specified completely by a label and type.
// Choices, measured quantities and money require additional settings.
export const STAFF_FIELD_TYPES = [
  'text',
  'number',
  'date',
  'yesNo',
] as const satisfies readonly CustomFieldType[];
export type StaffFieldType = (typeof STAFF_FIELD_TYPES)[number];
export function isStaffFieldType(value: unknown): value is StaffFieldType {
  return STAFF_FIELD_TYPES.some((type) => type === value);
}

// A primary decimal on a document line has a fixed quantity contract.
// It is not an optional field on a standalone record.
export const STAFF_LINE_VALUE_TYPES = [
  ...STAFF_FIELD_TYPES,
  'exactDecimal',
] as const;
export type StaffLineValueType = (typeof STAFF_LINE_VALUE_TYPES)[number];
export function isStaffLineValueType(
  value: unknown,
): value is StaffLineValueType {
  return STAFF_LINE_VALUE_TYPES.some((type) => type === value);
}

export const STAFF_LINE_FORMATS = [
  'shortCode',
  'code',
  'exactDecimal',
  'money',
] as const;
// The picker and both decisions show labels, not internal IDs. A live
// choice must therefore be unique by ID and by its visible terms.
export function distinctStaffReferences<T extends StaffLineReference>(
  choices: readonly T[],
  display: (choice: T) => string = (choice) => choice.label,
) {
  const key = (choice: T) =>
    display(choice)
      .replace(/\p{Default_Ignorable_Code_Point}/gu, '')
      .normalize('NFC')
      .trim()
      .replace(/\s+/gu, ' ')
      .toLowerCase();
  // A legacy name with explicit direction controls can reorder the same
  // characters as an otherwise safe choice. Exclude possible permutations
  // only for those names. Ordinary names such as Stop and Post stay distinct.
  const reordered = new Set<string>();
  const characters = (label: string) =>
    Array.from(label.normalize('NFD').replace(/\s/gu, '')).sort().join('');
  const targets = new Set<string>();
  const labels = new Set<string>();
  const duplicateTargets = new Set<string>();
  const duplicateLabels = new Set<string>();
  for (const choice of choices) {
    const label = key(choice);
    if (/\p{Bidi_Control}/u.test(display(choice)))
      reordered.add(characters(label));
    if (targets.has(choice.target)) duplicateTargets.add(choice.target);
    if (labels.has(label)) duplicateLabels.add(label);
    targets.add(choice.target);
    labels.add(label);
  }
  return choices.filter(
    (c) =>
      c.target &&
      c.label.trim() &&
      key(c) &&
      (!reordered.size || !reordered.has(characters(key(c)))) &&
      !duplicateTargets.has(c.target) &&
      !duplicateLabels.has(key(c)),
  );
}

export interface StaffLineReference {
  readonly target: string;
  readonly label: string;
}
/**
 * OWNER-REPAIR-1: the customer payment a new record's invoice may bring with
 * it: its record name, number prefix and the name of its application record.
 */
export interface StaffInvoiceReceipt {
  readonly label: string;
  readonly prefix: string;
  readonly applicationLabel: string;
}
const stockReceipts = [
  'receive',
  'receiveAgainstLines',
  'receiveAgainstSupply',
  'receiveAgainstSupplyWithCost',
  // BILL-FIRST-1: at its own price, and against no order.
  'receiveWithCost',
] as const;
export function isStaffStockReceipt(
  value: unknown,
): value is (typeof stockReceipts)[number] {
  return stockReceipts.some((choice) => choice === value);
}

export const STAFF_STOCK_PLANS = [
  'supply',
  'demand',
  'demandAndTake',
  'demandAndTakeWithCost',
  ...stockReceipts,
] as const;
export type StaffStockPlan = (typeof STAFF_STOCK_PLANS)[number];
export function isStaffStockPlan(value: unknown): value is StaffStockPlan {
  return STAFF_STOCK_PLANS.some((plan) => plan === value);
}

/** RETURN-PART-2: the choices whose lines take stock, so slips come back. */
export const takesStaffStock = (stock: unknown): boolean =>
  stock === true ||
  stock === 'withCost' ||
  stock === 'demandAndTake' ||
  stock === 'demandAndTakeWithCost';

export interface StaffLineColumn {
  readonly label: string;
  readonly format: (typeof STAFF_LINE_FORMATS)[number];
}
export function isStaffLineFormat(
  value: unknown,
): value is StaffLineColumn['format'] {
  return STAFF_LINE_FORMATS.some((format) => format === value);
}

/** The currencies a stored money field accepts (the REPORTS-1 binding). */
export const STORED_MONEY_CURRENCIES = STORED_CURRENCY_CODES;
/** A fixed currency has a registered minor unit, which is the field's scale. */
export const FIXED_MONEY_CURRENCIES = Object.keys(CURRENCY_MINOR_UNITS_V0) as [
  keyof typeof CURRENCY_MINOR_UNITS_V0,
];

const moneyCurrency = z
  .discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('fixed'),
      code: z
        .enum(FIXED_MONEY_CURRENCIES)
        .describe('The one currency every amount of this field is in.'),
    }),
    z
      .strictObject({
        kind: z.literal('stored'),
        fieldId: canonicalId
          .optional()
          .describe(
            "The record type's existing currency field, by its listed field ID. A line field may name its record's (header's) currency field.",
          ),
        fieldLabel: label
          .optional()
          .describe(
            "Or the label of a currency field added in this same record type or change. A line field's label is looked up on the line first, then on its record (header), so every line reads the header's currency.",
          ),
      })
      .refine(
        (stored) =>
          (stored.fieldId === undefined) !== (stored.fieldLabel === undefined),
        'a stored currency names its currency field by fieldId or fieldLabel, not both',
      ),
  ])
  .describe(
    "A money field's currency: fixed (one code) or stored (each record's own currency field, CAD, USD or EUR).",
  );

export const CustomFieldSchema = z
  .strictObject({
    label,
    type: z
      .enum(CUSTOM_FIELD_TYPES)
      .describe(
        'text is one line; longText is paragraphs; number is a whole number; decimal is an exact number with a scale; money is an exact amount with a currency; quantity is an exact amount in a unit; currency is a three-letter currency code (CAD, USD or EUR) that a stored money field reads.',
      ),
    required: z.boolean().optional(),
    ...olderRecords,
    unique: UniqueScopeSchema.optional().describe(
      'A new text or whole-number field may be unique everywhere in the tenant environment, per company on company-owned types, or per parent on line tables. Text ignores case. Omit to allow duplicates.',
    ),
    options: z.array(label).min(1).max(20).optional(),
    scale: z
      .int()
      .min(0)
      .max(LOGICAL_DECIMAL_MAXIMUM_SCALE)
      .optional()
      .describe(
        'Required for type decimal or quantity, and only for them: digits after the decimal point.',
      ),
    currency: moneyCurrency
      .optional()
      .describe('Required for type money, and only for it.'),
    unit: UnitLabelSchema.optional().describe(
      'Required for type quantity, and only for it: the unit as people write it, such as kg, h, m3 or pallet.',
    ),
  })
  .superRefine((field, context) => {
    if (field.olderRecords && !field.required)
      context.addIssue({
        code: 'custom',
        message: 'only a required field says what is asked of older records',
        path: ['olderRecords'],
      });
    if (field.type === 'choice' && !field.options) {
      context.addIssue({
        code: 'custom',
        message: 'a choice field lists its options',
        path: ['options'],
      });
    }
    if (field.type !== 'choice' && field.options) {
      context.addIssue({
        code: 'custom',
        message: 'only a choice field has options',
        path: ['options'],
      });
    }
    const scaled = field.type === 'decimal' || field.type === 'quantity';
    if (scaled !== (field.scale !== undefined))
      context.addIssue({
        code: 'custom',
        message: scaled
          ? 'a decimal or quantity field declares its scale'
          : 'only a decimal or quantity field has a scale',
        path: ['scale'],
      });
    if ((field.type === 'money') !== (field.currency !== undefined))
      context.addIssue({
        code: 'custom',
        message:
          field.type === 'money'
            ? 'a money field declares its currency'
            : 'only a money field has a currency',
        path: ['currency'],
      });
    if ((field.type === 'quantity') !== (field.unit !== undefined))
      context.addIssue({
        code: 'custom',
        message:
          field.type === 'quantity'
            ? 'a quantity field declares its unit'
            : 'only a quantity field has a unit',
        path: ['unit'],
      });
  });
export type CustomField = z.infer<typeof CustomFieldSchema>;

// Plain line scalars can match an exact external data format. Keep the
// existing text, decimal, quantity and money semantics for other choices.
export const CustomLineFieldSchema = z.discriminatedUnion('type', [
  CustomFieldSchema,
  z.strictObject({
    type: z.literal('code'),
    label,
    required: z.boolean().optional(),
    ...olderRecords,
    maximumLength: z.int().min(1).max(4000),
  }),
  z
    .strictObject({
      type: z.literal('exactDecimal'),
      label,
      required: z.boolean().optional(),
      ...olderRecords,
      precision: z.int().min(1).max(38),
      scale: z.int().min(0).max(18),
    })
    .refine((field) => field.scale <= field.precision, {
      path: ['scale'],
      message: 'Decimal places cannot exceed the total number of digits.',
    }),
]);
export type CustomLineField = z.infer<typeof CustomLineFieldSchema>;

/**
 * FIELD-ID-CHOICE-1: an item's explicit identity, set only by the authoring
 * path when the identity its label gives is taken by abandoned storage of
 * another shape: the label's own identity with a numbered suffix. Without a
 * key a change means byte for byte what it meant before; the label stays
 * what the owner typed.
 */
export const LABEL_KEY_MAXIMUM_SUFFIX = 99;
export const labelKey = z
  .string()
  .max(44)
  .regex(/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*_[1-9][0-9]?$/u)
  .optional()
  .describe(
    "Leave out. Set only to keep an identity the authoring check chose: the label's identity with a numbered suffix, such as amount_2.",
  );
export function labelKeyFor(itemLabel: string, suffix: number): string {
  return `${slug(itemLabel)}_${suffix}`;
}
/** The key a change may carry for a label: its own identity plus 2..99. */
export function labelKeyProblem(
  itemLabel: string,
  key: string | undefined,
): string | null {
  if (key === undefined) return null;
  const base = `${slug(itemLabel)}_`;
  const suffix = key.startsWith(base) ? key.slice(base.length) : '';
  return /^[1-9][0-9]?$/u.test(suffix) &&
    Number(suffix) >= 2 &&
    Number(suffix) <= LABEL_KEY_MAXIMUM_SUFFIX
    ? null
    : `the key is the label's own identity with a number from 2 to ${LABEL_KEY_MAXIMUM_SUFFIX}, such as ${base}2`;
}

/**
 * ROLLBACK-DRIFT-2: the identity of a line table that is not `<type>_lines`.
 * The first lines of a record type have that identity whatever their name; when
 * other lines had it before, the authoring path stores the lines' own name here
 * (or that name with a number). Without a key a change means what it meant.
 */
export const lineTableKey = z
  .string()
  .max(44)
  .regex(/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/u)
  .optional()
  .describe(
    "Leave out. Set only to keep an identity the authoring check chose: the label's own identity, or that with a numbered suffix, such as labour or labour_2.",
  );
export function lineTableKeyProblem(
  tableLabel: string,
  key: string | undefined,
): string | null {
  return key === slug(tableLabel) ? null : labelKeyProblem(tableLabel, key);
}

export const addRecordType = z
  .strictObject({
    kind: z.literal('addRecordType'),
    label,
    one: label
      .optional()
      .describe(
        'What one of them is called, such as Sales order for Sales orders.',
      ),
    key: labelKey,
    fields: z.array(CustomFieldSchema).min(1).max(24),
    pricedLines: z
      .strictObject({
        label,
        quantityLabel: label,
        fields: z.array(CustomFieldSchema).max(6).optional(),
      })
      .optional(),
    companyOwnership: z.enum(['entityOwned', 'tenantShared']).optional(),
    companyAccessIndex: z.literal(COMPANY_ACCESS_INDEX).optional(),
  })
  .superRefine((patch, context) => {
    const keyProblem = labelKeyProblem(patch.label, patch.key);
    if (keyProblem)
      context.addIssue({ code: 'custom', path: ['key'], message: keyProblem });
    if (
      patch.pricedLines &&
      (patch.companyOwnership !== 'entityOwned' || patch.fields.length > 20)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['pricedLines'],
        message:
          'Catalog prices require a company-owned record with room for four pricing fields.',
      });
    }
    if (patch.companyAccessIndex && patch.companyOwnership !== 'entityOwned') {
      context.addIssue({
        code: 'custom',
        path: ['companyAccessIndex'],
        message: 'A company access index requires company ownership.',
      });
    }
    if (patch.fields[0]?.type !== 'text') {
      context.addIssue({
        code: 'custom',
        message: "a record type's first field is its name, a text field",
        path: ['fields', 0, 'type'],
      });
    }
  });

export const addField = z
  .strictObject({
    kind: z.literal('addField'),
    entity: canonicalId,
    field: CustomFieldSchema,
    key: labelKey,
    // Stored with new patches so earlier chains reproduce their original screens.
    screens: z.literal('record').optional(),
    // BUILTIN-LINKS-2 (owner ruling 4): a text field holding another record's
    // ID is filled with the ordinary record picker, never a pasted ID.
    pickFrom: canonicalId
      .optional()
      .describe(
        'Only for a text field on the header of a record type that is entered with its lines in a document editor: the listed record type whose ID it holds, such as northstar.app:entity.party for a supplier. People then choose the record by name with the ordinary picker instead of typing its ID.',
      ),
  })
  .superRefine((patch, context) => {
    const keyProblem = labelKeyProblem(patch.field.label, patch.key);
    if (keyProblem)
      context.addIssue({ code: 'custom', path: ['key'], message: keyProblem });
  });

export const addLink = z.strictObject({
  kind: z.literal('addLink'),
  recipientScope: z.enum(['tenantShared', 'entityOwned']).optional(),
  entity: canonicalId,
  label,
  target: canonicalId,
  required: z.boolean().optional(),
  ...olderRecords,
});

export type RecordTypeMember = z.infer<typeof addRecordType>;
export type FieldMember = z.infer<typeof addField>;
export type LinkMember = z.infer<typeof addLink>;

/**
 * OWNER-PURCHASE-2: the accounts a credit note may go against, one named
 * choice per design. A payable credit lowers a cost, a receivable credit
 * lowers income or, for what is written off, is a cost; cash and stock accounts
 * are never among them.
 */
export const STAFF_CREDIT_ROLES = {
  payable: [
    { role: 'northstar.ledger:role.expense', label: 'Expense' },
    { role: 'northstar.ledger:role.other_expense', label: 'Other expense' },
    // SUPPLIER-CREDIT-1: not a cost the author picks, but goods that went back.
    {
      role: 'northstar.ledger:role.purchase_price_variance',
      label: 'The goods sent back',
    },
    // CREDIT-LINE-ACCOUNT-1: the accounts the bill's own lines went to.
    {
      role: 'northstar.openitem:credit.invoice_lines',
      label: 'The bill’s own account, line by line',
    },
  ],
  receivable: [
    { role: 'northstar.ledger:role.revenue', label: 'Revenue' },
    {
      role: 'northstar.ledger:role.discounts_given',
      label: 'Discounts given',
    },
    // BOOKS-GAPS-1: no account of its own but a purpose (`write-off.ts`). What a
    // customer sends back is no cost; what they never pay is one, and says so.
    {
      role: 'northstar.openitem:credit.written_off',
      label: 'Written off: what the customer never pays',
    },
    // MADE-COST-1: the same, where a company keeps such a loss among its other
    // costs too. Each credit names its account, and the account says the kind.
    {
      role: 'northstar.openitem:credit.written_off_any_cost',
      label: 'Written off, on any cost account you name',
    },
    // CREDIT-PART-1: not one account but the invoice's own, line by line.
    {
      role: 'northstar.openitem:credit.invoice_lines',
      label: 'The invoice’s own account, line by line',
    },
  ],
} as const;

/** CREDIT-PART-1: the choice above whose credit takes back invoice lines. */
export const CREDIT_INVOICE_LINES =
  'northstar.openitem:credit.invoice_lines' as const;

/** BOOKS-GAPS-1: the choice above that writes off, and the account behind it. */
export const CREDIT_WRITTEN_OFF =
  'northstar.openitem:credit.written_off' as const;
export const WRITTEN_OFF_ROLE = 'northstar.ledger:role.other_expense' as const;
/** MADE-COST-1: the choice whose credit may name an account of either kind. */
export const CREDIT_WRITTEN_OFF_ANY_COST =
  'northstar.openitem:credit.written_off_any_cost' as const;
export const WRITTEN_OFF_ROLES = [
  'northstar.ledger:role.expense',
  WRITTEN_OFF_ROLE,
] as const;

/** The account's words when `role` may be used in that direction. */
export function staffCreditRoleLabel(
  direction: 'receivable' | 'payable' | undefined,
  role: string | undefined,
): string | undefined {
  return STAFF_CREDIT_ROLES[direction ?? 'receivable'].find(
    (choice) => choice.role === role,
  )?.label;
}

// A side-by-side read of saved values on one selected line. Neither
// stock availability nor a match decision can be inferred from these.
export interface ChargeSourceValues {
  // Other visible lines on this charge for the same receipt line and unit.
  // Neither previous bills nor a claim on the receipt are included.
  readonly otherQuantities?: readonly string[];
  // OWNER-PURCHASE-2: what other issued bills this person may read already
  // bill of the same receipt line, in its unit, over every type of bill that
  // links to it. Absent when nothing about other bills was read.
  readonly issuedElsewhere?: readonly {
    readonly number: string;
    readonly quantity: string;
  }[];
  // The types of bill that link to this receipt line and were not counted
  // whole, by label; null for one this person may not list.
  readonly uncountedBills?: readonly (string | null)[];
  // BATCH-254: how much of this receipt line's stock went back since, in its
  // unit; null when this person's own reads could not tell.
  readonly returned?: string | null;
  readonly order: {
    readonly quantity: string;
    readonly unit: string;
    // The original request's own unit price, in its own currency.
    readonly price?: string;
    readonly currency?: string;
  };
  readonly receipt: {
    readonly quantity: string;
    readonly unit: string;
    readonly currency: string;
    readonly price: string;
  };
  readonly charge: {
    readonly quantity: string;
    readonly unit: string;
    readonly currency: string;
    // Only when the selected line's stored two-place amount is visible.
    readonly amount?: string;
    readonly price: string;
  };
}

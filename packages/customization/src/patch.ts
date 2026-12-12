import {
  postingChoiceSchema,
  postingShape,
  postingPin,
  type targetPostingShape,
} from './open-item-posting.js';
import { TemplateBindingPatchSchema } from './record-template-binding.js';
import { BillingPlanSchema } from '../../canonical-model/src/billing.js';
import { MAXIMUM_LIFECYCLE_STATES } from '../../canonical-model/src/line-rows.js';
import { MapViewRevisionSchema } from './map-revision.js';
import { AddReportRevisionSchema } from './report-revision.js';
import { AddMeasureRevisionSchema } from './measure-revision.js';
import { PopupRevisionSchema } from '../../canonical-model/src/popup-actions.js';
import { PresentationRevisionPatchSchema } from './presentation-revision.js';
import { BoardViewRevisionSchema } from './board-revision.js';
import { CalendarViewRevisionSchema } from './calendar-revision.js';
import { CalendarResourceRowsRevisionSchema } from './resource-rows-revision.js';
import { TimelineViewRevisionSchema } from './timeline-view-revision.js';
import { BookingSetPatch } from './booking-set.js';
import { LayoutRevisionSchema } from './layout-revision.js';
import { AddDerivedValueSchema } from './derived-value.js';
import {
  COMPANY_ACCESS_INDEX,
  CURRENCY_MINOR_UNITS_V0,
  STORED_CURRENCY_CODES,
  LOGICAL_DECIMAL_MAXIMUM_SCALE,
  UnitLabelSchema,
  UniqueScopeSchema,
  DATE_TIME_PATCH_VERSION,
  DateTimeZoneSourceSchema,
  CalculatedDisplayFieldDefinitionSchema,
  FormulaValidationRuleDefinitionSchema,
  OperationRoleKeySchema,
  type CalculatedDisplayField,
  type FormulaValidationRule,
} from '@north-star/canonical-model';
import { z } from 'zod';
import {
  ResourceBlockPatch,
  ResourceEligibilityPatch,
} from './booking-rules.js';
import { BookingClassPatch } from './booking-class.js';
import {
  BookableResourcePatch,
  BookingSlotPatch,
  BookingSlotTasksPatch,
} from './booking-slot.js';
import { BookingStatesPatch } from './booking-states.js';
import {
  CustomerLinkDefinitionSchema,
  DocumentTemplateRevisionSchema,
} from '../../canonical-model/src/document-template-schema.js';
import {
  DeclareOpenItemApplicationSchema,
  DeclareOpenItemSchema,
} from './open-item-role.js';
import { BindRatePlanSchema, recordBindingIds } from './billing-binding.js';
import { DeclareLineStockSchema, recordLineStockIds } from './line-stock.js';
import { DeclareLineFillSchema, recordLineFillIds } from './line-fill.js';
import { TimeClockRulesPatch, TimeEntriesPatch } from './time-clock.js';
import { WorkLogPatch } from './work-log.js';
import { GuardMovePatch } from './guard-move.js';
import {
  DeclareDocumentGenerationSchema,
  recordGenerationIds,
} from './document-generation.js';
import {
  DocumentCategoryDefinitionSchema,
  DocumentFilesFieldDefinitionSchema,
  DocumentSignatureFieldDefinitionSchema,
  ConsentLocaleSchema,
  ConsentRevisionSchema,
  ConsentTextSchema,
  ConsentTitleSchema,
  WorkflowDefinitionSchema,
} from '../../canonical-model/src/schemas.js';

/**
 * The typed semantic patch a tenant customization is made of (ADR-0013). Every
 * channel -- the command line, the Customize screen and the model -- emits one
 * typed change. A request outside the supported kinds is a typed
 * `unsupported` result naming the missing capability, never partial output.
 *
 * Targets are canonical ids, never labels, so re-applying a recorded patch to
 * the base it was authored against is deterministic interpretation.
 */
export const MAXIMUM_LIFECYCLE_TRANSITIONS = 24;

export const CUSTOMIZATION_PATCH_VERSION =
  'northstar.customization-patch/v1' as const;

const canonicalId = z
  .string()
  .min(5)
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
const label = z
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

const addRecordType = z
  .strictObject({
    kind: z.literal('addRecordType'),
    label,
    fields: z.array(CustomFieldSchema).min(1).max(24),
    companyOwnership: z.enum(['entityOwned', 'tenantShared']).optional(),
    companyAccessIndex: z.literal(COMPANY_ACCESS_INDEX).optional(),
  })
  .superRefine((patch, context) => {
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

const addField = z.strictObject({
  kind: z.literal('addField'),
  entity: canonicalId,
  field: CustomFieldSchema,
  // Stored with new patches so earlier chains reproduce their original screens.
  screens: z.literal('record').optional(),
});

const addChoice = z.strictObject({
  kind: z.literal('addChoice'),
  enumField: canonicalId,
  option: label,
});

const declareLifecycle = z.strictObject({
  kind: z.literal('declareLifecycle'),
  // One counted line table per header, selected by its required source link.
  // A cap refers to the record types that count the same source line.
  progress: z
    .strictObject({
      sourceLink: canonicalId,
      quantity: canonicalId,
      unit: canonicalId,
      apply: label,
      undo: label,
      cap: z.discriminatedUnion('kind', [
        z.strictObject({
          kind: z.literal('stored'),
          quantity: canonicalId,
          unit: canonicalId,
        }),
        z.strictObject({
          kind: z.literal('net'),
          from: canonicalId,
          minus: canonicalId.optional(),
        }),
        z.strictObject({ kind: z.literal('reduce'), of: canonicalId }),
      ]),
    })
    .optional(),
  entity: canonicalId,
  initial: label,
  states: z
    .array(
      z.strictObject({
        label,
        role: z
          .enum(['success', 'attention', 'blocked', 'inProgress'])
          .optional(),
      }),
    )
    .min(2)
    // LINE-ROWS-1 (G6; owner ruling 2026-11-28): up to twelve states. A
    // twelve-state process needs more than twelve moves, so 24.
    .max(MAXIMUM_LIFECYCLE_STATES),
  transitions: z
    .array(
      z.strictObject({
        label,
        from: label,
        to: label,
      }),
    )
    .min(1)
    .max(MAXIMUM_LIFECYCLE_TRANSITIONS),
});

/**
 * LINE-ROWS-1 (G6; owner ruling 2026-11-28): a declared lifecycle grows
 * add-only after publish. New states append after the existing ones and new
 * actions join existing or new states; nothing existing is renamed, removed,
 * reordered or re-pointed, and the initial state stays. At most twelve
 * states in all.
 */
const extendLifecycle = z
  .strictObject({
    kind: z.literal('extendLifecycle'),
    entity: canonicalId,
    states: z
      .array(
        z.strictObject({
          label,
          role: z
            .enum(['success', 'attention', 'blocked', 'inProgress'])
            .optional(),
        }),
      )
      .max(MAXIMUM_LIFECYCLE_STATES - 2),
    transitions: z
      .array(z.strictObject({ label, from: label, to: label }))
      .max(MAXIMUM_LIFECYCLE_TRANSITIONS),
  })
  .refine((value) => value.states.length + value.transitions.length > 0, {
    message: 'an extension adds at least one state or action',
  });

/**
 * X30-APPROVAL-BLOCK (X11): put the approval block on, or take it off
 * (`required: false`): one lifecycle `action` of a record type, or the record
 * type's edits (`changes: true`) while its lifecycle (or its header's, for a
 * line table) is in one of `whileIn`. The requester may not decide unless
 * requesterMayDecide is true. First-party record types are included.
 */
const requireApproval = z
  .strictObject({
    kind: z.literal('requireApproval'),
    entity: canonicalId,
    action: label.optional(),
    argumentFields: z.array(canonicalId).min(1).max(32).optional(),
    changes: z.literal(true).optional(),
    whileIn: z.array(label).min(1).max(12).optional(),
    requesterMayDecide: z.boolean().optional(),
    required: z.boolean().optional(),
  })
  .refine(
    (patch) =>
      !patch.argumentFields ||
      (patch.action !== undefined && patch.required !== false),
    { message: 'argument fields belong to an approved move' },
  )
  .refine(
    (patch) => (patch.action === undefined) !== (patch.changes === undefined),
    {
      message: 'an approval names one action, or changes',
    },
  )
  .refine(
    (patch) =>
      patch.changes === undefined
        ? patch.whileIn === undefined
        : patch.required === false || patch.whileIn !== undefined,
    { message: 'an approval of changes names the states it applies in' },
  );

/**
 * LINKED-STEP S1 (note §2): when a person confirms `action` on a record of
 * `entity`, the same confirmation also does `operation` on the record the
 * stored link `link` names. S1: the confirmation moment and *Stop* on an empty
 * link are the only choices. `remove: true` takes the step off.
 */
const addLinkedStep = z
  .strictObject({
    kind: z.literal('addLinkedStep'),
    entity: canonicalId,
    action: label,
    link: canonicalId.optional(),
    operation: canonicalId.optional(),
    time: z.literal('confirmation').optional(),
    whenLinkEmpty: z.literal('stop').optional(),
    remove: z.literal(true).optional(),
  })
  .refine(
    (patch) =>
      patch.remove === true
        ? patch.link === undefined && patch.operation === undefined
        : patch.link !== undefined && patch.operation !== undefined,
    { message: 'a linked step names its link and operation, or is removed' },
  );

const addLineTable = z.strictObject({
  kind: z.literal('addLineTable'),
  entity: canonicalId,
  label,
  fields: z.array(CustomFieldSchema).min(1).max(15),
});

const addLink = z.strictObject({
  kind: z.literal('addLink'),
  recipientScope: z.enum(['tenantShared', 'entityOwned']).optional(),
  entity: canonicalId,
  label,
  target: canonicalId,
  required: z.boolean().optional(),
});

const arrangeLayout = z
  .strictObject({
    kind: z.literal('arrangeLayout'),
    surface: canonicalId,
    upFront: z.array(canonicalId).max(30).optional(),
    order: z.array(canonicalId).max(16).optional(),
    hide: z.array(canonicalId).max(16).optional(),
    relabel: z
      .array(z.strictObject({ field: canonicalId, label }))
      .max(16)
      .optional(),
  })
  .superRefine((patch, context) => {
    if (!patch.order && !patch.hide && !patch.relabel && !patch.upFront) {
      context.addIssue({
        code: 'custom',
        message: 'a layout change orders, hides or relabels at least one field',
      });
    }
  });

const saveListView = z.strictObject({
  kind: z.literal('saveListView'),
  surface: canonicalId,
  label,
  columns: z.array(canonicalId).min(1).max(16),
  sort: z
    .array(
      z.strictObject({
        column: canonicalId,
        direction: z.enum(['ascending', 'descending']),
      }),
    )
    .max(3),
  // LIST-FILTERS: pin a value (a declared filter value, a choice option or a
  // status of the record type), or say 'mine' through a link to the workers.
  // The reserved operand never appears here: apply writes it into the view.
  filters: z
    .array(
      z.union([
        z.strictObject({
          field: canonicalId,
          value: z.string().min(1).max(240),
        }),
        z.strictObject({
          field: canonicalId,
          viewer: z.literal('linkedRecord'),
        }),
      ]),
    )
    .max(3),
});

// ADR-0087: a versioned add-only member with a discriminated target that a
// later schema version may widen. Its logical type is `dateTime`.
export const AddDateTimeFieldSchema = z.strictObject({
  kind: z.literal('addDateTimeField'),
  schemaVersion: z.literal(DATE_TIME_PATCH_VERSION),
  target: z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('tenantRecordType'),
      recordTypeId: canonicalId,
    }),
  ]),
  fieldId: canonicalId,
  label,
  required: z.boolean(),
  zoneSource: DateTimeZoneSourceSchema,
});

// TAX-2: declare document tax on a document type that already carries an
// issuing role with lines (an open item). The member adds the fields the tax
// block names, by IDs generated from the entity and fixed labels, and appends
// the `documentTaxes` entry; the platform assesses tax at issue.
export const OpenItemPostingChoiceSchema = postingChoiceSchema(canonicalId);
export const DeclareDocumentTaxSchema = z.strictObject({
  kind: z.literal('declareDocumentTax'),
  schemaVersion: z.literal('v6'),
  entity: canonicalId.describe('A listed taxable document type, by its ID.'),
  taxPoint: z
    .boolean()
    .optional()
    .describe(
      'Add an optional "Tax point" date on the document: the date tax is assessed at, else the document date. Required for a credit-side document, which carries the original document\'s date.',
    ),
  lineExemptions: z
    .boolean()
    .optional()
    .describe(
      'Add optional "Exemption reason" and "Exempt components" text fields on each line.',
    ),
});

// P2P-1: declare how an issued document's lines match the order line each
// names and, for goods, the delivery line it consumes. The member names
// existing fields and links by ID (listed in the match targets); the rule ID,
// its version and the tolerance setting are derived from the document type.
const matchFieldIds = z.strictObject({
  quantityFieldId: canonicalId,
  unitPriceFieldId: canonicalId,
  discountFieldId: canonicalId.optional(),
  classFieldId: canonicalId.optional(),
  unitFieldId: canonicalId.optional(),
});
export const DeclareDocumentMatchSchema = z.strictObject({
  kind: z.literal('declareDocumentMatch'),
  schemaVersion: z.literal('v6'),
  entity: canonicalId.describe('A listed matchable document type, by its ID.'),
  line: matchFieldIds.describe(
    "Fields of the document's line type: quantity, unit price, optional discount percent, optional class (with twoWayClasses) and optional unit (with order.unitFieldId).",
  ),
  order: z
    .strictObject({
      relationId: canonicalId,
      unitPriceFieldId: canonicalId,
      discountFieldId: canonicalId.optional(),
      quantityFieldId: canonicalId,
      unitFieldId: canonicalId.optional(),
      parentRelationId: canonicalId,
      currencyFieldId: canonicalId,
    })
    .describe(
      "The line's link to its order line, that line's price, discount, quantity and unit fields, its parent relation and the order header's currency field.",
    ),
  delivery: z
    .strictObject({
      progressLinkId: canonicalId,
      unitCostFieldId: canonicalId.optional(),
      currencyFieldId: canonicalId,
    })
    .optional()
    .describe(
      "Goods lines: the listed progress link they consume a delivery line through, the delivery line's unit cost and the delivery header's currency field.",
    ),
  priceBasis: z
    .enum(['deliveryCostElseOrder', 'order'])
    .describe(
      "deliveryCostElseOrder: expect the delivery's unit cost when it has one, else the order's net price. order: always the order's net price.",
    ),
  twoWayClasses: z
    .array(z.string().min(1).max(180))
    .min(1)
    .max(16)
    .optional()
    .describe(
      'Line classes matched to the order only (services, freight); needs line.classFieldId.',
    ),
  deciderPermissionId: canonicalId.describe(
    "A listed transition permission on the document type: who approves a price difference beyond the owner's tolerance.",
  ),
});

// Price publication and source attachment have separate authority. This
// authored member carries structural choices only.
const rateStructure = z
  .strictObject(BillingPlanSchema.shape)
  .omit({ bindings: true });
const addRatePlanVersion = z.strictObject({
  kind: z.literal('addRatePlanVersion'),
  schemaVersion: z.literal('v6'),
  ratePlan: rateStructure.pipe(BillingPlanSchema),
});

const ChangeMemberSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('declareJournalCostObject'),
    operationId: canonicalId,
    entityId: canonicalId,
    scope: z.enum(['header', 'line']),
    relationId: canonicalId,
  }),
  ResourceBlockPatch,
  ResourceEligibilityPatch,
  BookingClassPatch,
  BookableResourcePatch,
  BookingSlotPatch,
  BookingSlotTasksPatch,
  // BOOKING-SLOT-UI slice 3: when each role may be booked.
  BookingStatesPatch,
  addRatePlanVersion,
  // BILLING-BINDINGS 1a: usually rides with addRatePlanVersion.
  BindRatePlanSchema,
  DeclareLineStockSchema,
  // BOM-1: fill lines from a linked record.
  DeclareLineFillSchema,
  // TIME-CLOCK slice 1: a time block and the business's time rules.
  TimeEntriesPatch,
  TimeClockRulesPatch,
  // WORK-LOG slice 1: a work log on a record type.
  WorkLogPatch,
  // X5-DOCGEN: one record raises another.
  DeclareDocumentGenerationSchema,
  DeclareOpenItemSchema,
  DeclareOpenItemApplicationSchema,
  AddDateTimeFieldSchema,
  z.strictObject({
    kind: z.literal('addAddressField'),
    schemaVersion: z.literal('v6'),
    entity: canonicalId,
    fieldId: canonicalId,
    label,
    required: z.boolean(),
  }),
  z.strictObject({
    kind: z.literal('addMapPlacement'),
    schemaVersion: z.literal('v6'),
    placementId: canonicalId,
    surfaceId: canonicalId,
    fieldId: canonicalId,
    sectionId: z.string().min(1).max(512),
  }),
  MapViewRevisionSchema,
  BoardViewRevisionSchema,
  CalendarViewRevisionSchema,
  CalendarResourceRowsRevisionSchema,
  TimelineViewRevisionSchema,
  BookingSetPatch,
  TemplateBindingPatchSchema,
  AddReportRevisionSchema,
  AddMeasureRevisionSchema,
  AddDerivedValueSchema,
  addRecordType,
  addField,
  addChoice,
  addLink,
  addLineTable,
  declareLifecycle,
  extendLifecycle,
  requireApproval,
  addLinkedStep,
  DeclareDocumentTaxSchema,
  DeclareDocumentMatchSchema,
  OpenItemPostingChoiceSchema.extend({
    shape: postingShape
      .extend({ ruleId: canonicalId, lineRoleFieldId: canonicalId.nullable() })
      .optional(),
  }),
  arrangeLayout,
  saveListView,
  CustomerLinkDefinitionSchema.extend({
    kind: z.literal('declareCustomerLink'),
    schemaVersion: z.literal('northstar.customer-link/v1'),
  }),
  DocumentTemplateRevisionSchema.extend({
    kind: z.literal('addDocumentTemplateRevision'),
    retireCustomerLinks: z.array(canonicalId).min(1).optional(),
    schemaVersion: z.literal('northstar.document-template-revision/v1'),
    previousRevisionId: canonicalId.nullable(),
  }),
  z.strictObject({
    kind: z.literal('retireDocumentTemplate'),
    retireCustomerLinks: z.array(canonicalId).min(1).optional(),
    schemaVersion: z.literal('northstar.document-template-retire/v1'),
    templateId: canonicalId,
    previousRevisionId: canonicalId,
  }),
  // X14 4a-1: a files field or a signature slot, one strict arm per type.
  z.discriminatedUnion('type', [
    DocumentFilesFieldDefinitionSchema.extend({
      kind: z.literal('addDocumentField'),
      schemaVersion: z.literal('northstar.document-field/v1'),
    }),
    // A slot is added active; only retireSignatureSlot retires it.
    DocumentSignatureFieldDefinitionSchema.omit({ lifecycle: true }).extend({
      kind: z.literal('addDocumentField'),
      schemaVersion: z.literal('northstar.document-field/v1'),
    }),
  ]),
  // SIGN-SLOT-CUSTOMIZE S1: new consent words under a higher revision, guarded
  // by the revision the form was opened at (design note section 3.2).
  z.strictObject({
    kind: z.literal('amendSignatureConsent'),
    schemaVersion: z.literal('northstar.signature-consent-amend/v1'),
    fieldId: canonicalId,
    fromRevision: ConsentRevisionSchema,
    revision: ConsentRevisionSchema,
    locale: ConsentLocaleSchema,
    title: ConsentTitleSchema,
    text: ConsentTextSchema,
  }),
  // SIGN-SLOT-CUSTOMIZE S1: a slot is retired, never removed (section 3.3).
  z.strictObject({
    kind: z.literal('retireSignatureSlot'),
    schemaVersion: z.literal('northstar.signature-slot-retire/v1'),
    fieldId: canonicalId,
    retireCustomerLinks: z.array(canonicalId).min(1).optional(),
  }),
  DocumentCategoryDefinitionSchema.extend({
    kind: z.literal('addUploadCategory'),
    schemaVersion: z.literal('northstar.document-category/v1'),
  }),
  z.strictObject({
    kind: z.literal('addMetricCard'),
    surface: canonicalId,
    label,
    view: canonicalId.optional(),
    sumField: canonicalId.optional(),
  }),
]);

/** The kind of a member schema; a member split by `type` is a nested union. */
export function customizationMemberKind(
  schema:
    | { shape: { kind: { value: string } } }
    | { options: readonly { shape: { kind: { value: string } } }[] },
): string {
  return 'shape' in schema
    ? schema.shape.kind.value
    : schema.options[0]!.shape.kind.value;
}

export const CUSTOMIZATION_CHANGE_MEMBER_KINDS = Object.freeze(
  ChangeMemberSchema.options.map(customizationMemberKind),
);

const singlePatchKinds = [
  PresentationRevisionPatchSchema,
  PopupRevisionSchema.extend({ kind: z.literal('addPopupActionRevision') }),
  LayoutRevisionSchema,
  ...ChangeMemberSchema.options,
  z.strictObject({
    kind: z.literal('saveWorkflow'),
    workflow: WorkflowDefinitionSchema,
  }),
  // CROSS-RECORD-RULES S1: a move that waits for a linked record (its own draft).
  GuardMovePatch,
  z.strictObject({
    kind: z.literal('narrowPermission'),
    target: z.strictObject({
      kind: z.literal('operation'),
      id: canonicalId,
    }),
    roleKey: OperationRoleKeySchema,
  }),
  z.strictObject({
    kind: z.literal('unNarrowPermission'),
    target: z.strictObject({
      kind: z.literal('operation'),
      id: canonicalId,
    }),
    roleKey: OperationRoleKeySchema,
  }),
] as const;

/**
 * The schema of each change member and single patch, by kind. The AI drafter
 * generates its description of a kind from these (MIGRATION-RULE rule 12);
 * parsing still goes through `parseCustomizationPatch` only.
 */
export const CUSTOMIZATION_MEMBER_SCHEMAS: Readonly<Record<string, z.ZodType>> =
  Object.freeze(
    Object.fromEntries(
      [...singlePatchKinds, ...ChangeMemberSchema.options].map((schema) => [
        customizationMemberKind(schema),
        schema as z.ZodType,
      ]),
    ),
  );

const validationPatch: z.ZodObject<
  {
    kind: z.ZodLiteral<'addValidation'>;
    rule: z.ZodType<FormulaValidationRule>;
  },
  z.core.$strict
> = z.strictObject({
  kind: z.literal('addValidation'),
  rule: FormulaValidationRuleDefinitionSchema,
});
const calculatedDisplayPatch: z.ZodObject<
  {
    kind: z.ZodLiteral<'addCalculatedDisplayField'>;
    field: z.ZodType<CalculatedDisplayField>;
  },
  z.core.$strict
> = z.strictObject({
  kind: z.literal('addCalculatedDisplayField'),
  field: CalculatedDisplayFieldDefinitionSchema,
});
const SinglePatchSchema: z.ZodDiscriminatedUnion<
  [
    ...typeof singlePatchKinds,
    typeof validationPatch,
    typeof calculatedDisplayPatch,
  ],
  'kind'
> = z.discriminatedUnion('kind', [
  ...singlePatchKinds,
  validationPatch,
  calculatedDisplayPatch,
]);
type ParsedPatch = z.infer<typeof SinglePatchSchema>;
export type SingleCustomizationPatch =
  ParsedPatch | (Extract<ParsedPatch, { kind: 'addField' }> & { legacy: true });

export const MAX_CUSTOMIZATION_CHANGE_PATCHES = 16;
const changeSet = z.strictObject({
  kind: z.literal('changeSet'),
  patches: z
    .array(ChangeMemberSchema)
    .min(2)
    .max(MAX_CUSTOMIZATION_CHANGE_PATCHES),
});
export const CustomizationPatchSchema: z.ZodDiscriminatedUnion<
  [typeof SinglePatchSchema, typeof changeSet],
  'kind'
> = z.discriminatedUnion('kind', [SinglePatchSchema, changeSet]);
export type CustomizationPatch =
  SingleCustomizationPatch | z.infer<typeof changeSet>;
export type CustomizationPatchKind = CustomizationPatch['kind'];
export const CUSTOMIZATION_PATCH_KINDS = Object.freeze([
  'declareResourceBlock',
  'declareResourceEligibility',
  'declareBookingClass',
  'declareBookableResource',
  'declareBookingSlot',
  'addBookingSlotTasks',
  'limitBookingStates',
  'addRatePlanVersion',
  'bindRatePlan',
  'declareLineStock',
  'declareLineFill',
  'addTimeEntries',
  'setTimeClockRules',
  'addWorkLog',
  'declareDocumentGeneration',
  'addDateTimeField',
  'addAddressField',
  'addMapPlacement',
  'addRecordType',
  'addField',
  'addChoice',
  'addLink',
  'addLineTable',
  'declareLifecycle',
  'extendLifecycle',
  'requireApproval',
  'addLinkedStep',
  'declareDocumentTax',
  'declareDocumentMatch',
  'declareJournalCostObject',
  'declareOpenItemPosting',
  'arrangeLayout',
  'addLayoutRevision',
  'addMapViewRevision',
  'addPopupActionRevision',
  'addPresentationRevision',
  'addBoardViewRevision',
  'addCalendarViewRevision',
  'addCalendarResourceRowsRevision',
  'addTimelineViewRevision',
  'declareBookingSet',
  'addRecordTemplateBindingRevision',
  'addReportRevision',
  'addMeasureRevision',
  'saveListView',
  'addValidation',
  'guardMove',
  'addCalculatedDisplayField',
  'addDerivedValue',
  'addMetricCard',
  'addDocumentField',
  'amendSignatureConsent',
  'retireSignatureSlot',
  'addUploadCategory',
  'declareOpenItem',
  'declareOpenItemApplication',
  'declareCustomerLink',
  'addDocumentTemplateRevision',
  'retireDocumentTemplate',
  'narrowPermission',
  'unNarrowPermission',
  'saveWorkflow',
  'changeSet',
] as const satisfies readonly CustomizationPatchKind[]);

export interface UnsupportedCustomization {
  readonly status: 'unsupported';
  /** The capability the request needs and v1 does not have. */
  readonly missingCapability: string;
  readonly message: string;
}

export type ParsedCustomizationPatch =
  | { readonly patch: CustomizationPatch; readonly status: 'parsed' }
  | UnsupportedCustomization
  | { readonly issues: readonly string[]; readonly status: 'invalid' };

/**
 * Reads one patch. A `kind` this version does not know is `unsupported` with
 * that kind named; a known kind with a malformed body is `invalid` with every
 * issue listed. Nothing is ever approximated.
 */
export function parseCustomizationPatch(
  input: unknown,
): ParsedCustomizationPatch {
  const kind = patchKind(input);
  if (
    typeof kind !== 'string' ||
    !(CUSTOMIZATION_PATCH_KINDS as readonly string[]).includes(kind)
  ) {
    return unsupportedKind(kind);
  }
  if (kind === 'changeSet') {
    const patches = (input as { patches?: unknown }).patches;
    if (
      Array.isArray(patches) &&
      patches.length <= MAX_CUSTOMIZATION_CHANGE_PATCHES
    ) {
      for (const patch of patches) {
        const memberKind = patchKind(patch);
        if (memberKind === 'addCalculatedDisplayField')
          return unsupported(
            'calculated displays in a grouped draft',
            'A calculated display needs its own draft.',
          );
        if (memberKind === 'addValidation')
          return unsupported(
            'validation in a grouped draft',
            'Validation needs its own draft.',
          );
        if (memberKind === 'guardMove')
          return unsupported(
            'move rules in a grouped draft',
            'A rule on an action needs its own draft.',
          );
        if (
          memberKind === 'narrowPermission' ||
          memberKind === 'unNarrowPermission'
        )
          return unsupported(
            'action permission changes in a grouped draft',
            'Action permission changes need their own draft.',
          );
        if (
          typeof memberKind === 'string' &&
          !(CUSTOMIZATION_PATCH_KINDS as readonly string[]).includes(memberKind)
        )
          return unsupportedKind(memberKind);
      }
    }
  }
  const parsed = CustomizationPatchSchema.safeParse(input);
  if (!parsed.success) {
    return Object.freeze({
      issues: Object.freeze(
        parsed.error.issues.map(
          (issue) =>
            `${issue.path.length > 0 ? `${issue.path.join('.')}: ` : ''}${issue.message}`,
        ),
      ),
      status: 'invalid' as const,
    });
  }
  return Object.freeze({ patch: parsed.data, status: 'parsed' as const });
}

function patchKind(input: unknown): unknown {
  return typeof input === 'object' && input !== null && 'kind' in input
    ? input.kind
    : undefined;
}

function unsupportedKind(kind: unknown): UnsupportedCustomization {
  const name =
    typeof kind === 'string' && kind.trim() !== '' ? kind : 'unnamed';
  return unsupported(
    name,
    `This version does not support patch kind "${name}".`,
  );
}

export function unsupported(
  missingCapability: string,
  message: string,
): UnsupportedCustomization {
  return Object.freeze({
    message,
    missingCapability,
    status: 'unsupported' as const,
  });
}

/** Bind new authoring choices once, before persistence. Replay parses the stored member verbatim. */
export function preparePatchForRecording(
  patch: CustomizationPatch,
  definition?: Parameters<typeof targetPostingShape>[0],
): CustomizationPatch {
  const bindNewMember = <
    T extends Exclude<CustomizationPatch, { kind: 'changeSet' }>,
  >(
    member: T,
  ): T =>
    member.kind === 'declareOpenItemPosting' && definition
      ? {
          ...member,
          shape: postingPin(definition, member),
        }
      : member.kind === 'bindRatePlan'
        ? (recordBindingIds(member) as T)
        : member.kind === 'declareLineStock'
          ? (recordLineStockIds(member) as T)
          : member.kind === 'declareLineFill'
            ? (recordLineFillIds(member) as T)
            : member.kind === 'declareDocumentGeneration'
              ? (recordGenerationIds(member) as T)
              : member.kind === 'addField'
                ? { ...member, screens: 'record' as const }
                : member.kind === 'addRecordType' &&
                    member.companyOwnership === 'entityOwned'
                  ? { ...member, companyAccessIndex: COMPANY_ACCESS_INDEX }
                  : member;
  return patch.kind === 'changeSet'
    ? { ...patch, patches: patch.patches.map(bindNewMember) }
    : bindNewMember(patch);
}

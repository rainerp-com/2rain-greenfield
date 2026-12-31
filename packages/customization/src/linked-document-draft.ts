import { relationLabels } from './relation-labels.js';
import { mainLinesOf } from '../../canonical-model/src/main-lines.js';
import { chargeColumns } from './editable-charge.js';
import { isDeepStrictEqual } from 'node:util';
import {
  type V6AuthoredApplicationPackage,
  COMPANY_ACCESS_INDEX,
  PRICE_DIFFERENCE_ROLE,
  isOpenItemIssue,
  itemFlowsOf,
  bindOpenItems,
  type OpenItemOperationBinding,
  comparisonKey,
  deliveryAccounts,
  loneDeliveries,
  loneDeliveryPath,
  postedDeliveryPath,
  type ReceiptComparison,
  receiptOrderFields,
  normalizeApplicationPackage,
} from '@north-star/canonical-model';
import {
  isStaffLineValueType,
  type StaffLineValueType,
  isStaffLineFormat,
  isStaffStockPlan,
  takesStaffStock,
  STAFF_LINE_FORMATS,
  type StaffLineColumn,
  type StaffStockPlan,
  distinctStaffReferences,
  CREDIT_INVOICE_LINES,
  CREDIT_WRITTEN_OFF,
  CREDIT_WRITTEN_OFF_ANY_COST,
  WRITTEN_OFF_ROLE,
  WRITTEN_OFF_ROLES,
  staffCreditRoleLabel,
  type StaffLineReference,
  type StaffInvoiceReceipt,
} from '../../canonical-model/src/record-members.js';
import {
  catalogDefinition,
  draftLineBilling,
  lineBillingKey,
  lineBillingMember,
  lineBillingTargets,
  takenBillingTargets,
} from './document-generation-draft.js';
import { writesOffRole } from '../../canonical-model/src/write-off.js';
import { PLANNED_STAGE_LABELS, stageIdsOf } from './bill-stage-words.js';
import { isLineEntity, linkTarget } from './apply/editor.js';
import {
  isTenantId,
  lineTableEntityId,
  slug,
  recordTypeEntityId,
  tierBoundary,
} from './apply/shared.js';
import { applyCustomizationPatches } from './apply.js';
import { hasStockCostInputs } from './line-stock.js';
import { lineStockTargets, draftLineStock } from './line-stock-draft.js';
import { journalCostObjectTargets } from './targets.js';
import { goodsReturnOf } from './supplier-return-draft.js';
import { timeEntriesChange } from './time-clock.js';
import {
  draftStockedBooking,
  stockedBookingTerms,
} from './stocked-booking-draft.js';
import {
  parseCustomizationPatch,
  pinCompiledPostings,
  preparePatchForRecording,
  type CustomizationPatch,
} from './patch.js';

// Authored definitions can omit the default active lifecycle. Require a unique
// record and contextual Builder on the same get query and in the same module.
function hasBuilder(
  base: V6AuthoredApplicationPackage,
  target: string,
): boolean {
  if (
    !Array.isArray(base.queries) ||
    !Array.isArray(base.surfaces) ||
    tierBoundary(target)
  )
    return false;
  return base.queries.some((query) => {
    if (
      !query?.queryId ||
      query.queryType !== 'get' ||
      query.sourceEntity?.targetId !== target ||
      (query.lifecycle ?? 'active') !== 'active'
    )
      return false;
    const paired = base.surfaces.filter(
      (surface) =>
        surface?.dataSource?.targetId === query.queryId &&
        (surface.lifecycle ?? 'active') === 'active',
    );
    const records = paired.filter(
      (surface) =>
        surface.archetype === 'record' && surface.surfaceRole === 'record',
    );
    const builders = paired.filter(
      (surface) => surface.archetype === 'builder',
    );
    const builder = builders[0];
    return (
      builders.length === 1 &&
      records.length === 1 &&
      builder?.workspace?.membership === 'contextual' &&
      !!builder.module?.targetId &&
      builder.module.targetId === records[0]?.module?.targetId
    );
  });
}

// Store money against the header's currency so billing and reporting
// can read the same declared amount. Plain decimal fields stay unitless.
const lineFormats = {
  shortCode: { type: 'code', maximumLength: 32 },
  code: { type: 'code', maximumLength: 80 },
  exactDecimal: { type: 'exactDecimal', precision: 38, scale: 18 },
  money: {
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
  },
} as const satisfies Record<StaffLineColumn['format'], object>;

// Keep both sides of the cap at the same precision. Stock accepts nine
// decimal places and progress allows twenty whole digits.
const stockPrecision = { precision: 29, scale: 9 } as const;
function requiredQuantity(label: string) {
  return {
    label,
    type: 'exactDecimal',
    ...stockPrecision,
    required: true,
  } as const;
}

function requiredColumn({ label, format }: StaffLineColumn) {
  return { label: label.trim(), ...lineFormats[format], required: true };
}

// Use the editor's actual picker and page. Only a live, independent record
// type may be the target. The staff gateway checks each read permission too.
export function staffLineReferenceTargets(authored: unknown) {
  const base = authored as V6AuthoredApplicationPackage | null;
  if (
    !base?.package?.namespace ||
    !Array.isArray(base.entities) ||
    !Array.isArray(base.queries) ||
    !Array.isArray(base.surfaces) ||
    !Array.isArray(base.relations) ||
    !Array.isArray(base.fields)
  )
    return [];
  const source = base as unknown as Parameters<typeof linkTarget>[0];
  return base.entities
    .flatMap((entity) => {
      const target = entity.entityId;
      if (
        !entity.label ||
        (entity.lifecycle ?? 'active') !== 'active' ||
        tierBoundary(target) ||
        isLineEntity(source, target)
      )
        return [];
      const picker = linkTarget(source, target);
      if (!picker) return [];
      const queries = [
        ...new Set([picker.queryId, picker.getQueryId, picker.pageQueryId]),
      ];
      if (
        !queries.every((id) =>
          base.queries.some(
            (q) =>
              q.queryId === id &&
              (q.lifecycle ?? 'active') === 'active' &&
              q.sourceEntity.targetId === target &&
              q.queryType === (id === picker.queryId ? 'list' : 'get'),
          ),
        ) ||
        !base.surfaces.some(
          (page) =>
            page.surfaceId === picker.surfaceId &&
            (page.lifecycle ?? 'active') === 'active',
        )
      )
        return [];
      return [{ label: entity.label, target, queries }];
    })
    .sort(
      (a, b) =>
        a.label.localeCompare(b.label) || a.target.localeCompare(b.target),
    );
}

/** Only offer an unambiguous stored quantity on a company record's lines.
 * One line can feed at most one matched receipt measure. */
export function receiptLineSource(
  authored: unknown,
  header: string,
  againstSupply = false,
) {
  const base = authored as V6AuthoredApplicationPackage;
  if (
    !isTenantId(header) ||
    !linkTarget(base as unknown as Parameters<typeof linkTarget>[0], header)
      ?.companyOwned
  )
    return null;
  const line = mainLinesOf(base, header);
  const fields = base.fields.filter(
    (f) =>
      f.lifecycle !== 'retired' &&
      f.entity.targetId === line &&
      f.presence === 'required',
  );
  // A published supply plan explicitly names its quantity. An extra
  // decimal such as a rate must neither disqualify that plan nor become
  // the limit on an ordinary line-only receipt.
  const planned = againstSupply
    ? itemFlowsOf(base).filter(
        (flow) =>
          flow.direction === 'supply' &&
          base.queries.some(
            (q) =>
              q.queryId === flow.lineQueryId &&
              q.sourceEntity.targetId === line,
          ),
      )
    : [];
  if (againstSupply && planned.length !== 1) return null;
  const quantities = fields.filter(
    (f) =>
      f.fieldType.kind === 'exactDecimalFieldType' &&
      f.fieldType.precision - f.fieldType.scale <= 20 &&
      (!againstSupply || f.fieldId === planned[0]!.quantityFieldId),
  );
  // The Builder gives only the primary quantity stock precision. A
  // required auxiliary decimal (for example a rate) also fits 20 whole
  // digits but must never stand in for an integer or optional quantity.
  const [primary] = quantities;
  const quantity = primary?.fieldId;
  const unit = fields.find(
    (f) =>
      f.fieldType.kind === 'textFieldType' &&
      f.fieldId === line.replace(':entity.', ':field.') + '_unit',
  )?.fieldId;
  const items = base.relations.filter(
    (r) =>
      r.lifecycle !== 'retired' &&
      r.ownership === 'reference' &&
      r.required &&
      r.sourceEntity.targetId === line &&
      r.targetEntity.targetId === base.package.namespace + ':entity.item',
  );
  if (
    !quantity ||
    !unit ||
    quantities.length !== 1 ||
    primary?.fieldType.kind !== 'exactDecimalFieldType' ||
    primary.fieldType.precision !== stockPrecision.precision ||
    primary.fieldType.scale !== stockPrecision.scale ||
    items.length !== 1 ||
    base.progressLinks?.some(
      (l) =>
        l.referenceMatch &&
        base.progressMeasures?.some(
          (m) => m.id === l.measureId && m.sourceLineType === line,
        ),
    )
  )
    return null;
  const queries: string[] = [];
  for (const kind of ['get', 'list'] as const) {
    const id = line.replace(':entity.', ':query.') + '_' + kind;
    if (
      !base.queries.some(
        (q) =>
          q.queryId === id &&
          q.lifecycle !== 'retired' &&
          q.sourceEntity.targetId === line &&
          q.queryType === kind &&
          !('readModel' in q),
      )
    )
      return null;
    queries.push(id);
  }
  if (
    itemFlowsOf(base).some(
      (flow) =>
        flow.quantityFieldId !== quantity &&
        base.queries.some(
          (query) =>
            query.queryId === flow.lineQueryId &&
            query.sourceEntity.targetId === line,
        ),
    )
  )
    return null;
  return { line, quantity, unit, item: items[0]!.relationId, queries };
}

// Reuse one published supply plan. Its original figure IDs and counted
// states survive the change. Plain matched receipts leave that plan alone.
function supplyReceiptFlow(
  base: V6AuthoredApplicationPackage,
  header: string,
  origin: NonNullable<ReturnType<typeof receiptLineSource>>,
) {
  const supplies = itemFlowsOf(base).filter(
    (flow) =>
      flow.direction === 'supply' && origin.queries.includes(flow.lineQueryId),
  );
  const [supply] = supplies;
  const label = base.entities.find((e) => e.entityId === header)?.label;
  if (
    !label ||
    supplies.length !== 1 ||
    !supply ||
    supply.itemRelationId !== origin.item ||
    supply.quantityFieldId !== origin.quantity ||
    supply.settledFieldId !== undefined ||
    supply.settledStockOperationId !== undefined ||
    !base.relations.some(
      (relation) =>
        relation.relationId === supply.parentRelationId &&
        relation.sourceEntity.targetId === origin.line &&
        relation.targetEntity.targetId === header &&
        relation.ownership === 'parentScopedChild' &&
        relation.lifecycle !== 'retired',
    )
  )
    return null;
  return {
    kind: 'declareItemFlow',
    schemaVersion: 'v6',
    label,
    direction: 'supply',
    recordType: header,
    lines: supply.parentRelationId,
    item: supply.itemRelationId,
    quantity: supply.quantityFieldId,
    settled: { kind: 'lineStock' },
    states: [...supply.states],
  };
}

/** Build the entire change from owner-facing choices. Derive new IDs here. */
export function draftLinkedDocument(
  authored: unknown,
  target: string,
  label: string,
  fieldType: StaffLineValueType,
  document: LinkedDocumentChoice,
  // Existing proposals predate the return panel. Replaying them must not
  // add a surface the original approval never showed.
  showReturns = true,
): unknown {
  const { receipt, ...invoice } = document.invoice ?? {};
  let change = linkedDocumentChange(
    authored,
    target,
    label,
    fieldType,
    document.invoice
      ? {
          ...document,
          invoice: invoice as NonNullable<LinkedDocumentChoice['invoice']>,
        }
      : document,
    showReturns,
  );
  if (change && receipt !== undefined)
    change = withInvoiceReceipt(authored, change, document.invoice!, receipt);
  if (!change || document.timeEntries === undefined) return change;
  if (document.timeEntries !== true) return null;
  // OWNER-REPAIR-1: the time block goes on the new record type, after every
  // other member. It needs only the type itself to derive its own IDs.
  const [header] = change.patches;
  const typed = parseCustomizationPatch(header);
  if (typed.status !== 'parsed' || typed.patch.kind !== 'addRecordType')
    return null;
  const applied = applyCustomizationPatches(
    authored as Record<string, unknown>,
    [typed.patch],
    undefined,
    true,
  );
  if (applied.status !== 'applied') return null;
  const entityId = recordTypeEntityId(
    (authored as V6AuthoredApplicationPackage).package.namespace,
    label.trim(),
  );
  return {
    ...change,
    patches: [...change.patches, ...timeMembers(applied.authored, entityId)],
  };
}

type DraftedChange = { kind: string; patches: unknown[] };

/** The time block on one record type, with the company's rules when it has none. */
export function timeMembers(authored: unknown, entityId: string): unknown[] {
  const time = timeEntriesChange(
    authored as Parameters<typeof timeEntriesChange>[0],
    { entityId },
  );
  return time.kind === 'changeSet' ? [...time.patches] : [time];
}

/**
 * OWNER-REPAIR-1: the payment applied to an invoice the same change makes, in
 * the same review: the members "New customer receipt" drafts once the invoice
 * exists.
 */
export function withInvoiceReceipt(
  authored: unknown,
  change: DraftedChange,
  invoice: { readonly label: string; readonly prefix: string },
  receipt: StaffInvoiceReceipt,
): DraftedChange | null {
  const parsed = parseCustomizationPatch(change);
  const model =
    parsed.status === 'parsed'
      ? applyCustomizationPatches(
          authored as Record<string, unknown>,
          [preparePatchForRecording(parsed.patch)],
          undefined,
          true,
        )
      : undefined;
  if (model?.status !== 'applied' || !receipt) return null;
  const settlement = draftSettlement(
    model.authored,
    receipt.label,
    {
      target: recordTypeEntityId(
        (authored as V6AuthoredApplicationPackage).package.namespace,
        invoice.label.trim(),
      ),
      applicationLabel: receipt.applicationLabel,
      prefix: receipt.prefix,
    },
    'receivable',
  );
  if (
    !settlement ||
    Object.keys(receipt).length !== 3 ||
    receipt.prefix === invoice.prefix
  )
    return null;
  return { ...change, patches: [...change.patches, ...settlement.patches] };
}

/**
 * The customer invoice of a record type with lines: a new invoice type, then
 * the button that bills each unbilled line at one money field to one customer
 * link. `prior` holds the members drafted before it.
 */
export function withLineInvoice(
  authored: unknown,
  prior: DraftedChange,
  source: {
    readonly entity: string;
    readonly party: string;
    readonly customer: string;
    readonly amount: string;
    /** BILL-TAKEN-1: the price of one unit; bills what was taken instead. */
    readonly price?: string;
  },
  invoice: {
    readonly label: string;
    readonly prefix: string;
    /** BILL-LINES-STAGE-1: the labels of the stages it is billed in. */
    readonly stages?: readonly string[];
  },
): DraftedChange | null {
  const { amount: total, price } = source;
  const amount = price ?? total;
  const label = invoice.label.trim();
  const bill = recordTypeEntityId(
    (authored as V6AuthoredApplicationPackage).package.namespace,
    label,
  );
  const enlarged = {
    ...prior,
    patches: [
      ...prior.patches,
      ...openDocument(bill, label, source.party, invoice.prefix),
    ],
  };
  const parsed = parseCustomizationPatch(enlarged);
  if (parsed.status !== 'parsed') return null;
  const model = documentModel(authored, preparePatchForRecording(parsed.patch));
  if (!model) return null;
  // Use the same eligible mappings as standalone line billing. Never
  // fall back to a different amount, customer, or an existing invoice.
  const choices = (
    price === undefined ? lineBillingTargets(model) : takenBillingTargets(model)
  ).filter(
    (t) =>
      t.source === source.entity &&
      t.document === bill &&
      t.customer === source.customer &&
      t.amount === amount,
  );
  if (choices.length !== 1) return null;
  const [choice] = choices;
  const { stages } = invoice;
  if (
    stages !== undefined &&
    (!stages.length ||
      new Set(stages).size !== stages.length ||
      stages.some((label) => !choice!.stages?.some((s) => s.label === label)))
  )
    return null;
  const states = stageIdsOf(choice!.stages, stages);
  const member =
    price === undefined
      ? draftLineBilling(
          choices,
          lineBillingKey(choice!),
          'Bill lines',
          {},
          undefined,
          states,
        ).member
      : lineBillingMember(choice!, 'Bill what was taken', { total, states });
  return { ...prior, patches: [...enlarged.patches, member] };
}

/** The few choices the signed-in Builder's "New record with lines" sends. */
export interface LinkedDocumentChoice {
  readonly linesLabel: string;
  readonly valueLabel: string;
  readonly columns?: readonly StaffLineColumn[];
  readonly headerReference?: StaffLineReference;
  readonly reference?: StaffLineReference;
  readonly stock?: true | 'withCost' | StaffStockPlan;
  readonly progressLabel?: string;
  readonly progressRateLabel?: string;
  readonly progressBaseUnit?: true;
  readonly stockLimitLabel?: string;
  /** INVENTORY-FOR-CUSTOM-APPS-1: each line may be entered in any unit;
   * the conversion writes the stock quantity in the item's own unit. */
  readonly enteredUnits?: true;
  readonly invoice?: {
    readonly label: string;
    readonly amountLabel: string;
    /** BILL-TAKEN-1: the price of one unit. Named, the order bills what
     * it took at this price and compares it with `amountLabel`; absent, it
     * bills each line's whole amount once (earlier proposals). */
    readonly priceLabel?: string;
    readonly prefix: string;
    /** BILL-LINES-STAGE-1: only while the record is in one of these. */
    readonly stages?: readonly string[];
    /** OWNER-REPAIR-1: the customer payment applied to this invoice. */
    readonly receipt?: StaffInvoiceReceipt;
  };
  /**
   * OWNER-REPAIR-1: opening the record needs an approval; stock can then
   * be taken only while it is Open, so nothing leaves before the approval.
   */
  readonly openApproval?: true;
  /** RETURN-PART-2: part of a slip can come back. */
  readonly partReturns?: true;
  /** OWNER-REPAIR-1: a take's cost is recorded on the record itself. */
  readonly recordCost?: true;
  /** OWNER-REPAIR-1: people clock in and out on the record. */
  readonly timeEntries?: true;
}

function linkedDocumentChange(
  authored: unknown,
  target: string,
  label: string,
  fieldType: StaffLineValueType,
  document: LinkedDocumentChoice,
  showReturns: boolean,
): { kind: string; patches: unknown[] } | null {
  const base = authored as V6AuthoredApplicationPackage | null;
  if (
    !base?.package?.namespace ||
    !Array.isArray(base.entities) ||
    !isStaffLineValueType(fieldType) ||
    !hasBuilder(base, target)
  )
    return null;
  const columns = document.columns === undefined ? [] : document.columns;
  if (!Array.isArray(columns) || columns.length > 3) return null;
  for (const column of columns) {
    if (
      !column ||
      typeof column.label !== 'string' ||
      !isStaffLineFormat(column.format) ||
      Object.keys(column).some((key) => key !== 'label' && key !== 'format')
    )
      return null;
  }
  const parent = base.entities.find((entity) => entity?.entityId === target);
  if (!parent?.label || (parent.lifecycle ?? 'active') !== 'active')
    return null;
  const { headerReference, progressLabel, stockLimitLabel, invoice } = document;
  // Only a record that is opened can wait for an approval to open.
  if (
    document.openApproval !== undefined &&
    (document.openApproval !== true ||
      !['supply', 'demand', 'demandAndTake', 'demandAndTakeWithCost'].includes(
        String(document.stock),
      ))
  )
    return null;
  // Only a record whose lines take stock has slips that come back.
  if (
    document.partReturns !== undefined &&
    (document.partReturns !== true ||
      !showReturns ||
      !takesStaffStock(document.stock))
  )
    return null;
  if (
    document.recordCost !== undefined &&
    (document.recordCost !== true || document.stock !== 'demandAndTakeWithCost')
  )
    return null;
  const rate = document.progressRateLabel;
  if (
    document.progressBaseUnit !== undefined &&
    (document.progressBaseUnit !== true || !progressLabel)
  )
    return null;
  if (
    rate !== undefined &&
    (!progressLabel ||
      typeof rate !== 'string' ||
      !rate.trim() ||
      rate.length > 80 ||
      ['unit', 'quantity', 'line_number', 'parent', 'origin'].includes(
        slug(rate.trim()),
      ))
  )
    return null;
  if (
    invoice !== undefined &&
    (!invoice ||
      !headerReference ||
      (document.stock !== 'demandAndTake' &&
        document.stock !== 'demandAndTakeWithCost') ||
      Object.keys(invoice).some(
        (key) =>
          !['label', 'amountLabel', 'priceLabel', 'prefix', 'stages'].includes(
            key,
          ),
      ) ||
      (invoice.stages !== undefined && !Array.isArray(invoice.stages)) ||
      typeof invoice.label !== 'string' ||
      !invoice.label.trim() ||
      invoice.label.length > 80 ||
      typeof invoice.prefix !== 'string' ||
      !/^[A-Z][A-Z0-9]{0,7}$/u.test(invoice.prefix) ||
      typeof invoice.amountLabel !== 'string' ||
      columns.filter(
        (c) =>
          c.format === 'money' && c.label.trim() === invoice.amountLabel.trim(),
      ).length !== 1 ||
      (invoice.priceLabel !== undefined &&
        (typeof invoice.priceLabel !== 'string' ||
          invoice.priceLabel.trim() === invoice.amountLabel.trim() ||
          columns.filter(
            (c) =>
              c.format === 'money' &&
              c.label.trim() === invoice.priceLabel!.trim(),
          ).length !== 1)))
  )
    return null;
  if (
    stockLimitLabel !== undefined &&
    (typeof stockLimitLabel !== 'string' ||
      !stockLimitLabel.trim() ||
      stockLimitLabel.length > 80 ||
      fieldType !== 'exactDecimal' ||
      (document.stock !== 'demandAndTake' &&
        document.stock !== 'demandAndTakeWithCost'))
  )
    return null;
  if (
    progressLabel !== undefined &&
    (typeof progressLabel !== 'string' ||
      !progressLabel.trim() ||
      fieldType !== 'exactDecimal' ||
      (document.stock !== 'supply' && document.stock !== 'demand'))
  )
    return null;
  for (const reference of [document.reference, headerReference]) {
    if (
      reference !== undefined &&
      (!reference ||
        typeof reference.label !== 'string' ||
        !reference.label.trim() ||
        Object.keys(reference).some(
          (key) => key !== 'target' && key !== 'label',
        ) ||
        !staffLineReferenceTargets(base).some(
          (choice) => choice.target === reference.target,
        ))
    )
      return null;
  }
  const reference = document.reference;
  const entity = recordTypeEntityId(base.package.namespace, label.trim());
  const alone = document.stock === 'receiveWithCost';
  const priced = alone || document.stock === 'receiveAgainstSupplyWithCost';
  if (
    priced &&
    (!hasStockCostInputs(base) ||
      slug(document.valueLabel.trim()) === 'unit_cost' ||
      columns.some((column) => slug(column.label.trim()) === 'unit_cost'))
  )
    return null;
  const againstSupply =
    (priced && !alone) || document.stock === 'receiveAgainstSupply';
  const matched = againstSupply || document.stock === 'receiveAgainstLines';
  const receiving = matched || alone || document.stock === 'receive';
  const entered = document.enteredUnits === true;
  if (
    document.enteredUnits !== undefined &&
    (!entered ||
      fieldType !== 'exactDecimal' ||
      !(receiving || document.stock === true || document.stock === 'withCost'))
  )
    return null;
  const lineField = (local: string) =>
    lineTableEntityId(entity).replace(':entity.', ':field.') + '_' + local;
  // Filled by the clerk; the stock figures beside them are the conversion's.
  const enteredFields = !entered
    ? []
    : [
        ...(receiving
          ? []
          : [{ label: 'Unit', type: 'text', required: false }]),
        {
          label: 'Entered quantity',
          type: 'exactDecimal',
          ...stockPrecision,
          required: false,
        },
        { label: 'Entered unit', type: 'text', required: false },
        // A price as a clerk types it, at a currency's places (four at most,
        // ISO 4217). At 18 places the line value would be compared at 18
        // and a price per case that does not divide evenly would refuse.
        ...(priced
          ? [
              {
                label: 'Entered unit cost',
                type: 'exactDecimal',
                precision: 24,
                scale: 4,
                required: false,
              },
            ]
          : []),
      ];
  const enteredUnits = entered
    ? {
        quantity: lineField('entered_quantity'),
        unit: lineField('entered_unit'),
        ...(priced && { unitCost: lineField('entered_unit_cost') }),
      }
    : undefined;
  const change = {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: label.trim(),
        companyOwnership: 'entityOwned',
        companyAccessIndex: COMPANY_ACCESS_INDEX,
        fields: [
          { label: 'Name', type: 'text', required: true },
          ...(priced || columns.some((column) => column.format === 'money')
            ? [{ label: 'Currency', type: 'currency', required: true }]
            : []),
        ],
      },
      {
        kind: 'addLink',
        entity,
        target,
        label: parent.label,
        required: true,
      },
      {
        kind: 'addLineTable',
        entity,
        label: document.linesLabel.trim(),
        fields: [
          { label: 'Description', type: 'text', required: true },
          fieldType === 'exactDecimal'
            ? requiredQuantity(document.valueLabel.trim())
            : { label: document.valueLabel.trim(), type: fieldType },
          ...columns.map(requiredColumn),
          ...(stockLimitLabel
            ? [requiredQuantity(stockLimitLabel.trim())]
            : []),
          ...(priced
            ? [
                {
                  ...requiredColumn({
                    label: 'Unit cost',
                    format: 'exactDecimal',
                  }),
                  required: !entered,
                },
              ]
            : []),
          ...(receiving
            ? [{ label: 'Unit', type: 'text', required: !entered }]
            : []),
          ...(progressLabel
            ? [requiredColumn({ label: 'Unit', format: 'shortCode' })]
            : []),
          ...enteredFields,
          // LOT-SERIAL-2: a line that receives stock names one lot or serial.
          ...(receiving ? [{ label: 'Lot or serial', type: 'text' }] : []),
        ],
      },
      ...(headerReference
        ? [
            {
              kind: 'addLink',
              entity,
              label: headerReference.label.trim(),
              target: headerReference.target,
              required: true,
            },
          ]
        : []),
      ...(reference
        ? [
            {
              kind: 'addLink',
              entity: lineTableEntityId(entity),
              label: reference.label.trim(),
              target: reference.target,
              required: true,
            },
          ]
        : []),
    ],
  };
  if (document.stock === undefined) return change;
  if (receiving) {
    // Receiving is its own confirmed document. The contextual parent is
    // navigation only. Every movement names its actual line location.
    if (
      fieldType !== 'exactDecimal' ||
      !reference ||
      !headerReference ||
      reference.target !== base.package.namespace + ':entity.item' ||
      target !== base.package.namespace + ':entity.location' ||
      !linkTarget(
        base as unknown as Parameters<typeof linkTarget>[0],
        headerReference.target,
      )?.companyOwned
    )
      return null;
    const line = lineTableEntityId(entity);
    const origin = matched
      ? receiptLineSource(base, headerReference.target, againstSupply)
      : null;
    if (matched && !origin) return null;
    const supply =
      againstSupply && origin
        ? supplyReceiptFlow(base, headerReference.target, origin)
        : null;
    if (againstSupply && !supply) return null;
    const effectiveAt = entity.replace(':entity.', ':field.') + '_received_at';
    const relation = (owner: string, label: string) =>
      owner.replace(':entity.', ':relation.') + '_' + slug(label);
    return {
      ...change,
      patches: [
        ...change.patches,
        {
          kind: 'addLink',
          entity: line,
          label: 'Stock location',
          target,
          required: true,
        },
        ...(origin
          ? [
              {
                kind: 'addLink',
                entity: line,
                label: 'Origin',
                target: origin.line,
                required: true,
              },
            ]
          : []),
        {
          kind: 'addDateTimeField',
          schemaVersion: 'northstar.date-time-field/v1',
          target: { kind: 'tenantRecordType', recordTypeId: entity },
          fieldId: effectiveAt,
          label: 'Received at',
          required: true,
          zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
        },
        {
          kind: 'declareLifecycle',
          entity,
          initial: 'Draft',
          states: [
            { label: 'Draft' },
            { label: 'Ready', role: 'attention' },
            { label: 'Received', role: 'success' },
          ],
          transitions: [
            { label: 'Mark ready', from: 'Draft', to: 'Ready' },
            ...(origin
              ? [{ label: 'Reopen', from: 'Ready', to: 'Draft' }]
              : []),
          ],
          ...(origin && {
            progress: {
              sourceLink: relation(line, 'Origin'),
              quantity:
                line.replace(':entity.', ':field.') +
                '_' +
                slug(document.valueLabel.trim()),
              unit: line.replace(':entity.', ':field.') + '_unit',
              cap: {
                kind: 'stored',
                quantity: origin.quantity,
                unit: origin.unit,
              },
              apply: 'Mark ready',
              undo: 'Reopen',
              referenceMatch: {
                headerRelation: relation(entity, headerReference.label.trim()),
                sourceReference: origin.item,
                targetReference: relation(line, reference.label.trim()),
              },
            },
          }),
          receiveStock: {
            lines: relation(line, 'Parent'),
            effectiveAt,
            quantity:
              line.replace(':entity.', ':field.') +
              '_' +
              slug(document.valueLabel.trim()),
            unit: line.replace(':entity.', ':field.') + '_unit',
            item: relation(line, reference.label.trim()),
            location: relation(line, 'Stock location'),
            costObject: relation(entity, headerReference.label.trim()),
            trackingNumber: lineField('lot_or_serial'),
            ...(priced && {
              unitCost: line.replace(':entity.', ':field.') + '_unit_cost',
              currency: entity.replace(':entity.', ':field.') + '_currency',
            }),
            ...(enteredUnits && { enteredUnits }),
          },
        },
        ...(supply ? [supply] : []),
      ],
    };
  }
  const planning = isStaffStockPlan(document.stock);
  const combined =
    document.stock === 'demandAndTake' ||
    document.stock === 'demandAndTakeWithCost';
  if (
    (!planning && document.stock !== true && document.stock !== 'withCost') ||
    !reference ||
    (fieldType !== 'number' && fieldType !== 'exactDecimal')
  )
    return null;
  const parsed = parseCustomizationPatch(change);
  if (parsed.status !== 'parsed') return null;
  const applied = applyCustomizationPatches(
    base as unknown as Record<string, unknown>,
    [parsed.patch],
    undefined,
    true,
  );
  if (applied.status !== 'applied') return null;
  const found = linkedDocumentStock(
    applied.authored,
    parsed.patch,
    document.stock === 'withCost' || document.stock === 'demandAndTakeWithCost'
      ? 'withCost'
      : true,
  );
  if (!found) return null;
  const action = enteredUnits
    ? { ...found, unit: lineField('unit'), enteredUnits }
    : found;
  const limitPerSlip = stockLimitLabel
    ? lineTableEntityId(entity).replace(':entity.', ':field.') +
      '_' +
      slug(stockLimitLabel.trim())
    : undefined;
  const stock =
    combined || showReturns
      ? {
          ...action,
          returnPanel: true as const,
          ...(document.partReturns && { partReturns: true as const }),
          ...(limitPerSlip && { limitPerSlip }),
          ...(combined &&
            document.openApproval && {
              take: {
                when: 'button' as const,
                inStates: [entity.replace(':entity.', ':state.') + '_open'],
              },
            }),
          ...(document.recordCost && { costObjectLink: 'record' as const }),
        }
      : action;
  if (planning) {
    // Only open commitments count. Issuing stock requires a separate
    // explicit choice and never changes the planning lifecycle.
    const lifecycle = {
      kind: 'declareLifecycle',
      entity,
      initial: 'Draft',
      states: [
        { label: 'Draft' },
        { label: 'Open', role: 'inProgress' },
        { label: 'Closed', role: 'success' },
        { label: 'Cancelled', role: 'blocked' },
      ],
      transitions: [
        { label: 'Open', from: 'Draft', to: 'Open' },
        { label: 'Close', from: 'Open', to: 'Closed' },
        { label: 'Cancel', from: 'Open', to: 'Cancelled' },
      ],
    };
    const flow = {
      kind: 'declareItemFlow',
      schemaVersion: 'v6',
      label: label.trim(),
      direction: combined ? 'demand' : document.stock,
      recordType: entity,
      lines: stock.lines,
      item: stock.item,
      ...(document.progressBaseUnit && {
        baseUnitField:
          lineTableEntityId(entity).replace(':entity.', ':field.') + '_unit',
      }),
      quantity: stock.quantity,
      settled: combined ? { kind: 'lineStock' } : { kind: 'none' },
      states: [entity.replace(':entity.', ':state.') + '_open'],
    };
    const approval = document.openApproval
      ? [{ kind: 'requireApproval', entity, action: 'Open' }]
      : [];
    // The flow must resolve the issue and return actions already on these lines.
    if (combined) {
      const order = {
        ...change,
        patches: [
          ...change.patches,
          lifecycle,
          ...approval,
          ...(document.recordCost ? [costObjectMember(authored, entity)] : []),
          stock,
          flow,
        ],
      };
      if (!invoice || !headerReference) return order;
      const amount = lineAmountId(entity, invoice.amountLabel);
      return withLineInvoice(
        authored,
        order,
        {
          entity,
          party: headerReference.target,
          customer:
            entity.replace(':entity.', ':relation.') +
            '_' +
            slug(headerReference.label.trim()),
          amount,
          // BILL-TAKEN-1: with a price per unit, what was taken is billed.
          ...(invoice.priceLabel !== undefined && {
            price: lineAmountId(entity, invoice.priceLabel),
          }),
        },
        invoice,
      );
    }
    const patches = [...change.patches, lifecycle, ...approval, flow];
    if (!progressLabel) return { ...change, patches };
    // No posted stock or money is inferred from progress. Reuse the same
    // capped lifecycle and scoped relation as a separately authored record.
    const progressName = progressLabel.trim();
    const origin = lineTableEntityId(entity);
    return {
      ...change,
      patches: [
        ...patches,
        ...progressRecord(
          base.package.namespace,
          progressName,
          origin,
          {
            kind: 'stored',
            quantity: flow.quantity,
            unit: origin.replace(':entity.', ':field.') + '_unit',
          },
          rate,
        ),
      ],
    };
  }
  return { ...change, patches: [...change.patches, stock] };
}

/**
 * OWNER-REPAIR-1: the one manual journal whose lines can still name a record,
 * so a new record type can become a cost object. A journal names one record
 * type: once taken, the next types collect costs without it.
 */
export function recordCostJournal(authored: unknown) {
  const [journal, ...more] = journalCostObjectTargets(
    authored as Parameters<typeof journalCostObjectTargets>[0],
  );
  if (!journal || more.length) return undefined;
  const [namespace, local] = journal.operationId.split(':operation.');
  return {
    operationId: journal.operationId,
    relationId: `${namespace}:relation.custom_${String(local)}_cost_object`,
  };
}

/**
 * COST-MANY-1: the member that makes a record type collect costs. The first
 * one takes the free manual journal, exactly as before; the next has none.
 */
export function costObjectMember(authored: unknown, entityId: string) {
  const journal = recordCostJournal(authored);
  return {
    kind: 'declareJournalCostObject',
    ...(journal && { operationId: journal.operationId, scope: 'line' }),
    entityId,
    ...(journal && { relationId: journal.relationId }),
  };
}

function progressRecord(
  namespace: string,
  progressName: string,
  origin: string,
  cap:
    | { kind: 'stored'; quantity: string; unit: string }
    | { kind: 'net'; from: string; minus?: string },
  rate?: string,
) {
  const progress = recordTypeEntityId(namespace, progressName);
  const entries = lineTableEntityId(progress);
  const field = (type: string, suffix: string) =>
    type.replace(':entity.', ':field.') + '_' + suffix;
  return [
    {
      kind: 'addRecordType',
      label: progressName,
      companyOwnership: 'entityOwned',
      companyAccessIndex: COMPANY_ACCESS_INDEX,
      fields: [
        { label: 'Name', type: 'text', required: true },
        ...(rate
          ? [{ label: 'Currency', type: 'currency', required: true }]
          : []),
      ],
    },
    {
      kind: 'addLineTable',
      entity: progress,
      label: 'Entries',
      fields: [
        requiredQuantity('Quantity'),
        { label: 'Unit', type: 'text', required: true },
        // Keep unit rates exact. Only a subsequent financial action
        // can determine rounding or create a posting.
        ...(rate
          ? [requiredColumn({ label: rate, format: 'exactDecimal' })]
          : []),
      ],
    },
    {
      kind: 'addLink',
      entity: entries,
      target: origin,
      label: 'Origin',
      required: true,
    },
    {
      kind: 'declareLifecycle',
      entity: progress,
      initial: 'Draft',
      states: [{ label: 'Draft' }, { label: 'Confirmed' }],
      transitions: [
        { label: 'Confirm', from: 'Draft', to: 'Confirmed' },
        { label: 'Reopen', from: 'Confirmed', to: 'Draft' },
      ],
      progress: {
        sourceLink: entries.replace(':entity.', ':relation.') + '_origin',
        quantity: field(entries, 'quantity'),
        unit: field(entries, 'unit'),
        apply: 'Confirm',
        undo: 'Reopen',
        cap,
      },
    },
  ];
}

// A second, independent chain could spend the same progress twice. Offer
// only an unused, stored cap. Keep the two new counts on its original line.
export function staffProgressTargets(
  authored: unknown,
  readable: readonly StaffLineReference[],
) {
  const base = authored as V6AuthoredApplicationPackage | null;
  if (!base?.progressMeasures?.length || !base.progressLinks?.length) return [];
  const links = base.progressLinks;
  const measures = base.progressMeasures;
  const choices = links.flatMap((link) => {
    const measure = measures.find((m) => m.id === link.measureId);
    const target = link.targetHeaderType;
    if (
      !measure ||
      measure.cap.kind !== 'storedField' ||
      link.referenceMatch ||
      link.kind ||
      !isTenantId(target) ||
      links.some(
        (other) =>
          other !== link &&
          (other.measureId === measure.id || other.targetHeaderType === target),
      ) ||
      measures.some(
        (m) =>
          m.cap.kind === 'link' &&
          (m.cap.linkIds.includes(link.id) ||
            m.cap.reduceLinkIds?.includes(link.id)),
      )
    )
      return [];
    const parent = base.relations.find(
      (r) =>
        r.relationId === measure.sourceParentRelation &&
        r.ownership === 'parentScopedChild' &&
        r.lifecycle !== 'retired' &&
        r.sourceEntity.targetId === measure.sourceLineType,
    );
    const source = parent?.targetEntity.targetId;
    const plan = readable.find((r) => r.target === source);
    const progress = readable.find((r) => r.target === target);
    if (
      !plan ||
      !progress ||
      !source ||
      !isTenantId(source) ||
      measure.sourceLineType !== mainLinesOf(base, source) ||
      link.targetLineType !== mainLinesOf(base, target)
    )
      return [];
    const queries: string[] = [];
    for (const type of [measure.sourceLineType, link.targetLineType]) {
      for (const kind of ['get', 'list'] as const) {
        const id = type.replace(':entity.', ':query.') + '_' + kind;
        if (
          !base.queries.some(
            (q) =>
              q.queryId === id &&
              q.queryType === kind &&
              q.lifecycle !== 'retired' &&
              q.sourceEntity.targetId === type,
          )
        )
          return [];
        queries.push(id);
      }
    }
    return [
      {
        target,
        label: progress.label,
        sourceLabel: plan.label,
        origin: measure.sourceLineType,
        queries,
      },
    ];
  });
  const key = (label: string) =>
    label.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
  return choices.filter(
    (c) =>
      choices.filter(
        (other) =>
          key(other.label) === key(c.label) &&
          key(other.sourceLabel) === key(c.sourceLabel),
      ).length === 1,
  );
}

export function draftProgressChain(
  authored: unknown,
  label: string,
  choice: { readonly target: string; readonly nextLabel: string },
) {
  if (
    !choice ||
    ![label, choice.nextLabel].every(
      (name) => typeof name === 'string' && name.trim() && name.length <= 80,
    )
  )
    return null;
  const pick = staffProgressTargets(
    authored,
    staffLineReferenceTargets(authored),
  ).find((c) => c.target === choice.target);
  if (!pick) return null;
  const base = authored as V6AuthoredApplicationPackage;
  const ns = base.package.namespace;
  const back = recordTypeEntityId(ns, label.trim());
  const next = recordTypeEntityId(ns, choice.nextLabel.trim());
  if (
    back === next ||
    base.entities.some((e) => e.entityId === back || e.entityId === next)
  )
    return null;
  return {
    kind: 'changeSet',
    patches: [
      ...progressRecord(ns, label.trim(), pick.origin, {
        kind: 'net',
        from: pick.target,
      }),
      ...progressRecord(ns, choice.nextLabel.trim(), pick.origin, {
        kind: 'net',
        from: pick.target,
        minus: back,
      }),
    ],
  };
}

// Derive all roles from the newly applied document, using the existing
// catalog. The only quantity allowed here is the author's named number
// field. A generated line number is also an integer but never a quantity.
export function linkedDocumentStock(
  applied: unknown,
  change: CustomizationPatch,
  costing: true | 'withCost' = true,
) {
  if (change.kind !== 'changeSet') return null;
  // A ticked box (clocked time) says nothing about the lines' stock.
  const [header, link, lines, ...links] = change.patches.filter(
    (member) => !LINKED_DOCUMENT_OPTIONS.has(member.kind),
  );
  const reference = links.at(-1);
  const extra = links[0];
  if (
    header?.kind !== 'addRecordType' ||
    link?.kind !== 'addLink' ||
    lines?.kind !== 'addLineTable' ||
    (lines.fields[1]?.type !== 'number' &&
      lines.fields[1]?.type !== 'exactDecimal') ||
    (links.length !== 1 &&
      !(
        links.length === 2 &&
        extra?.kind === 'addLink' &&
        extra.entity === link.entity &&
        extra.required
      )) ||
    reference?.kind !== 'addLink' ||
    link.entity !== lines.entity ||
    reference.entity !== lineTableEntityId(link.entity)
  )
    return null;
  const candidates = lineStockTargets(applied, link.entity);
  const selected = candidates[0];
  const location = selected?.locations.filter((l) => l.on === 'header');
  // Both signed forms name the contextual parent as the stock location.
  // A second header reference must never silently supply that role.
  const parentLink =
    link.entity.replace(':entity.', ':relation.') + '_' + slug(link.label);
  const fieldId =
    reference.entity.replace(':entity.', ':field.') +
    '_' +
    slug(lines.fields[1].label);
  if (
    !selected ||
    candidates.length !== 1 ||
    selected.items.length !== 1 ||
    location?.length !== 1 ||
    location[0]?.id !== parentLink ||
    !selected.quantities.some((q) => q.id === fieldId)
  )
    return null;
  const draft = draftLineStock(candidates, {
    kind: 'declareLineStock',
    lineTable: selected.lines,
    item: selected.items[0]!.id,
    quantity: fieldId,
    location: { on: 'header', link: location[0]!.id },
  });
  return costing === 'withCost'
    ? { ...draft, costing: 'withCost' as const }
    : draft;
}

function lineAmountId(entity: string, label: string) {
  return (
    lineTableEntityId(entity).replace(':entity.', ':field.') +
    '_' +
    slug(label.trim())
  );
}

function documentModel(authored: unknown, change: CustomizationPatch) {
  const applied = applyCustomizationPatches(
    authored as Record<string, unknown>,
    [change],
    undefined,
    true,
  );
  if (applied.status !== 'applied') return null;
  return normalizeApplicationPackage(applied.authored);
}

// Both sides share a lifecycle and ledger-controlled figures. A debit
// derives its amount from its lines. A credit has one entered amount.
export function openDocument(
  entity: string,
  label: string,
  target: string,
  prefix: string,
  side: 'debit' | 'credit' = 'debit',
  direction: 'receivable' | 'payable' = 'receivable',
  /** A credit note: lined, against this account instead of cash. */
  creditRole?: string,
  /** MONEY-TO-BANK-1: received money posts to the bank account itself. */
  straightToBank = false,
  /** CREDIT-PART-1: the invoice and its lines the credit takes back. */
  credited?: {
    readonly invoice: string;
    readonly lines: string;
    /** The credit's own line type. */
    readonly from: string;
    /** BILL-TAKEN-1: its lines also say how much of the line comes back. */
    readonly quantity: boolean;
    /** CREDIT-LINE-ACCOUNT-1: a supplier's, or one whose lines choose. */
    readonly eachAccount: boolean;
  },
  /** SUPPLIER-CREDIT-1: the return and its lines a supplier credit is for. */
  goods?: { readonly entity: string; readonly lines: string },
) {
  const lined = side === 'debit' || creditRole !== undefined;
  const id = (kind: string, local: string) =>
    entity.replace(':entity.', ':' + kind + '.') + '_' + local;
  const field = (local: string) => id('field', local);
  const currency = { kind: 'stored', fieldLabel: 'Currency' };
  const supplier = direction === 'payable';
  const party = supplier ? 'Supplier' : 'Customer';
  const settled = supplier
    ? side === 'debit'
      ? 'northstar.ledger:role.expense'
      : 'northstar.ledger:role.cash'
    : side === 'debit'
      ? 'northstar.ledger:role.revenue'
      : straightToBank
        ? 'northstar.ledger:role.cash'
        : 'northstar.ledger:role.undeposited_funds';
  // MADE-COST-1: each such credit says which of the company's cost accounts.
  const anyCost = creditRole === CREDIT_WRITTEN_OFF_ANY_COST;
  const role = creditRole ?? settled;
  return [
    {
      kind: 'addRecordType',
      label,
      companyOwnership: 'entityOwned',
      companyAccessIndex: COMPANY_ACCESS_INDEX,
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency', required: true },
        { label: 'Number', type: 'text' },
        { label: 'Document date', type: 'date' },
        ...(lined ? [] : [{ label: 'Amount', type: 'money', currency }]),
        ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({
          label,
          type: 'money',
          currency,
        })),
      ],
    },
    {
      kind: 'declareLifecycle',
      entity,
      initial: 'Draft',
      states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'].map(
        (label) => ({ label }),
      ),
      transitions: [
        { label: 'Issue', from: 'Draft', to: 'Open' },
        { label: 'Void', from: 'Open', to: 'Void' },
      ],
    },
    ...(lined
      ? [
          {
            kind: 'addLineTable',
            entity,
            label: 'Lines',
            fields: [
              { label: 'Item', type: 'text' },
              ...(goods ? [requiredQuantity('Quantity')] : []),
              { label: 'Amount', type: 'money', currency },
              ...(credited?.quantity
                ? [{ label: 'Quantity', type: 'decimal', scale: 9 }]
                : []),
            ],
          },
        ]
      : []),
    { kind: 'addLink', entity, label: party, target, required: true },
    ...(credited
      ? [
          {
            kind: 'addLink',
            entity,
            label: supplier ? 'Bill' : 'Invoice',
            target: credited.invoice,
            required: true,
          },
          {
            kind: 'addLink',
            entity: credited.from,
            label: supplier ? 'Bill line' : 'Invoice line',
            target: credited.lines,
            required: true,
          },
        ]
      : []),
    ...(goods
      ? [
          {
            kind: 'addLink',
            entity,
            label: 'Goods sent back',
            target: goods.entity,
            required: true,
          },
          {
            kind: 'addLink',
            entity: lineTableEntityId(entity),
            label: 'Line sent back',
            target: goods.lines,
            required: true,
          },
        ]
      : []),
    {
      kind: 'declareOpenItem',
      entity,
      direction,
      side,
      counterparty: id('relation', slug(party)),
      currencyField: field('currency'),
      numberField: field('number'),
      documentDateField: field('document_date'),
      subtotalField: field('subtotal'),
      totalField: field('total'),
      appliedField: field('applied'),
      balanceField: field('balance'),
      ...(lined
        ? {
            lines: {
              relation: id('relation', 'lines_parent'),
              amountField: field('lines_amount'),
            },
          }
        : { amountField: field('amount') }),
      ...(credited && {
        creditsLines: {
          invoice: id('relation', supplier ? 'bill' : 'invoice'),
          line: id(
            'relation',
            supplier ? 'lines_bill_line' : 'lines_invoice_line',
          ),
          ...(credited.quantity && { quantity: field('lines_quantity') }),
          ...(credited.eachAccount && { eachAccount: true as const }),
        },
      }),
      ...(goods && {
        returnedGoods: {
          return: id('relation', 'goods_sent_back'),
          line: id('relation', 'lines_line_sent_back'),
          quantity: field('lines_quantity'),
        },
      }),
      states: {
        draft: id('state', 'draft'),
        open: id('state', 'open'),
        partiallySettled: id('state', 'partially_settled'),
        settled: id('state', 'settled'),
        void: id('state', 'void'),
      },
      issue: id('transition', 'issue'),
      void: id('transition', 'void'),
      numbering: { prefix },
    },
    {
      kind: 'declareOpenItemPosting',
      entity,
      defaultRoleId: anyCost ? WRITTEN_OFF_ROLE : role,
      allowedRoleIds: anyCost ? [...WRITTEN_OFF_ROLES] : [role],
      ...(anyCost && { lineChoosesAccount: true as const }),
      // BOOKS-GAPS-1: a company has many cost accounts; a write-off names one.
      ...(lined &&
        side === 'credit' &&
        (anyCost || writesOffRole(direction, creditRole)) && {
          lineAccounts: true as const,
        }),
    },
  ];
}

/** CREDIT-PART-1: the income account an invoice's lines go to, or start from
 * where each line chooses its own (CREDIT-LINE-ACCOUNT-1),
 * their line type, and whether the invoice has sales tax; undefined where a line by line credit is not offered. */
function lineCreditOf(
  op: Extract<
    OpenItemOperationBinding,
    { bindingVersion: 'openItem.issue/v1' | 'openItem.issue/v2' }
  >,
) {
  const { direction, lines, posting } = op.item;
  const role = posting?.counterRole;
  return (direction === 'receivable' || direction === 'payable') &&
    lines &&
    role &&
    !role.stockLineFieldId &&
    !role.stockLines &&
    !role.costObjectLink &&
    !role.recognition
    ? {
        role: role.defaultRoleId,
        lines: lines.entityId,
        ...(op.tax && { taxed: true as const }),
        ...(role.lineRoleFieldId && { chosen: true as const }),
      }
    : undefined;
}

/** PAIRS-FIX-1: why a credit of an invoice's own lines is not offered. */
export const LINE_CREDIT_LEFT_OUT =
  'Line by line, a credit takes back chosen lines of one invoice or bill, never more than was billed, and each lowers the account its own line was billed to. It is not possible where lines name a job, bill goods that arrived or are spread over months. Credit such a document against one account instead, where it is offered.';

/** BOOKS-GAPS-1: what a credit that writes off is. */
export const WRITE_OFF_WORDS =
  'For an invoice to a customer, choose “Written off” for what will never be paid. It is a cost: each such credit says which of your accounts it goes to, and only somebody who may post journals issues it. An invoice with sales tax on it cannot be written off here.';

/** CREDIT-LINE-ACCOUNT-1: said where one account is chosen for many. */
export const ONE_ACCOUNT_LOWERED =
  'Its lines choose their account, and this credit lowers only the one chosen here, whatever its lines were billed to.';
export const ONE_ACCOUNT_FOR_ALL = `${ONE_ACCOUNT_LOWERED} To lower the account of each line, choose “line by line”.`;

/** Both the document and its counterparty must be readable. Direction
 * and counterparty are taken from the bound debit, never from form data. */
export function staffSettlementTargets(
  authored: unknown,
  readable: readonly StaffLineReference[],
) {
  const model = catalogDefinition(authored);
  if (model.languageVersion !== 'v6') return [];
  const result = bindOpenItems(model);
  if (result.status !== 'bound') return [];
  const choices: {
    target: string;
    label: string;
    party: string;
    partyLabel: string;
    direction: 'receivable' | 'payable';
    stock: boolean;
    recognized: boolean;
    /** CREDIT-PART-1: what a credit of its own lines would reverse. */
    lineCredit?: {
      role: string;
      lines: string;
      taxed?: true;
      /** CREDIT-LINE-ACCOUNT-1: each of its lines chooses its account. */
      chosen?: true;
    };
    /** SUPPLIER-CREDIT-1: the return whose goods this bill type billed. */
    goods?: { entity: string; lines: string };
    /** SALES-TAX-T7A: that bill bears tax, so its credit gives it back. */
    taxedGoods?: true;
  }[] = [];
  // Only a bill compared with what arrived clears goods.
  const goodsOf = (item: {
    entityId: string;
    posting?:
      | { counterRole: { stockLines?: { receiptLink: string } | undefined } }
      | undefined;
  }) => {
    const link = item.posting?.counterRole.stockLines?.receiptLink;
    const line = model.relations.find((r) => r.relationId === link)
      ?.targetEntity.targetId;
    return line &&
      model.openItemPostings?.some(
        (rule) =>
          rule.openItemEntityId === item.entityId && rule.receiptComparison,
      )
      ? goodsReturnOf(authored, line)
      : undefined;
  };
  for (const op of result.binding.operations.values()) {
    if (!isOpenItemIssue(op)) continue;
    const item = op.item;
    if (
      (item.direction !== 'receivable' && item.direction !== 'payable') ||
      item.side !== 'debit' ||
      !item.posting ||
      // A receivable debit crediting cash is a refund paid out, not an
      // invoice: no receipt settles it.
      (item.direction === 'receivable' &&
        item.posting.counterRole.allowedRoleIds.includes(
          'northstar.ledger:role.cash',
        )) ||
      !isTenantId(item.entityId) ||
      item.scale !== 2
    )
      continue;
    const invoice = readable.find((r) => r.target === item.entityId);
    const customer = model.relations.find(
      (r) =>
        r.relationId === item.counterpartyRelationId &&
        r.lifecycle === 'active',
    )?.targetEntity.targetId;
    const party = readable.find((r) => r.target === customer);
    if (!invoice || !party) continue;
    choices.push({
      target: invoice.target,
      label: invoice.label,
      party: party.target,
      partyLabel: party.label,
      direction: item.direction,
      stock: !!item.posting.counterRole.stockLines,
      // Its lines' revenue may still be deferred over the coming months.
      recognized: !!item.posting.counterRole.recognition,
      ...(lineCreditOf(op) && { lineCredit: lineCreditOf(op)! }),
      ...(goodsOf(item) && {
        goods: goodsOf(item)!,
        ...(op.tax && { taxedGoods: true as const }),
      }),
    });
  }
  const key = (label: string) =>
    label.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
  return choices.filter(
    (c) =>
      choices.filter((other) => key(other.label) === key(c.label)).length === 1,
  );
}

export function staffReceiptTargets(
  authored: unknown,
  readable: readonly StaffLineReference[],
) {
  return staffSettlementTargets(authored, readable)
    .filter((choice) => choice.direction === 'receivable')
    .map(({ target, label, party, partyLabel }) => ({
      target,
      label,
      customer: party,
      customerLabel: partyLabel,
    }));
}

interface SettlementChoice {
  readonly target: string;
  readonly applicationLabel: string;
  readonly prefix: string;
  /** OWNER-PURCHASE-2: a credit note against this account, not a payment. */
  readonly creditRole?: string;
  /**
   * MONEY-TO-BANK-1: 'bank' for a way of paying that lands in the bank by
   * itself (a transfer, a card settlement). Absent: the money waits in
   * undeposited funds until a deposit takes it, as before.
   */
  readonly goesTo?: 'bank' | undefined;
  /**
   * BILL-TAKEN-1: false rebuilds a credit note proposed before its lines had
   * a quantity. Every new one has it; it may be left blank on each line.
   */
  readonly creditQuantity?: false | undefined;
}

// Keep the customer-only builder restricted to incoming funds.
export function draftCustomerReceipt(
  authored: unknown,
  label: string,
  receipt: SettlementChoice,
) {
  return draftSettlement(authored, label, receipt, 'receivable');
}

export function draftSettlement(
  authored: unknown,
  label: string,
  receipt: SettlementChoice,
  requiredDirection?: 'receivable' | 'payable',
) {
  const base = authored as V6AuthoredApplicationPackage;
  if (
    !base?.package?.namespace ||
    !receipt ||
    typeof receipt.prefix !== 'string' ||
    !/^[A-Z][A-Z0-9]{0,7}$/u.test(receipt.prefix) ||
    ![label, receipt.applicationLabel].every(
      (name) => typeof name === 'string' && name.trim() && name.length <= 80,
    )
  )
    return null;
  const target = staffSettlementTargets(
    authored,
    staffLineReferenceTargets(authored),
  ).find((t) => t.target === receipt.target);
  if (!target || (requiredDirection && target.direction !== requiredDirection))
    return null;
  const { creditRole } = receipt;
  // A credit posts its whole amount now. The remaining months of an invoice
  // recognized over time are reduced only through the link that names it
  // (recognition.creditsRelationId), which this change does not make.
  if (creditRole !== undefined && target.recognized) return null;
  if (
    creditRole !== undefined &&
    staffCreditRoleLabel(target.direction, creditRole) === undefined
  )
    return null;
  // CREDIT-PART-1: the invoice's own account, and never more than it billed.
  const byLine = creditRole === CREDIT_INVOICE_LINES;
  if (byLine && !target.lineCredit) return null;
  const goods = creditRole === PRICE_DIFFERENCE_ROLE ? target.goods : undefined;
  if (creditRole === PRICE_DIFFERENCE_ROLE && !goods) return null;
  const outgoing = target.direction === 'payable';
  if (
    receipt.goesTo !== undefined &&
    // A credit note moves no money, so nothing of it can reach the bank.
    (outgoing ||
      creditRole !== undefined ||
      (receipt.goesTo as string) !== 'bank')
  )
    return null;
  const entity = recordTypeEntityId(base.package.namespace, label.trim());
  const application = recordTypeEntityId(
    base.package.namespace,
    receipt.applicationLabel.trim(),
  );
  if (entity === application) return null;
  return {
    kind: 'changeSet',
    patches: [
      ...openDocument(
        entity,
        label.trim(),
        target.party,
        receipt.prefix,
        'credit',
        target.direction,
        byLine
          ? target.lineCredit!.role
          : creditRole === CREDIT_WRITTEN_OFF
            ? WRITTEN_OFF_ROLE
            : creditRole,
        receipt.goesTo === 'bank',
        byLine
          ? {
              invoice: target.target,
              lines: target.lineCredit!.lines,
              from: lineTableEntityId(entity),
              // What a supplier billed is not claimed by quantity.
              quantity: receipt.creditQuantity !== false && !outgoing,
              eachAccount: outgoing || target.lineCredit!.chosen === true,
            }
          : undefined,
        goods,
      ),
      // SALES-TAX-T3A: a credit of a taxed invoice's lines gives its tax back.
      ...((byLine && target.lineCredit!.taxed) || (goods && target.taxedGoods)
        ? [{ kind: 'declareDocumentTax', schemaVersion: 'v6', entity }]
        : []),
      ...applicationDocument(
        application,
        receipt.applicationLabel.trim(),
        entity,
        target.target,
        creditRole !== undefined ? 'Credit' : outgoing ? 'Payment' : 'Receipt',
        outgoing ? 'Bill' : 'Invoice',
      ),
    ],
  };
}

export function applicationDocument(
  application: string,
  label: string,
  credit: string,
  debit: string,
  sourceLink: string,
  targetLink: string,
) {
  const link = application.replace(':entity.', ':relation.');
  return [
    {
      kind: 'addRecordType',
      label: label,
      companyOwnership: 'entityOwned',
      companyAccessIndex: COMPANY_ACCESS_INDEX,
      fields: [
        { label: 'Name', type: 'text' },
        { label: 'Amount', type: 'decimal', scale: 2 },
      ],
    },
    {
      kind: 'addLink',
      entity: application,
      label: sourceLink,
      target: credit,
      required: true,
    },
    {
      kind: 'addLink',
      entity: application,
      label: targetLink,
      target: debit,
      required: true,
    },
    {
      kind: 'declareOpenItemApplication',
      entity: application,
      source: link + '_' + slug(sourceLink),
      target: link + '_' + slug(targetLink),
      amountField: application.replace(':entity.', ':field.') + '_amount',
    },
  ];
}

export interface StaffChargeChoice {
  readonly comparison?: ReceiptComparison;
  readonly prefix?: string;
  readonly product?: string;
  readonly account: string;
  readonly target: string;
}

function missingOrderAccount(
  model: ReturnType<typeof catalogDefinition>,
  path: { readonly orderEntityId: string },
  account: string,
) {
  return (
    account === model.package.namespace + ':entity.location' ||
    !model.relations.some(
      (r) =>
        r.sourceEntity.targetId === path.orderEntityId &&
        r.targetEntity.targetId === account &&
        r.lifecycle === 'active' &&
        r.required &&
        r.cardinality === 'manyToOne' &&
        r.ownership === 'reference',
    )
  );
}

function comparisonChoices(
  model: ReturnType<typeof catalogDefinition>,
  path: NonNullable<ReturnType<typeof postedDeliveryPath>>,
  readable: readonly StaffLineReference[],
) {
  const { accounts, rates } = receiptOrderFields(model, path);
  const label = relationLabels(model);
  const visible = distinctStaffReferences(readable);
  const links = distinctStaffReferences(
    accounts.flatMap((r) =>
      visible.some((a) => a.target === r.targetEntity.targetId)
        ? [
            {
              target: r.relationId,
              label: label(r.relationId),
              account: r.targetEntity.targetId,
            },
          ]
        : [],
    ),
  );
  const prices = distinctStaffReferences(
    rates.map((f) => ({ target: f.fieldId, label: f.label })),
  );
  return distinctStaffReferences(
    links.flatMap((link) =>
      prices.map((price) => ({
        target: link.target + '|' + price.target,
        account: link.account,
        label: link.label + ' · ' + price.label,
      })),
    ),
  );
}

// An account and both source records must be readable. The staff gateway
// also checks get and list access to both sets of lines on every request.
export function staffChargeTargets(
  authored: unknown,
  readable: readonly StaffLineReference[],
) {
  const base = authored as V6AuthoredApplicationPackage | null;
  if (
    !base?.operations?.some(
      (op) => op.documentPosting?.bindingVersion === 'documentStock/v5',
    )
  )
    return [];
  const model = catalogDefinition(authored);
  if (model.languageVersion !== 'v6') return [];
  const lineQueries = (types: readonly string[]) => {
    const queries: string[] = [];
    for (const type of types)
      for (const kind of ['get', 'list'] as const) {
        const id = type.replace(':entity.', ':query.') + '_' + kind;
        if (
          !model.queries.some(
            (q) =>
              q.queryId === id &&
              q.lifecycle === 'active' &&
              q.sourceEntity.targetId === type &&
              q.queryType === kind &&
              !('readModel' in q),
          )
        )
          return null;
        queries.push(id);
      }
    return queries;
  };
  // BILL-FIRST-1: arrivals that count on no order, each compared by itself.
  const alone = loneDeliveries(model).flatMap((path) => {
    const lines = path.deliveryLineEntityId;
    if (
      !isTenantId(path.deliveryEntityId) ||
      lines !== mainLinesOf(model, path.deliveryEntityId)
    )
      return [];
    const item = model.relations.find(
      (r) => r.relationId === path.deliveryItemRelationId,
    )?.targetEntity.targetId;
    const visible = distinctStaffReferences(readable);
    const product = visible.find((r) => r.target === item);
    const delivery = readable.find((r) => r.target === path.deliveryEntityId);
    const queries = lineQueries([lines]);
    if (!delivery || !product || !queries) return [];
    const label = relationLabels(model);
    const accounts = deliveryAccounts(model, path.deliveryEntityId).filter(
      (r) => visible.some((a) => a.target === r.targetEntity.targetId),
    );
    return [
      {
        target: lines,
        label: delivery.label,
        orderLabel: 'No order',
        orderLine: undefined,
        comparisons: distinctStaffReferences(
          accounts.map((r) => ({
            target: comparisonKey({ arrivalAccountRelationId: r.relationId }),
            account: r.targetEntity.targetId,
            label: label(r.relationId),
          })),
        ),
        suppliers: [
          ...new Set<string>(accounts.map((r) => r.targetEntity.targetId)),
        ],
        product: product.target,
        queries,
      },
    ];
  });
  const candidates = (model.progressLinks ?? []).flatMap((link) => {
    if (!link.referenceMatch) return [];
    const path = postedDeliveryPath(model, link.targetLineType);
    if (
      !path ||
      !isTenantId(path.orderEntityId) ||
      !isTenantId(path.deliveryEntityId) ||
      path.orderLineEntityId !== mainLinesOf(model, path.orderEntityId) ||
      path.deliveryLineEntityId !== mainLinesOf(model, path.deliveryEntityId)
    )
      return [];
    const item = model.relations.find(
      (r) => r.relationId === path.deliveryItemRelationId,
    )?.targetEntity.targetId;
    const product = distinctStaffReferences(readable).find(
      (r) => r.target === item,
    );
    const order = readable.find((r) => r.target === path.orderEntityId);
    const delivery = readable.find((r) => r.target === path.deliveryEntityId);
    const queries = lineQueries([
      path.orderLineEntityId,
      path.deliveryLineEntityId,
    ]);
    if (!order || !delivery || !queries) return [];
    return [
      {
        target: path.deliveryLineEntityId,
        label: delivery.label,
        orderLabel: order.label,
        orderLine: path.orderLineEntityId,
        comparisons: product ? comparisonChoices(model, path, readable) : [],
        suppliers: product
          ? readable
              .filter(({ target }) => !missingOrderAccount(model, path, target))
              .map((r) => r.target)
          : [],
        ...(product && { product: product.target }),
        queries,
      },
    ];
  });
  return distinctStaffReferences(
    [...candidates, ...alone],
    (choice) => choice.label + ' · ' + choice.orderLabel,
  );
}

// Only create editable records. A future settlement proposal can add a
// lifecycle after the accounting and quantity checks are enforceable.
export function draftChargeRecord(
  authored: unknown,
  label: string,
  charge: StaffChargeChoice,
) {
  const ns = (authored as V6AuthoredApplicationPackage | null)?.package
    ?.namespace;
  if (
    !ns ||
    !charge ||
    typeof label !== 'string' ||
    !label.trim() ||
    label.length > 80
  )
    return null;
  const readable = staffLineReferenceTargets(authored);
  // A reviewer may see more types than the author. All names shown in
  // the decision must remain distinct in the proposed catalog too.
  const entity = recordTypeEntityId(ns, label.trim());
  const candidate = { target: entity, label: label.trim() };
  if (!readable.length) return null;
  // Even headers the picker cannot link to may appear in the reviewer's
  // workspace. Include them in the name check, never in the options.
  const base = authored as V6AuthoredApplicationPackage;
  const source = base as unknown as Parameters<typeof linkTarget>[0];
  const headers = base.entities.flatMap((e) =>
    e.label &&
    (e.lifecycle ?? 'active') === 'active' &&
    !isLineEntity(source, e.entityId)
      ? [{ target: e.entityId, label: e.label }]
      : [],
  );
  const catalog = distinctStaffReferences([...headers, candidate]);
  if (!catalog.includes(candidate)) return null;
  const allowed = new Set(catalog.map((c) => c.target));
  const distinct = readable.filter((c) => allowed.has(c.target));
  if (!distinct.some((c) => c.target === charge.account)) return null;
  const pick = staffChargeTargets(authored, distinct).find(
    (c) => c.target === charge.target,
  );
  if (
    !pick ||
    (charge.product !== undefined && charge.product !== pick.product)
  )
    return null;
  const line = lineTableEntityId(entity);
  return {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: label.trim(),
        companyOwnership: 'entityOwned',
        companyAccessIndex: COMPANY_ACCESS_INDEX,
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: chargeColumns.currency, type: 'currency', required: true },
        ],
      },
      {
        kind: 'addLineTable',
        entity,
        label: 'Lines',
        fields: [
          { label: charge.product ? 'Description' : 'Item', type: 'text' },
          requiredColumn({ label: chargeColumns.amount, format: 'money' }),
          requiredQuantity(chargeColumns.quantity),
          requiredColumn({
            label: chargeColumns.price,
            format: 'exactDecimal',
          }),
          { label: chargeColumns.unit, type: 'text', required: true },
        ],
      },
      {
        kind: 'addLink',
        entity,
        label: chargeColumns.account,
        target: charge.account,
        required: true,
      },
      // An arrival without an order has no line of one to name.
      ...(pick.orderLine === undefined
        ? []
        : [
            {
              kind: 'addLink',
              entity: line,
              label: chargeColumns.request,
              target: pick.orderLine,
              required: true,
            },
          ]),
      {
        kind: 'addLink',
        entity: line,
        label: chargeColumns.delivery,
        target: pick.target,
        required: true,
      },
      ...(charge.product
        ? [
            {
              kind: 'addLink',
              entity: line,
              label: chargeColumns.product,
              target: charge.product,
              required: true,
            },
          ]
        : []),
    ],
  };
}

// A payable is an explicit choice. Never infer it from an editable charge.
export function draftReceiptPayable(
  authored: unknown,
  label: string,
  choice: StaffChargeChoice & {
    readonly product: string;
    readonly prefix: string;
  },
): CustomizationPatch | null {
  if (
    !choice?.product ||
    typeof choice.prefix !== 'string' ||
    !/^[A-Z][A-Z0-9]{0,7}$/u.test(choice.prefix)
  )
    return null;
  const charge = draftChargeRecord(authored, label, choice);
  if (!charge) return null;
  const model = catalogDefinition(authored);
  const path = postedDeliveryPath(model, choice.target);
  const pick = staffChargeTargets(
    authored,
    staffLineReferenceTargets(authored),
  ).find((one) => one.target === choice.target);
  if (
    path
      ? missingOrderAccount(model, path, choice.account)
      : !loneDeliveryPath(model, choice.target) ||
        !pick?.suppliers.some((one) => one === choice.account)
  )
    return null;
  const comparison = choice.comparison;
  if (
    comparison &&
    !pick?.comparisons.some(
      (option) =>
        option.account === choice.account &&
        option.target === comparisonKey(comparison),
    )
  )
    return null;

  const entity = recordTypeEntityId(model.package.namespace, label.trim());
  const line = lineTableEntityId(entity);
  const lines = charge.patches.find((m) => m.kind === 'addLineTable');
  const links = charge.patches.filter(
    (m) => m.kind === 'addLink' && m.entity === line,
  );
  if (!lines || links.length !== (path ? 3 : 2)) return null;
  const relation = (label: string) =>
    line.replace(':entity.', ':relation.') + '_' + slug(label);
  const stockLines = {
    itemFieldId: relation(chargeColumns.product),
    receiptLink: relation(chargeColumns.delivery),
    quantityFieldId:
      line.replace(':entity.', ':field.') + '_' + slug(chargeColumns.quantity),
  };
  const patches = openDocument(
    entity,
    label.trim(),
    choice.account,
    choice.prefix,
    'debit',
    'payable',
  ).flatMap<unknown>((member) => {
    if (member.kind === 'addLineTable') return [lines, ...links];
    if (member.kind === 'declareOpenItemPosting') {
      if (comparison)
        return [{ ...member, stockLines, receiptComparison: comparison }];
      return [{ ...member, stockLines }];
    }
    return [member];
  });
  const result = parseCustomizationPatch({ kind: 'changeSet', patches });
  return result.status === 'parsed' ? result.patch : null;
}

export interface StaffPayableChoice {
  readonly target: string;
  readonly prefix: string;
  readonly paymentLabel: string;
  readonly paymentPrefix: string;
  readonly applicationLabel: string;
  /** FREIGHT-COST-1: costs on these bills can be added to stock. */
  readonly stockCosts?: true;
}

// A separately entered expense. No order, receipt, stock or bank operation
// is inferred from a supplier link. Application is a third explicit action.
export function draftSupplierSettlement(
  authored: unknown,
  label: string,
  choice: StaffPayableChoice,
) {
  const ns = (authored as V6AuthoredApplicationPackage | null)?.package
    ?.namespace;
  if (
    !ns ||
    !choice ||
    ![label, choice.paymentLabel, choice.applicationLabel].every(
      (value) =>
        typeof value === 'string' && value.trim() && value.length <= 80,
    ) ||
    ![choice.prefix, choice.paymentPrefix].every(
      (value) =>
        typeof value === 'string' && /^[A-Z][A-Z0-9]{0,7}$/u.test(value),
    ) ||
    choice.prefix === choice.paymentPrefix ||
    (choice.stockCosts !== undefined && choice.stockCosts !== true) ||
    !staffLineReferenceTargets(authored).some((t) => t.target === choice.target)
  )
    return null;
  const bill = recordTypeEntityId(ns, label.trim());
  const payment = recordTypeEntityId(ns, choice.paymentLabel.trim());
  const allocation = recordTypeEntityId(ns, choice.applicationLabel.trim());
  if (new Set([bill, payment, allocation]).size !== 3) return null;
  return {
    kind: 'changeSet',
    patches: [
      ...openDocument(
        bill,
        label.trim(),
        choice.target,
        choice.prefix,
        'debit',
        'payable',
      ),
      ...openDocument(
        payment,
        choice.paymentLabel.trim(),
        choice.target,
        choice.paymentPrefix,
        'credit',
        'payable',
      ),
      ...applicationDocument(
        allocation,
        choice.applicationLabel.trim(),
        payment,
        bill,
        'Payment',
        'Bill',
      ),
      ...(choice.stockCosts
        ? [{ kind: 'declareStockCosts', entity: bill }]
        : []),
    ],
  };
}

export function matchesPostedChange(
  authored: unknown,
  expected: CustomizationPatch,
  patch: unknown,
) {
  const model = documentModel(authored, expected);
  const pinned = model && pinCompiledPostings(expected, model);
  return !!pinned && isDeepStrictEqual(pinned, patch);
}

/**
 * BUILDER-SUPPLIER-REOPEN-CHOICE-1: the editable terms of a saved supplier
 * expense settlement, or `undefined`. Terms are returned only when
 * `draftSupplierSettlement` rebuilds the whole persisted change from them
 * exactly, posting pins included; this is the supplier replay of
 * `matchesLinkedDocument`. Nothing else in the saved change is trusted.
 */
export function savedSupplierSettlement(
  authored: unknown,
  patch: unknown,
): ({ readonly label: string } & StaffPayableChoice) | undefined {
  const parsed = parseCustomizationPatch(patch);
  if (parsed.status !== 'parsed' || parsed.patch.kind !== 'changeSet')
    return undefined;
  return supplierTermsFromChange(authored, patch, parsed.patch);
}

// The review matcher has already parsed the change. Compare the new recording
// against the original saved object in both paths, never the parsed projection.
function supplierTermsFromChange(
  authored: unknown,
  patch: unknown,
  change: Extract<CustomizationPatch, { kind: 'changeSet' }>,
) {
  const [header, link, lines, ...rest] = change.patches;
  if (
    header?.kind !== 'addRecordType' ||
    link?.kind !== 'declareLifecycle' ||
    lines?.kind !== 'addLineTable'
  )
    return undefined;
  const [supplier, bill, , payment, , , credit, , allocation] = rest;
  if (
    supplier?.kind !== 'addLink' ||
    bill?.kind !== 'declareOpenItem' ||
    payment?.kind !== 'addRecordType' ||
    credit?.kind !== 'declareOpenItem' ||
    allocation?.kind !== 'addRecordType'
  )
    return undefined;
  const choice: StaffPayableChoice = {
    target: supplier.target,
    prefix: bill.numbering.prefix,
    paymentLabel: payment.label,
    paymentPrefix: credit.numbering.prefix,
    applicationLabel: allocation.label,
    ...(rest.some((m) => m.kind === 'declareStockCosts') && {
      stockCosts: true as const,
    }),
  };
  const expected = parseCustomizationPatch(
    draftSupplierSettlement(authored, header.label, choice),
  );
  if (
    expected.status !== 'parsed' ||
    !matchesPostedChange(
      authored,
      preparePatchForRecording(expected.patch),
      patch,
    )
  )
    return undefined;
  return { label: header.label, ...choice };
}

/** The payment's three words, read from its members (compared whole later). */
export function receiptChoice(
  members: Extract<CustomizationPatch, { kind: 'changeSet' }>['patches'],
): StaffInvoiceReceipt | undefined {
  const [receipt, application] = members.filter(
    (member) => member.kind === 'addRecordType',
  );
  const item = members.find((member) => member.kind === 'declareOpenItem');
  return receipt && application && item
    ? {
        label: receipt.label,
        prefix: item.numbering.prefix,
        applicationLabel: application.label,
      }
    : undefined;
}

/** The members a ticked box adds to a new record with lines. */
const LINKED_DOCUMENT_OPTIONS: ReadonlySet<string> = new Set([
  'requireApproval',
  'declareJournalCostObject',
  'addTimeEntries',
  'setTimeClockRules',
]);

/**
 * ROLLBACK-DRIFT-2: lines whose usual ID belonged to other lines get one of
 * their own when they are drafted (`addLineTable.key`). The form never says it
 * and the server chooses it from the label alone, which parsing holds it to: a
 * change is compared with its form without it.
 */
const withoutLineKeys = (patch: unknown): unknown => {
  const { patches } = (patch ?? {}) as { readonly patches?: unknown };
  return Array.isArray(patches)
    ? {
        ...(patch as object),
        patches: patches.map((member: unknown) => {
          const { key, ...plain } = (member ?? {}) as Record<string, unknown>;
          return key !== undefined && plain.kind === 'addLineTable'
            ? plain
            : member;
        }),
      }
    : patch;
};

/** Reconstruct from the few choices the signed-in Builder allows and compare
 * the whole persisted change, including the generated ids and fixed fields. */
export function matchesLinkedDocument(
  authored: unknown,
  saved: unknown,
): boolean {
  const patch = withoutLineKeys(saved);
  const parsed = parseCustomizationPatch(saved);
  if (parsed.status !== 'parsed' || parsed.patch.kind !== 'changeSet')
    return false;
  // UNIT-STOCK-2: bookings that move stock, rebuilt from their names alone.
  const booking = stockedBookingTerms(parsed.patch.patches);
  if (booking) {
    const rebuilt = parseCustomizationPatch(
      draftStockedBooking(authored, booking.label, booking.choice),
    );
    return (
      rebuilt.status === 'parsed' &&
      isDeepStrictEqual(patch, preparePatchForRecording(rebuilt.patch))
    );
  }
  // OWNER-REPAIR-1: the optional members say which boxes were ticked. They
  // are read here only to rebuild the change; the whole stored change,
  // these members included, is compared below.
  const chosen = (kind: string) =>
    parsed.patch.kind === 'changeSet' &&
    parsed.patch.patches.some((member) => member.kind === kind);
  const members = parsed.patch.patches.filter(
    (member) => !LINKED_DOCUMENT_OPTIONS.has(member.kind),
  );
  const [header, link, lines, ...rest] = members;
  if (header?.kind === 'addRecordType' && link?.kind === 'addLineTable') {
    if (lines?.kind === 'addLink' && rest[1]?.kind === 'addLink') {
      const chargeRecord = parseCustomizationPatch(
        draftChargeRecord(authored, header.label, {
          account: lines.target,
          target: rest[1].target,
          ...(rest[2]?.kind === 'addLink' && { product: rest[2].target }),
        }),
      );
      return (
        chargeRecord.status === 'parsed' &&
        isDeepStrictEqual(preparePatchForRecording(chargeRecord.patch), patch)
      );
    }
    const [first, next] = rest;
    if (
      first?.kind !== 'declareLifecycle' ||
      first.progress?.cap.kind !== 'net' ||
      next?.kind !== 'addRecordType'
    )
      return false;
    const rebuilt = parseCustomizationPatch(
      draftProgressChain(authored, header.label, {
        target: first.progress.cap.from,
        nextLabel: next.label,
      }),
    );
    return (
      rebuilt.status === 'parsed' &&
      isDeepStrictEqual(preparePatchForRecording(rebuilt.patch), patch)
    );
  }
  if (header?.kind === 'addRecordType' && link?.kind === 'declareLifecycle') {
    if (lines?.kind === 'addLineTable') {
      // Rebuild the entire receipt payable from the named choices. No
      // posting mappings or compiled pins are trusted from the proposal.
      // Without an order there is no link to a line of one before them.
      const [delivery, product, party, item, posting] =
        rest[3]?.kind === 'declareOpenItem' && rest[3].side === 'debit'
          ? rest
          : rest.slice(1);
      if (
        delivery?.kind === 'addLink' &&
        product?.kind === 'addLink' &&
        party?.kind === 'addLink' &&
        item?.kind === 'declareOpenItem'
      ) {
        const proposal = draftReceiptPayable(authored, header.label, {
          account: party.target,
          target: delivery.target,
          product: product.target,
          prefix: item.numbering.prefix,
          ...(posting?.kind === 'declareOpenItemPosting' &&
            posting.receiptComparison && {
              comparison: posting.receiptComparison,
            }),
        });
        return (
          !!proposal &&
          matchesPostedChange(
            authored,
            preparePatchForRecording(proposal),
            patch,
          )
        );
      }
      // OWNER-PURCHASE-2: a credit note and its application, rebuilt whole
      // from the bill or invoice type, the account and the names.
      // SUPPLIER-CREDIT-1: one for goods sent back has two links more, as a
      // credit of invoice lines has.
      const linked = rest[1]?.kind === 'addLink' && rest[2]?.kind === 'addLink';
      const [, credit, against, use, , target] = linked
        ? [rest[0], ...rest.slice(3)]
        : rest;
      if (
        credit?.kind === 'declareOpenItem' &&
        credit.side === 'credit' &&
        against?.kind === 'declareOpenItemPosting' &&
        use?.kind === 'addRecordType' &&
        target?.kind === 'addLink'
      ) {
        const note = parseCustomizationPatch(
          draftSettlement(authored, header.label, {
            target: target.target,
            applicationLabel: use.label,
            prefix: credit.numbering.prefix,
            creditRole: credit.creditsLines
              ? CREDIT_INVOICE_LINES
              : writesOffRole(credit.direction, against.defaultRoleId)
                ? against.allowedRoleIds.length > 1
                  ? CREDIT_WRITTEN_OFF_ANY_COST
                  : CREDIT_WRITTEN_OFF
                : against.defaultRoleId,
            ...(credit.creditsLines &&
              credit.creditsLines.quantity === undefined && {
                creditQuantity: false as const,
              }),
          }),
        );
        return (
          note.status === 'parsed' &&
          matchesPostedChange(
            authored,
            preparePatchForRecording(note.patch),
            patch,
          )
        );
      }
      // Expense settlements also include the payment and allocation.
      return (
        supplierTermsFromChange(authored, patch, parsed.patch) !== undefined
      );
    }
    const [item, posting, application, , invoice] = rest;
    if (
      item?.kind !== 'declareOpenItem' ||
      posting?.kind !== 'declareOpenItemPosting' ||
      application?.kind !== 'addRecordType' ||
      invoice?.kind !== 'addLink'
    )
      return false;
    const expected = parseCustomizationPatch(
      draftSettlement(authored, header.label, {
        target: invoice.target,
        applicationLabel: application.label,
        prefix: item.numbering.prefix,
        // MONEY-TO-BANK-1: read only to rebuild; the accounts are compared
        // below. A payment to a supplier posts to cash without this choice.
        ...(item.direction === 'receivable' &&
          isDeepStrictEqual(posting.allowedRoleIds, [
            'northstar.ledger:role.cash',
          ]) && { goesTo: 'bank' as const }),
      }),
    );
    return (
      expected.status === 'parsed' &&
      matchesPostedChange(
        authored,
        preparePatchForRecording(expected.patch),
        patch,
      )
    );
  }
  // Older proposals go directly to the line link. An additional header
  // reference has the new record as its source, never its lines.
  const first = rest[0];
  const headerReference =
    first?.kind === 'addLink' &&
    link?.kind === 'addLink' &&
    first.entity === link.entity
      ? first
      : undefined;
  const [reference, stock, next, following] = headerReference
    ? rest.slice(1)
    : rest;
  // Only the new order can express a commitment reduced by confirmed stock.
  // An older proposal counting the full quantity needs a fresh preview.
  const combined =
    stock?.kind === 'declareLifecycle' && next?.kind === 'declareLineStock'
      ? next.costing === 'withCost'
        ? 'demandAndTakeWithCost'
        : 'demandAndTake'
      : undefined;
  const flow = combined ? following : next;
  if (
    header?.kind !== 'addRecordType' ||
    link?.kind !== 'addLink' ||
    lines?.kind !== 'addLineTable' ||
    (reference !== undefined && reference.kind !== 'addLink')
  )
    return false;
  const value = lines.fields[1];
  if (!value || !isStaffLineValueType(value.type)) return false;
  const columns: StaffLineColumn[] = [];
  const tail = members.at(-1);
  const againstSupply =
    tail?.kind === 'declareItemFlow' && tail.direction === 'supply';
  const receipt = againstSupply ? members.at(-2) : tail;
  const againstLines =
    stock?.kind === 'addLink' &&
    next?.kind === 'addLink' &&
    following?.kind === 'addDateTimeField' &&
    receipt?.kind === 'declareLifecycle' &&
    !!receipt.progress?.referenceMatch;
  const priced =
    receipt?.kind === 'declareLifecycle' &&
    receipt.receiveStock?.unitCost !== undefined &&
    (againstSupply && againstLines ? true : !receipt.progress);
  const receive =
    againstLines ||
    (stock?.kind === 'addLink' &&
      next?.kind === 'addDateTimeField' &&
      following?.kind === 'declareLifecycle' &&
      !!following.receiveStock);
  // The generated Unit is part of the progress option. Reconstruct and
  // compare the entire change below, including the cap, link and actions.
  const progressLabel =
    following?.kind === 'addRecordType' && next?.kind === 'declareItemFlow'
      ? following.label
      : undefined;
  const progressBaseUnit =
    progressLabel &&
    next?.kind === 'declareItemFlow' &&
    next.baseUnitField !== undefined;
  // The optional rate belongs to the progress entries. Infer only its
  // label, then reproduce the currency, precision and required flags.
  const entries = members.at(-3);
  const progressRateLabel =
    progressLabel && entries?.kind === 'addLineTable'
      ? entries.fields[2]?.label
      : undefined;
  // Only a binding to the final, generated quantity can be reconstructed.
  // The whole-patch comparison below catches substituted columns and IDs.
  const stockLimitLabel =
    combined &&
    next?.kind === 'declareLineStock' &&
    next.limitPerSlip !== undefined
      ? lines.fields.at(-1)?.label
      : undefined;
  // INVENTORY-FOR-CUSTOM-APPS-1: the entered pair (and price) follow the
  // stock fields; a taking line also gains the stock unit they write.
  const enteredUnits =
    (receive &&
      receipt?.kind === 'declareLifecycle' &&
      receipt.receiveStock?.enteredUnits !== undefined) ||
    (following?.kind === 'declareLifecycle' &&
      following.receiveStock?.enteredUnits !== undefined) ||
    (stock?.kind === 'declareLineStock' && stock.enteredUnits !== undefined);
  for (const field of lines.fields.slice(
    2,
    // A receipt's lines end with their lot or serial number (LOT-SERIAL-2).
    (enteredUnits
      ? priced
        ? -5
        : -3
      : priced
        ? -2
        : progressLabel || stockLimitLabel || receive
          ? -1
          : 0) - (receive ? 1 : 0) || undefined,
  )) {
    const format = STAFF_LINE_FORMATS.find((candidate) =>
      isDeepStrictEqual(
        field,
        requiredColumn({ label: field.label, format: candidate }),
      ),
    );
    if (!format) return false;
    columns.push({ label: field.label, format });
  }
  let invoice: LinkedDocumentChoice['invoice'];
  if (combined && headerReference && members.length > 8) {
    const [bill, , , , item, , generation, ...payment] = members.slice(8);
    if (
      bill?.kind !== 'addRecordType' ||
      item?.kind !== 'declareOpenItem' ||
      generation?.kind !== 'declareDocumentGeneration' ||
      generation.target.kind !== 'bill'
    )
      return false;
    const billed = generation.target.lines;
    if (billed.kind === 'time') return false;
    const money = (fieldId: string | undefined) =>
      columns.find(
        (c) =>
          c.format === 'money' &&
          lineAmountId(link.entity, c.label) === fieldId,
      );
    const column = money(
      billed.kind === 'taken' ? billed.total : billed.amount,
    );
    const price = billed.kind === 'taken' ? money(billed.price) : undefined;
    const paid = receiptChoice(payment);
    if (
      !column ||
      (billed.kind === 'taken' && !price) ||
      (payment.length > 0 && !paid)
    )
      return false;
    const billedIn = generation.gate?.states.map(
      (state) =>
        PLANNED_STAGE_LABELS.find((label) =>
          state.endsWith(`_${label.toLowerCase()}`),
        ) ?? state,
    );
    invoice = {
      label: bill.label,
      amountLabel: column.label,
      ...(price && { priceLabel: price.label }),
      prefix: item.numbering.prefix,
      ...(billedIn && { stages: billedIn }),
      ...(paid && { receipt: paid }),
    };
  }
  const draft = draftLinkedDocument(
    authored,
    link.target,
    header.label,
    value.type,
    {
      linesLabel: lines.label,
      valueLabel: value.label,
      ...(progressLabel && { progressLabel }),
      ...(progressRateLabel && { progressRateLabel }),
      ...(progressBaseUnit && { progressBaseUnit: true }),
      ...(invoice && { invoice }),
      ...(stockLimitLabel && { stockLimitLabel }),
      ...(enteredUnits && { enteredUnits: true as const }),
      ...(chosen('requireApproval') && { openApproval: true as const }),
      ...(members.some(
        (m) => m.kind === 'declareLineStock' && m.partReturns === true,
      ) && { partReturns: true as const }),
      ...(chosen('declareJournalCostObject') && { recordCost: true as const }),
      ...(chosen('addTimeEntries') && { timeEntries: true as const }),
      columns,
      ...(headerReference && {
        headerReference: {
          label: headerReference.label,
          target: headerReference.target,
        },
      }),
      ...(stock && {
        stock: receive
          ? againstLines
            ? againstSupply
              ? priced
                ? ('receiveAgainstSupplyWithCost' as const)
                : ('receiveAgainstSupply' as const)
              : ('receiveAgainstLines' as const)
            : priced
              ? ('receiveWithCost' as const)
              : ('receive' as const)
          : stock.kind === 'declareLifecycle' &&
              flow?.kind === 'declareItemFlow'
            ? (combined ?? flow.direction)
            : stock.kind === 'declareLineStock' && stock.costing === 'withCost'
              ? ('withCost' as const)
              : (true as const),
      }),
      ...(reference && {
        reference: { label: reference.label, target: reference.target },
      }),
    },
    // The combined option always includes full returns. It has no legacy
    // proposals that predate the return panel.
    combined !== undefined ||
      (stock?.kind === 'declareLineStock' && stock.returnPanel === true),
  );
  // The saved stock operation and permission IDs are deterministic. Never
  // trust supplied IDs, a substituted quantity or different posting options.
  const rebuilt = parseCustomizationPatch(draft);
  const expected =
    rebuilt.status === 'parsed'
      ? preparePatchForRecording(rebuilt.patch)
      : null;
  if (invoice && expected) {
    // Saving pins the posting shape. Recompute it against the same base,
    // without using any supplied account mappings or shape as input.
    return matchesPostedChange(authored, expected, patch);
  }
  return expected !== null && isDeepStrictEqual(expected, patch);
}

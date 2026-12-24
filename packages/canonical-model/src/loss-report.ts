/**
 * LOST-UNIT-1A: "Report lost", one operation of the platform. The owner of a
 * company names a record type that books one unit, the role that books it, the
 * link to the customer, the price field on the unit and who may press it, and
 * nothing else. What it does is fixed in `postgres-provider/loss-report.ts`.
 *
 * This file says whether a record type has what the operation needs, and in
 * words what is missing. No word of any industry stands here: "unit" is what a
 * booking holds.
 */
import { billingEvidenceQuery } from './billing.js';
import {
  LINE_STOCK_DRAFT_CAPABILITY,
  lineStockBindings,
} from './line-stock.js';
import type { LossReportDefinition } from './loss-report-schema.js';

/** A runtime below this rung would let a lost unit look like any other. */
export const LOSS_REPORT_OPERATION_READER = 219;

type Row = Record<string, unknown>;
const rows = (value: unknown, key: string): readonly Row[] => {
  const found = (value as Row | null)?.[key];
  return Array.isArray(found) ? (found as Row[]) : [];
};
const target = (value: unknown): string | undefined =>
  (value as { targetId?: string } | null | undefined)?.targetId;
const active = (row: Row) => row.lifecycle !== 'retired';

/** Every operation and column the press uses, resolved from the design. */
export interface LossReportBinding extends LossReportDefinition {
  readonly unitEntityId: string;
  readonly roleLabel: string;
  readonly returnOperationId: string;
  readonly correctOperationId: string;
  readonly generateOperationId: string;
  readonly currency: string;
  /** The unit's own currency field, where its price is in that one. */
  readonly priceCurrencyFieldId: string | null;
  /** The rule whose time lines say the income account and the tax code. */
  readonly rent: { readonly planId: string; readonly componentId: string };
  readonly invoice: {
    readonly entityId: string;
    readonly lineEntityId: string;
    readonly createOperationId: string;
    readonly updateOperationId: string;
    readonly createLineOperationId: string;
    readonly issueOperationId: string;
    readonly voidOperationId: string;
    readonly customerRelationId: string;
    readonly currencyFieldId: string;
    readonly dateFieldId: string;
    readonly nameFieldId: string | null;
    readonly parentRelationId: string;
    readonly amountFieldId: string;
    readonly lineNumberFieldId: string | null;
    readonly wordsFieldId: string;
    readonly roleFieldId: string | null;
    readonly taxCodeFieldId: string | null;
    readonly voidStateId: string;
  };
  /** Null where units of this type are no stock. */
  readonly stock: {
    readonly itemRelationId: string;
    readonly placeRelationId: string;
    /** The stock operation of the role, when its hand-over moves the unit. */
    readonly moveOperationId: string | null;
    readonly takeOperationId: string;
    readonly issueOperationId: string;
    readonly draftBackOperationId: string;
    readonly backOperationId: string;
    readonly slipEntityId: string;
    readonly backEntityId: string;
    readonly lineEntityId: string;
    readonly createLineOperationId: string;
    readonly archiveLineOperationId: string;
    readonly parentRelationId: string;
    readonly lineItemRelationId: string;
    readonly linePlaceRelationId: string;
    readonly quantityFieldId: string;
    readonly unitFieldId: string | null;
    readonly lineNumberFieldId: string | null;
    /** Required text of a line, filled with what happened. */
    readonly textFieldIds: readonly string[];
  } | null;
}
export type LossReportFit =
  | { readonly binding: LossReportBinding }
  | { readonly missing: readonly string[] };

export const lossReportsOf = (
  definition: unknown,
): readonly LossReportDefinition[] =>
  rows(definition, 'lossReports') as unknown as readonly LossReportDefinition[];

const booking = (op: Row) => op.booking as Row | undefined;

/** The booked roles of one single unit that is handed over and comes back. */
export function lossRoles(definition: unknown, entityId: string) {
  return rows(definition, 'operations').flatMap((op) => {
    const b = booking(op);
    return active(op) &&
      b?.operation === 'return' &&
      b.ownerEntity === entityId &&
      b.kind === 'unit' &&
      b.fulfilmentMode === 'tracked'
      ? [{ slotId: String(b.slotId), unitEntityId: String(b.resourceEntity) }]
      : [];
  });
}

const typeOf = (field: Row) =>
  field.fieldType as { kind: string; scale?: number };
/** The currency a money field is in: one of its own, or that of a field beside
 * it. A price: a number of whole cents that has one. */
const currencyOf = (definition: unknown, field: Row | undefined) => {
  const source = rows(definition, 'entities').find(
    (e) => field && e.entityId === target(field.entity),
  )?.reportSource;
  return rows(source, 'amounts').find((a) => a.fieldId === field?.fieldId)
    ?.currency as
    | {
        kind: 'fixed' | 'stored';
        currencyCode?: string;
        fieldId?: string;
        via?: unknown;
      }
    | undefined;
};
export const lossPriceFields = (
  definition: unknown,
  unitEntityId: string,
): readonly Row[] =>
  rows(definition, 'fields').filter(
    (field) =>
      active(field) &&
      target(field.entity) === unitEntityId &&
      typeOf(field).kind === 'exactDecimalFieldType' &&
      typeOf(field).scale === 2 &&
      currencyOf(definition, field) !== undefined &&
      currencyOf(definition, field)!.via === undefined,
  );

/** The links of a type to one supplied master. */
const linksTo = (definition: unknown, from: string, local: string) =>
  rows(definition, 'relations').filter(
    (r) =>
      active(r) &&
      target(r.sourceEntity) === from &&
      r.ownership === 'reference' &&
      r.cardinality === 'manyToOne' &&
      target(r.targetEntity) === `${from.split(':')[0]!}:entity.${local}`,
  );

const plansOf = (definition: unknown, entityId: string) =>
  rows(definition, 'billingPlans').filter((plan) => {
    const b = plan.bindings as Row | undefined;
    return (
      (b?.drafts as Row | undefined)?.generateOperationId !== undefined &&
      target(
        rows(definition, 'queries').find((q) => q.queryId === b?.quoteQueryId)
          ?.sourceEntity,
      ) === entityId
    );
  });

export function lossReportFit(
  definition: unknown,
  report: LossReportDefinition,
): LossReportFit {
  const missing: string[] = [];
  const need = <T>(value: T | null | undefined, words: string): T | null => {
    if (value === undefined || value === null) missing.push(words);
    return value ?? null;
  };
  const operations = rows(definition, 'operations').filter(active);
  const fields = rows(definition, 'fields').filter(active);
  const relations = rows(definition, 'relations').filter(active);
  const label = (id: string) =>
    String(
      rows(definition, 'entities').find((e) => e.entityId === id)?.label ?? id,
    );
  const own = label(report.entityId);
  const writes = (entityId: string, kind: string) =>
    operations.find((op) => {
      const effect = op.effect as Row;
      return effect.kind === kind && target(effect.entity) === entityId;
    })?.operationId as string | undefined;
  const ofSlot = (does: string) =>
    operations.find((op) => {
      const b = booking(op);
      return (
        b?.slotId === report.slotId &&
        b.operation === does &&
        b.records === undefined
      );
    });

  const role = lossRoles(definition, report.entityId).find(
    ({ slotId }) => slotId === report.slotId,
  );
  if (!role)
    return {
      missing: [
        `${own} needs a booked role for one single unit that is handed over and returned.`,
      ],
    };
  const { unitEntityId } = role;
  const unit = label(unitEntityId);
  const back = ofSlot('return')!;
  const correct = need(
    ofSlot('correctActuals')?.operationId as string | undefined,
    `${own}: let a hand-over or return of ${unit} be put right (Customize, corrections of the booked role). Undo needs it.`,
  );
  if (
    operations.some((op) => {
      const b = booking(op);
      const members = b?.memberOperations as readonly unknown[] | undefined;
      return members?.some(
        (id) =>
          booking(operations.find((one) => one.operationId === id) ?? {})
            ?.slotId === report.slotId,
      );
    })
  )
    missing.push(
      `${unit} is booked as part of a kit or a set here; a loss is reported of a unit that is booked by itself.`,
    );
  const price = lossPriceFields(definition, unitEntityId).find(
    (f) => f.fieldId === report.priceFieldId,
  );
  need(
    price,
    `${unit} needs a money field with two decimals for its replacement price.`,
  );

  // The rent: who is billed, on which invoice, on which income account.
  const plans = plansOf(definition, report.entityId);
  const timed = plans
    .map((plan) => ({
      plan,
      component: rows(plan, 'components').find((c) => c.kind === 'time'),
    }))
    .sort((a, b) => (String(a.plan.id) < String(b.plan.id) ? -1 : 1))
    .find(({ component }) => component);
  need(
    timed,
    `${own} needs a price rule for its time that drafts the charges on an invoice.`,
  );
  const bindings = timed?.plan.bindings as Row | undefined;
  const drafts = bindings?.drafts as
    | {
        generateOperationId: string;
        documentEntityId: string;
        wordsFieldId?: string;
      }
    | undefined;
  const agreed = bindings?.agreedInterval as Row | undefined;
  if (timed && agreed?.customerFieldId !== report.customerRelationId)
    missing.push(
      `The price rule of ${own} bills another customer link than the one chosen here; choose the same.`,
    );
  const money = currencyOf(definition, price);
  if (
    timed &&
    money?.kind === 'fixed' &&
    money.currencyCode !== timed.plan.currency
  )
    missing.push(
      `The replacement price is in another currency than the price rule of ${own}.`,
    );
  const useSource = billingEvidenceQuery(
    bindings?.arrearsSource as Parameters<typeof billingEvidenceQuery>[0],
  );
  if (useSource && useSource.subjectId !== report.slotId)
    missing.push(
      `The price rule of ${own} bills by another booked role than the one chosen here.`,
    );

  const document = drafts?.documentEntityId;
  const item = rows(definition, 'openItems').find(
    (one) => one.entityId === document,
  ) as unknown as
    | {
        counterpartyRelationId: string;
        currencyFieldId: string;
        documentDateFieldId?: string;
        states: { void: string };
        issue?: { operationId: string };
        void?: { operationId: string };
        lines?: { relationId: string; amountFieldId: string };
      }
    | undefined;
  const posting = rows(definition, 'openItemPostings').find(
    (one) => one.openItemEntityId === document,
  ) as unknown as
    { counterRole?: { lineRoleFieldId?: string } } | undefined;
  const lines = relations.find((r) => r.relationId === item?.lines?.relationId);
  const lineType = lines && target(lines.sourceEntity);
  const invoice = {
    create: document && writes(document, 'createRecordEffect'),
    update: document && writes(document, 'updateRecordEffect'),
    line: lineType && writes(lineType, 'createRecordEffect'),
  };
  const words =
    drafts?.wordsFieldId ??
    (fields.find(
      (f) =>
        lineType &&
        target(f.entity) === lineType &&
        typeOf(f).kind === 'textFieldType',
    )?.fieldId as string | undefined);
  if (timed)
    need(
      posting &&
        item?.documentDateFieldId &&
        item.issue &&
        item.void &&
        lineType &&
        words &&
        invoice.create &&
        invoice.update &&
        invoice.line,
      `The invoice of ${own} needs lines a person can write, a date, Issue into the books and Void.`,
    );
  const localField = (entityId: string, suffix: string) =>
    (fields.find(
      (f) =>
        target(f.entity) === entityId &&
        String(f.fieldId).endsWith(`_${suffix}`) &&
        (suffix !== 'line_number' || typeOf(f).kind === 'integerFieldType'),
    )?.fieldId as string | undefined) ?? null;

  const stock = stockOf(definition, report, unitEntityId, back, {
    own,
    unit,
    missing,
    writes,
    localField,
  });
  if (missing.length || !timed || !item || !document || !lineType)
    return { missing: [...new Set(missing)] };
  const tax = rows(definition, 'documentTaxes').find(
    (one) => one.entityId === document,
  ) as { lineTaxCodeFieldId?: string } | undefined;
  return {
    binding: {
      ...report,
      unitEntityId,
      roleLabel: unit,
      returnOperationId: String(back.operationId),
      correctOperationId: correct!,
      generateOperationId: drafts!.generateOperationId,
      currency: String(timed.plan.currency),
      priceCurrencyFieldId: money?.fieldId ?? null,
      rent: {
        planId: String(timed.plan.id),
        componentId: String(timed.component!.id),
      },
      invoice: {
        entityId: document,
        lineEntityId: lineType,
        createOperationId: invoice.create!,
        updateOperationId: invoice.update!,
        createLineOperationId: invoice.line!,
        issueOperationId: item.issue!.operationId,
        voidOperationId: item.void!.operationId,
        customerRelationId: item.counterpartyRelationId,
        currencyFieldId: item.currencyFieldId,
        dateFieldId: item.documentDateFieldId!,
        nameFieldId: localField(document, 'name'),
        parentRelationId: item.lines!.relationId,
        amountFieldId: item.lines!.amountFieldId,
        lineNumberFieldId: localField(lineType, 'line_number'),
        wordsFieldId: words!,
        roleFieldId: posting!.counterRole?.lineRoleFieldId ?? null,
        taxCodeFieldId: tax?.lineTaxCodeFieldId ?? null,
        voidStateId: item.states.void,
      },
      stock: stock ?? null,
    },
  };
}

/** How a unit of this type leaves stock at its cost, and comes back: a line of
 * the record itself, by the owner's own "Take from stock" and "Put back". */
function stockOf(
  definition: unknown,
  report: LossReportDefinition,
  unitEntityId: string,
  back: Row,
  told: {
    readonly own: string;
    readonly unit: string;
    readonly missing: string[];
    readonly writes: (entityId: string, kind: string) => string | undefined;
    readonly localField: (entityId: string, suffix: string) => string | null;
  },
): LossReportBinding['stock'] | undefined {
  const { own, unit, missing, writes, localField } = told;
  const operations = rows(definition, 'operations');
  const move = operations.find(
    (op) =>
      op.operationId ===
      (booking(back)!.stock as { operationId?: string } | undefined)
        ?.operationId,
  );
  const roles = (move?.documentPosting as Row | undefined)?.roles as
    { item: string; location: string } | undefined;
  const items = linksTo(definition, unitEntityId, 'item');
  if (!roles && !items.length) return null;
  const places = linksTo(definition, unitEntityId, 'location');
  const itemLink = roles?.item ?? (items.length === 1 && items[0]!.relationId);
  const place =
    roles?.location ?? (places.length === 1 && places[0]!.relationId);
  if (!itemLink || !place) {
    missing.push(
      `${unit} links to an item, so it can be stock: it needs one link to the item and one to the place where it is kept, or its hand-over linked to stock.`,
    );
    return undefined;
  }
  const sentence = `${own} needs lines that take stock at cost and put it back (Customize, “Lines take stock”), with the place on each line, and no other field that every line must have.`;
  const fields = rows(definition, 'fields').filter(active);
  for (const { operationId, binding } of [
    ...lineStockBindings(definition),
  ].sort((a, b) => (a.operationId < b.operationId ? -1 : 1))) {
    const { host, slip } = binding;
    const block = (id: string) =>
      operations.find((op) => op.operationId === id)?.documentPosting as
        { costing?: string; header: { entity: string } } | undefined;
    const issue = block(slip.issueOperation);
    const returned = block(binding.return.returnOperation);
    const draftBack = operations.find(
      (op) =>
        active(op) &&
        op.lineStock === undefined &&
        target((op.effect as Row).capability) === LINE_STOCK_DRAFT_CAPABILITY &&
        rows(definition, 'queries').some(
          (q) =>
            q.queryId === target(op.readBack) &&
            target(q.sourceEntity) === returned?.header.entity,
        ),
    );
    const known = new Set([host.quantity, host.unit]);
    const required = fields.filter(
      (f) =>
        target(f.entity) === host.lineEntity &&
        f.presence === 'required' &&
        !known.has(String(f.fieldId)),
    );
    const text = required.filter((f) => typeOf(f).kind === 'textFieldType');
    const links = rows(definition, 'relations').filter(
      (r) =>
        active(r) &&
        r.required === true &&
        target(r.sourceEntity) === host.lineEntity &&
        ![host.lines, host.item, host.location.relation].includes(
          String(r.relationId),
        ),
    );
    const number = localField(host.lineEntity, 'line_number');
    const create = writes(host.lineEntity, 'createRecordEffect');
    const archive = writes(host.lineEntity, 'archiveRecordEffect');
    if (
      host.entity !== report.entityId ||
      host.location.on !== 'line' ||
      issue?.costing !== 'movingAverage' ||
      !returned ||
      !draftBack ||
      !create ||
      !archive ||
      links.length ||
      required.some((f) => !text.includes(f) && f.fieldId !== number)
    )
      continue;
    return {
      itemRelationId: String(itemLink),
      placeRelationId: String(place),
      moveOperationId: move ? String(move.operationId) : null,
      takeOperationId: operationId,
      issueOperationId: slip.issueOperation,
      draftBackOperationId: String(draftBack.operationId),
      backOperationId: binding.return.returnOperation,
      slipEntityId: issue.header.entity,
      backEntityId: returned.header.entity,
      lineEntityId: host.lineEntity,
      createLineOperationId: create,
      archiveLineOperationId: archive,
      parentRelationId: host.lines,
      lineItemRelationId: host.item,
      linePlaceRelationId: host.location.relation,
      quantityFieldId: host.quantity,
      unitFieldId: host.unit ?? null,
      lineNumberFieldId: number,
      textFieldIds: text.map((f) => String(f.fieldId)),
    };
  }
  missing.push(sentence);
  return undefined;
}

/** What rides the surface manifest: each report that still fits, resolved. One
 * that no longer fits says so on its page; it never stops another change. */
export const bindLossReports = (definition: unknown) =>
  lossReportsOf(definition).map((report) => {
    const fit = lossReportFit(definition, report);
    return 'binding' in fit
      ? { report, binding: fit.binding }
      : { report, missing: fit.missing };
  });
export type BoundLossReport = ReturnType<typeof bindLossReports>[number];

/** The reports of a pinned surface payload; empty when undeclared. */
export const lossReportsIn = (
  surfacePayload: unknown,
): readonly BoundLossReport[] =>
  (surfacePayload as { lossReports?: readonly BoundLossReport[] } | null)
    ?.lossReports ?? [];

/** A name in a report that nothing in the design answers to. */
export function lossReportProblem(
  definition: unknown,
): { readonly subject: string; readonly message: string } | null {
  const seen = new Set<string>();
  for (const report of lossReportsOf(definition)) {
    const key = `${report.entityId} ${report.slotId}`;
    if (seen.has(key))
      return {
        subject: report.entityId,
        message: 'A booked role has one “Report lost”.',
      };
    seen.add(key);
    if (
      !rows(definition, 'entities').some((e) => e.entityId === report.entityId)
    )
      return {
        subject: report.entityId,
        message: '“Report lost” names a record type that does not exist.',
      };
    if (
      report.roleKey !== undefined &&
      !rows(definition, 'staffRoles').some((r) => r.roleKey === report.roleKey)
    )
      return {
        subject: report.entityId,
        message: '“Report lost” names a staff role that does not exist.',
      };
  }
  return null;
}

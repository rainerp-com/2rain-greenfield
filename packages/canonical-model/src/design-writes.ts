import type { DocumentGenerationLineWords } from './document-generation-schema.js';
import type { CompiledLinkedStep } from './linked-step.js';
import { mergedSteps, stepsOfMove } from './merged-steps.js';
import { opensOf } from './opened-record.js';

/**
 * COST-FOLLOW-1: the one list of every way a design writes into a field: from
 * another field, or a value that stands in the design itself. Whoever asks
 * whether a field may tell another one (a cost, an agreed price), or what a
 * design fills a field with, asks this list and keeps none of its own.
 *
 * It has no exception. An invoice, a built-in record and an amount a customer is
 * charged are in it like any other; what is left out is the asker's to say, by
 * `on` and `charged`. It reads a design as it is authored, as a company had it
 * live once, and as a running release has it (`releaseDesign`): a part that one
 * of them does not have writes nothing there.
 *
 * Read apart, by those who ask: what a field starts from (`resolvedValues`) and
 * what is worked out from it (formulas, totals). Known to nobody: what a
 * company's own code writes; the design names what it reads and may write, not
 * which goes where. The test of this file gives the reason for every other
 * part of a design, step and kind of change that writes nothing here.
 */
interface Into {
  /** The field or link that is written. */
  readonly to: string;
  /** What writes it, for a refusal: the button “Make slip”. */
  readonly by: string;
  /** The record type it stands on, where the design names it: that of the
   * record, or of its line. */
  readonly on?: string;
  /** It is on a bill: what somebody is charged, and the words that say it. */
  readonly charged?: true;
}
export interface FieldCopy extends Into {
  /** The field or link it comes from, alone or with others. */
  readonly from: string;
}
export interface FixedWrite extends Into {
  /** The value in the design, or what the engine puts there by its word:
   * `{ kind: 'today' }`, `{ kind: 'record' }` for a link to what was pressed. */
  readonly value: unknown;
}
export type DesignWrite = FieldCopy | FixedWrite;

type Row = Readonly<Record<string, unknown>>;
const rows = (from: unknown, key: string): readonly Row[] => {
  const found = (from as Row | null | undefined)?.[key];
  return Array.isArray(found) ? (found as Row[]) : [];
};
const part = (from: unknown, key: string): Row =>
  ((from as Row | null | undefined)?.[key] ?? {}) as Row;
const text = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;
const active = (row: Row) => row.lifecycle !== 'retired';
const named = (what: string, label: unknown): string =>
  typeof label === 'string' ? `${what} “${label}”` : what;
const target = (value: unknown) =>
  text((value as Row | null | undefined)?.targetId);

/** The parts of a running release this list reads, as one design. */
export const releaseDesign = (projections: {
  readonly operation: { readonly payload: unknown };
  readonly surface: { readonly payload: unknown };
}): unknown => ({
  ...(projections.surface.payload as object),
  operations: rows(projections.operation.payload, 'operations'),
});

/** What one writer writes. A field or value the design leaves out is none. */
const writer = (
  found: DesignWrite[],
  by: string,
  more: { readonly on?: unknown; readonly charged?: boolean } = {},
) => {
  const rest = {
    by,
    ...(typeof more.on === 'string' ? { on: more.on } : {}),
    ...(more.charged ? { charged: true as const } : {}),
  };
  const copy = (to: unknown, ...from: readonly unknown[]) => {
    for (const one of from)
      if (typeof to === 'string' && typeof one === 'string')
        found.push({ to, from: one, ...rest });
  };
  return {
    copy,
    pairs: (map: readonly Row[]) =>
      map.forEach(({ from, to }) => copy(to, from)),
    value: (to: unknown, value: unknown) => {
      if (typeof to === 'string' && value !== undefined)
        found.push({ to, value, ...rest });
    },
  };
};
type Writer = ReturnType<typeof writer>;

/** Every field a price, a rate or a rule of a bill names. A formula's own
 * numbers and the keys of a table are no fields; an ID that is none is never
 * asked for. */
function fieldsIn(value: unknown): readonly string[] {
  if (Array.isArray(value)) return value.flatMap(fieldsIn);
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, one]) =>
    typeof one === 'string' && /fieldId$/iu.test(key) ? [one] : fieldsIn(one),
  );
}

/** The words of a bill's line: its own text, or what it links to is called. */
const wordsOf = (
  { copy }: Writer,
  words: DocumentGenerationLineWords | undefined,
) =>
  copy(
    words?.toFieldId,
    words?.ownFieldId,
    words?.link?.relationId,
    words?.link?.nameFieldId,
    words?.link?.codeFieldId,
  );

/** What the engine puts into a link or a text by itself. */
const RECORD = { kind: 'record' };
const WORDS = { kind: 'words' };

/** A button that makes a record, bills, credits or moves lines. */
function generated(def: unknown, one: Row, found: DesignWrite[]) {
  const made = part(one, 'target');
  const bill = text(made.documentEntityId);
  // One that collects is pressed on the bill itself.
  const on =
    bill ??
    text(made.entityId) ??
    (made.kind === 'collect' || made.kind === 'moveLines'
      ? text(one.sourceEntityId)
      : undefined);
  const billed = bill !== undefined || made.kind === 'collect';
  const to = writer(found, named('the button', one.label), {
    on,
    charged: billed,
  });
  to.pairs(rows(made, 'header'));
  for (const stamp of (made.stampFieldIds ?? []) as readonly string[])
    to.value(stamp, { kind: 'now' });
  to.value(made.backLinkRelationId, RECORD);
  to.value(made.draftNameFieldId, WORDS);
  to.value(made.describeFieldId, WORDS);
  const mark = part(made, 'mark');
  to.value(mark.fieldId, mark.optionId);
  // A record split off holds what both have alike, and what goes along.
  for (const same of [
    ...((made.sameIds ?? []) as readonly string[]),
    ...((made.copyIds ?? []) as readonly string[]),
  ])
    to.copy(same, same);
  const own = part(made, 'ownLine');
  to.pairs(rows(own, 'map'));
  const unit = part(own, 'unit');
  to.copy(unit.toFieldId, unit.baseUnitFieldId);

  const item = rows(def, 'openItems').find((o) => o.entityId === on);
  const amount = part(item, 'lines').amountFieldId;
  const currency = part(made, 'currency');
  to.copy(item?.currencyFieldId, currency.fieldId);
  to.value(item?.currencyFieldId, currency.code);
  to.copy(item?.counterpartyRelationId, made.counterpartyRelationId);
  const taxCode = rows(def, 'documentTaxes').find(
    (o) => o.entityId === on,
  )?.lineTaxCodeFieldId;
  const role = part(
    rows(def, 'openItemPostings').find((o) => o.openItemEntityId === on),
    'counterRole',
  ).lineRoleFieldId;
  const lines = part(made, 'lines');
  for (const line of [lines, ...rows(made, 'sources')]) {
    to.pairs(rows(line, 'map'));
    to.pairs(rows(line, 'copy'));
    to.value(line.backLinkRelationId, RECORD);
    const short = part(line, 'shortfall');
    to.copy(short.toFieldId, short.neededFieldId, short.haveFieldId);
    wordsOf(to, line.words as DocumentGenerationLineWords | undefined);
    if (!billed) continue;
    const share = part(line, 'share');
    const prices = [
      line.amountFieldId,
      line.priceFieldId,
      ...fieldsIn(line.price),
      ...fieldsIn(line.rate),
      ...fieldsIn(line.quantity),
      share.depositFieldId,
      ...fieldsIn(part(one, 'rules').difference),
      ...fieldsIn(part(one, 'rules').deposit),
    ];
    to.copy(amount, ...prices);
    // It says the quantity and the price, or the percent and the amount.
    to.copy(line.describeFieldId ?? share.describeFieldId, ...prices);
    const code = part(line, 'taxCode');
    to.copy(taxCode, code.fieldId);
    to.value(taxCode, code.code);
    const kind = part(line, 'role');
    to.copy(role, kind.fieldId);
    to.value(role, kind.roleId);
  }
}

/** The type the records of an operation have. */
const writtenBy = (def: unknown, operationId: unknown) =>
  target(
    part(
      rows(def, 'operations').find((one) => one.operationId === operationId),
      'effect',
    ).entity,
  );

/** One step of an action, the engine's own values of a new line included. */
function stepped(
  def: unknown,
  {
    operationId,
    setField,
    addLine,
  }: Pick<CompiledLinkedStep, 'operationId' | 'setField' | 'addLine'>,
  label: unknown,
  found: DesignWrite[],
) {
  if (!setField && !addLine) return;
  const to = writer(found, named('the step', label), {
    on: writtenBy(def, operationId),
  });
  if (setField) to.value(setField.fieldId, setField.value);
  to.value(addLine?.parentRelationId, RECORD);
  to.value(addLine?.numberFieldId, { kind: 'nextNumber' });
  for (const [id, value] of [
    ...Object.entries(addLine?.values ?? {}),
    ...Object.entries(addLine?.relations ?? {}),
  ])
    switch (value.kind) {
      case 'bookedField':
        to.copy(id, value.fieldId);
        break;
      case 'bookedLink':
      case 'placeItStands':
        to.copy(id, value.relationId);
        break;
      default:
        to.value(id, value);
    }
}

function operated(def: unknown, one: Row, found: DesignWrite[]) {
  const opens = opensOf(one);
  if (opens) {
    const to = writer(found, named('the step', one.label), {
      on: opens.entityId,
    });
    for (const link of opens.links ?? [])
      to.value(link.relationId, { kind: link.to });
    to.pairs(opens.header ?? []);
    to.pairs(opens.lines?.map ?? []);
  }
  const asked = part(part(one, 'booking').asks, 'record');
  const exchange = writer(found, named('the exchange', one.label), {
    on: asked.entityId,
  });
  exchange.pairs(rows(asked, 'header'));
  exchange.value(asked.ownerRelationId, RECORD);
  for (const booked of [asked.outRelationId, asked.backRelationId])
    exchange.value(booked, { kind: 'booked' });
  // The address a supplier sends the goods to.
  const direct = part(part(part(one, 'lineStock').host, 'orderedOn'), 'direct');
  writer(found, named('the step', one.label)).pairs(
    direct.address === undefined ? [] : [part(direct, 'address')],
  );
  // As a running release has them: its typed units, its fill, and the steps of
  // its action.
  typed(rows(part(one, 'inputContract'), 'quantityEntries'), found);
  if (one.lineFill) filled(part(one, 'lineFill'), one.label, found);
  const effect = one.effect as
    { readonly linkedSteps?: readonly CompiledLinkedStep[] } | undefined;
  for (const step of effect?.linkedSteps ?? [])
    stepped(def, step, one.label, found);
}

function filled(fill: Row, label: unknown, found: DesignWrite[]) {
  const to = writer(found, named('the fill', label), {
    on: fill.targetEntity,
  });
  const scale = part(fill, 'scale');
  for (const pair of rows(fill, 'map'))
    to.copy(
      pair.to,
      pair.from,
      ...(pair.scaled
        ? [scale.targetQuantityField, scale.sourceBatchField]
        : []),
    );
  to.pairs(rows(fill, 'amounts'));
}

/** What somebody typed in another unit, and its price for one of the own. */
function typed(entries: readonly Row[], found: DesignWrite[]) {
  for (const one of entries) {
    const to = writer(found, 'the unit it is typed in', { on: one.entityId });
    const price = part(one, 'price');
    to.copy(one.fieldId, one.enteredFieldId);
    to.copy(price.fieldId, price.enteredFieldId);
  }
}

/** What each input of a button on a page starts with; the person may change
 * it, and mostly does not. An engine's act asks for no field. */
function pressed(def: unknown, stands: Row, found: DesignWrite[]) {
  // A running release keeps the button beside the task it starts.
  const button = (stands.revision ?? stands) as Row;
  const starts = part(button, 'target');
  if (button.status !== 'active' || starts.kind === 'engineAction') return;
  const to = writer(found, named('the button', part(button, 'label').text), {
    on: writtenBy(def, starts.operationId),
  });
  for (const { binding, source } of rows(button, 'inputs')) {
    const { kind, fieldId, value } = (source ?? {}) as Row;
    if (kind === 'recordField') to.copy(binding, fieldId);
    if (kind === 'constant') to.value(binding, value);
  }
}

/** Every write of a design, each once, in an order of its own. */
export function designWrites(def: unknown): readonly DesignWrite[] {
  const found: DesignWrite[] = [];
  for (const field of rows(def, 'fields').filter(active))
    writer(found, named('the value a new record starts with in', field.label), {
      on: target(field.entity),
    }).value(field.fieldId, field.defaultValue);
  for (const one of rows(def, 'documentGenerations').filter(active))
    generated(def, one, found);
  for (const one of rows(def, 'operations').filter(active))
    operated(def, one, found);
  for (const one of rows(def, 'lineFills').filter(active))
    filled(one, one.label, found);
  for (const { billEntityId, copies } of rows(def, 'ownCompanyBills'))
    writer(found, 'the bill to an own company', {
      on: billEntityId,
      charged: true,
    }).pairs(copies as readonly Row[]);
  // The date of a record that follows another one goes along with it.
  for (const { date } of rows(def, 'recordFollowers'))
    writer(found, 'the record that follows').pairs(
      date === undefined ? [] : [date as Row],
    );
  typed(rows(def, 'quantityEntries'), found);
  // When a bill is due, by what its customer or its order says.
  for (const one of rows(def, 'openItems')) {
    const terms = part(one, 'dueTerms');
    const to = writer(found, 'when it is due', {
      on: one.entityId,
      charged: true,
    });
    for (const says of [part(terms, 'counterparty'), ...rows(terms, 'orders')])
      to.copy(one.dueDateFieldId, says.daysFieldId, says.endOfNextMonthFieldId);
  }
  // The steps of an action, those a company rule proposes included.
  const merged = mergedSteps(def);
  for (const machine of rows(merged, 'stateMachines').filter(active))
    for (const action of rows(machine, 'transitions'))
      for (const step of stepsOfMove(merged, action))
        stepped(def, step, action.label, found);
  for (const surface of rows(def, 'surfaces').filter(active)) {
    for (const button of rows(surface, 'popupActions'))
      pressed(def, button, found);
    // A record that is to be made for an order is due when that needs it.
    const { neededOn, due } = part(part(surface, 'list'), 'madePlan');
    writer(found, 'the plan of what to make').copy(due, neededOn);
  }
  return [...new Map(found.map((one) => [JSON.stringify(keyOf(one)), one]))]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, one]) => one);
}
const keyOf = (one: DesignWrite) => [
  one.to,
  'from' in one ? ['from', one.from] : ['value', one.value],
  one.by,
  one.on ?? null,
  one.charged ?? false,
];

/** The first question: which field is written from which other one. */
export const copiesFromFields = (def: unknown): readonly FieldCopy[] =>
  designWrites(def).filter((one): one is FieldCopy => 'from' in one);
/** The second: which field gets a value that stands in the design itself. */
export const fixedValues = (def: unknown): readonly FixedWrite[] =>
  designWrites(def).filter((one): one is FixedWrite => 'value' in one);

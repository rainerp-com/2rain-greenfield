import { taxedBy, taxFieldOf } from './document-tax-schema.js';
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
 * `on`, `charged` and `amounts`. It reads a design as it is authored, as a company had it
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
  /** It is on a bill: what somebody is charged, the words that say it, and
   * whatever else the same button copies onto that bill. */
  readonly charged?: true;
  /** An amount that a fill copies onto a line. Its approver was told who may
   * read it from then on, on a bill as anywhere. */
  readonly amounts?: true;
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
  readonly query: { readonly payload: unknown };
  readonly surface: { readonly payload: unknown };
}): unknown => ({
  ...(projections.surface.payload as object),
  queries: rows(projections.query.payload, 'queries'),
  operations: rows(projections.operation.payload, 'operations'),
});

/** What one writer writes. A field or value the design leaves out is none. */
const writer = (
  found: DesignWrite[],
  by: string,
  more: {
    readonly on?: unknown;
    readonly charged?: boolean;
    readonly amounts?: boolean;
  } = {},
) => {
  const rest = {
    by,
    ...(typeof more.on === 'string' ? { on: more.on } : {}),
    ...(more.charged ? { charged: true as const } : {}),
    ...(more.amounts ? { amounts: true as const } : {}),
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
const NEXT_NUMBER = { kind: 'nextNumber' };
const NOW = { kind: 'now' };
/** Its own count of what open orders still need. */
const PLANNED = { kind: 'planned' };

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
    to.value(stamp, NOW);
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
  const taxed = taxFieldOf(
    rows(def, 'documentTaxes').find((o) => o.entityId === on),
  );
  const role = part(
    rows(def, 'openItemPostings').find((o) => o.openItemEntityId === on),
    'counterRole',
  ).lineRoleFieldId;
  const lines = part(made, 'lines');
  for (const line of [
    lines,
    ...rows(made, 'moreLines'),
    ...rows(made, 'sources'),
  ]) {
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
    const says = line.describeFieldId ?? share.describeFieldId;
    to.copy(says, ...prices);
    // Beside it what it is for: of clocked time that is whose it was.
    to.value(says, WORDS);
    const code = (taxedBy(line) ?? {}) as Row;
    to.copy(taxed, code.fieldId);
    to.value(taxed, code.code);
    const kind = part(line, 'role');
    to.copy(role, kind.fieldId);
    to.value(role, kind.roleId);
  }
  // TIME-PRICE-1: a line worked out from the others says how much of what.
  for (const line of rows(part(one, 'rules'), 'workedOut')) {
    const from = [
      part(part(line, 'amount'), 'value').fieldId,
      ...rows(line, 'of').map(({ hoursFieldId }) => hoursFieldId),
    ];
    to.copy(amount, ...from);
    to.copy(line.describeFieldId, amount, ...from);
    to.value(line.describeFieldId, line.name);
    const code = (taxedBy(line) ?? {}) as Row;
    to.copy(taxed, code.fieldId);
    to.value(taxed, code.code);
    to.value(role, part(line, 'role').roleId);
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
  // A day of the pressed record goes into the one that is made (BILL-FIRST-1).
  if (setField?.value.kind === 'field')
    to.copy(setField.fieldId, setField.value.fieldId);
  else if (setField) to.value(setField.fieldId, setField.value);
  to.value(addLine?.parentRelationId, RECORD);
  to.value(addLine?.numberFieldId, NEXT_NUMBER);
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
  exchange.value(asked.dayFieldId, { kind: 'today' });
  exchange.value(asked.reasonFieldId, { kind: 'typed' });
  // A clock that starts makes the record it runs on, named by whose it is.
  const clock = part(one, 'timeClock');
  const starts = writer(found, named('the clock', one.label), {
    on: clock.entityId,
  });
  starts.value(part(clock, 'named').relationId, RECORD);
  starts.value(part(clock, 'named').textFieldId, WORDS);
  starts.value(part(clock, 'startsWithJob').nameFieldId, WORDS);
  // The address a supplier sends the goods to.
  const direct = part(part(part(one, 'lineStock').host, 'orderedOn'), 'direct');
  writer(found, named('the step', one.label)).pairs(
    direct.address === undefined ? [] : [part(direct, 'address')],
  );
  // SETS-1: the parts that a line which stands for a set makes: what its list
  // says, for one of it and for as many as the line sells.
  const host = part(part(one, 'lineStock'), 'host');
  if (host.sets !== undefined) {
    const sets = part(host, 'sets');
    const parts = writer(found, named('the set of', one.label));
    parts.value(host.lines, RECORD);
    parts.value(sets.of, RECORD);
    for (const { structure } of rows(def, 'operations').filter(active)) {
      const list = (structure ?? {}) as Row;
      parts.copy(host.item, list.item);
      parts.copy(sets.each, list.quantity, list.batch);
      parts.copy(host.quantity, list.quantity, list.batch);
    }
    parts.copy(host.quantity, sets.quantity);
  }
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
  const by = named('the fill', label);
  const on = fill.targetEntity;
  const to = writer(found, by, { on });
  const scale = part(fill, 'scale');
  for (const pair of rows(fill, 'map'))
    to.copy(
      pair.to,
      pair.from,
      ...(pair.scaled
        ? [scale.targetQuantityField, scale.sourceBatchField]
        : []),
    );
  writer(found, by, { on, amounts: true }).pairs(rows(fill, 'amounts'));
}

/** What somebody typed in another unit, and its price for one of the own. */
function typed(entries: readonly Row[], found: DesignWrite[]) {
  for (const one of entries) {
    const to = writer(found, 'the unit it is typed in', { on: one.entityId });
    const price = part(one, 'price');
    to.copy(one.fieldId, one.enteredFieldId);
    to.copy(price.fieldId, price.enteredFieldId);
    // The unit it was worked out in, and by which conversion.
    for (const id of [one.baseCodeId, ...Object.values(part(one, 'evidence'))])
      to.value(id, { kind: 'conversion' });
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

/** The type of the records a page or a list shows. */
const shownBy = (def: unknown, queryId: unknown) => {
  const query = rows(def, 'queries').find((one) => one.queryId === queryId);
  return target(query?.sourceEntity) ?? text(query?.sourceEntityId);
};

/** What the fields of a form start with, or are filled with when the record
 * beside them is chosen: a field of that record, one of the header, or the
 * price of a ranked table. */
function entered(fields: readonly Row[], to: Writer) {
  for (const one of fields) {
    const id = one.fieldId;
    const shown = part(one, 'presentation');
    for (const from of [
      part(one, 'defaultFrom'),
      shown.kind === 'derived' ? shown : {},
    ]) {
      to.copy(
        id,
        from.sourceFieldId,
        ...rows(part(from, 'sourceByHeader'), 'cases').map(
          (chosen) => chosen.sourceFieldId,
        ),
        from.headerFieldId,
      );
      const tiers = part(from, 'tiers');
      if (tiers.pick === 'table') to.value(id, { kind: 'table' });
      else to.copy(id, part(tiers, 'rows').valueFieldId);
    }
    if (shown.kind === 'choice') to.value(id, shown.defaultValue);
    const days = one.defaultDaysFromToday;
    if (days !== undefined) to.value(id, { kind: 'today', days });
    if (one.defaultNow) to.value(id, NOW);
  }
}

/** The form a document is entered in, with its lines, and the forms in it that
 * make the record a field is to name. */
function documentForm(def: unknown, surface: Row, found: DesignWrite[]) {
  const editor = part(surface, 'documentEditor');
  const by = named('the form', surface.label);
  const headed = rows(def, 'surfaces').find(
    (one) => one.surfaceId === editor.headerFormSurfaceId,
  );
  const header = writer(found, by, {
    on: shownBy(def, target(headed?.dataSource) ?? headed?.dataSourceQueryId),
  });
  const line = writer(found, by, { on: shownBy(def, editor.lineQueryId) });
  line.value(editor.parentRelationId, RECORD);
  line.value(editor.lineNumberFieldId, NEXT_NUMBER);
  for (const [to, fields, first] of [
    [header, 'headerFields', 'createValues'],
    [line, 'lineFields', 'lineCreateValues'],
  ] as const) {
    entered(rows(editor, fields), to);
    for (const { fieldId, value } of rows(editor, first)) {
      const { source, value: written } = value as Row;
      to.value(
        fieldId,
        source === 'literal'
          ? written
          : source === 'generated'
            ? NOW
            : { kind: source },
      );
    }
    for (const field of rows(editor, fields)) {
      const making = part(part(field, 'reference'), 'create');
      const made = writer(found, named('the form', making.label));
      entered(rows(making, 'fields'), made);
      for (const step of rows(making, 'steps')) {
        for (const { fieldId, value } of rows(step, 'fixed'))
          made.value(fieldId, value);
        for (const { relationId } of rows(step, 'relations'))
          made.value(relationId, RECORD);
      }
    }
  }
}

/** A task of a page: what each of its steps writes, straight from the record or
 * the row it is on, or by an input that starts from one of them. */
function tasked(def: unknown, surface: Row, found: DesignWrite[]) {
  const page = part(surface, 'composition');
  const columnOf = (at: Row) =>
    rows(
      rows(page, 'children').find((one) => one.datasetId === at.datasetId),
      'columns',
    ).find((one) => one.columnId === at.columnId)?.field;
  for (const task of rows(page, 'actions')) {
    const by = named('the task', task.label);
    const inputs = new Map(
      rows(task, 'inputs').map((one) => [one.inputId, one]),
    );
    for (const step of rows(task, 'steps')) {
      const to = writer(found, by, {
        on: writtenBy(def, target(step.operation)),
      });
      for (const { path, value } of rows(step, 'bindings')) {
        // An argument of a command has a plain name; a field its own ID.
        const id = text((path as readonly unknown[]).at(-1));
        if (!id?.includes(':')) continue;
        const from = value as Row;
        if (from.source === 'literal') to.value(id, from.value);
        else if (from.source === 'generated')
          to.value(id, { kind: from.value });
        else if (from.source !== 'input') {
          // `recordId` is the record itself, and what an engine says of it.
          if (text(from.field)?.includes(':')) to.copy(id, from.field);
          else to.value(id, { kind: from.source, field: from.field });
        } else {
          const input = inputs.get(from.inputId);
          const shown = part(input, 'presentation');
          const starts = part(input, 'defaultFrom');
          to.copy(
            id,
            starts.field,
            // The row names a record, and that field of it is read.
            target(starts.valueField),
            part(shown, 'defaultFrom').field,
            columnOf(part(shown, 'column')),
            columnOf(part(part(input, 'perRow'), 'fillFrom')),
            part(input, 'periodFrom').start,
            part(input, 'periodFrom').end,
          );
          to.value(id, shown.defaultValue);
        }
      }
    }
    // The two dates of the record that go along with its booking.
    for (const input of inputs.values()) {
      const dates = part(part(input, 'periodOf'), 'record');
      const to = writer(found, by);
      to.value(dates.start, { kind: 'booked' });
      to.value(dates.end, { kind: 'booked' });
    }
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
  // The reason of each amount that a price rule puts on a bill.
  for (const one of rows(def, 'billingPlans')) {
    const drafts = part(part(one, 'bindings'), 'drafts');
    writer(found, 'the price rule', {
      on: drafts.documentEntityId,
      charged: true,
    }).value(drafts.wordsFieldId, WORDS);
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
    documentForm(def, surface, found);
    tasked(def, surface, found);
    // A record that is to be made for an order is due when that needs it.
    const plan = part(part(surface, 'list'), 'madePlan');
    const to = writer(found, 'the plan of what to make');
    to.copy(plan.due, plan.neededOn);
    for (const id of [
      plan.makes,
      plan.quantity,
      plan.name,
      plan.due,
      plan.place,
      plan.partsList,
      plan.description,
      plan.unit,
    ])
      to.value(id, PLANNED);
    to.value(plan.lineNumber, NEXT_NUMBER);
    // Numbers kept by a button are worked out from the past, and the amount to
    // keep spare from how far they missed it (DEMAND-1).
    const kept = part(part(surface, 'list'), 'expected');
    const past = part(kept, 'past').amount;
    const keeps = writer(found, 'what is likely to come');
    for (const id of [kept.likely, kept.low, kept.high]) keeps.copy(id, past);
    for (const id of [kept.day, kept.until]) keeps.value(id, PLANNED);
    keeps.value(kept.madeBy, WORDS);
    for (const list of rows(def, 'surfaces').filter(active))
      keeps.copy(
        part(part(part(part(list, 'list'), 'ordersInto'), 'enough'), 'spare')
          .field,
        kept.likely,
        past,
      );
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
  one.amounts ?? false,
];

/** The first question: which field is written from which other one. */
export const copiesFromFields = (def: unknown): readonly FieldCopy[] =>
  designWrites(def).filter((one): one is FieldCopy => 'from' in one);
/** The second: which field gets a value that stands in the design itself. */
export const fixedValues = (def: unknown): readonly FixedWrite[] =>
  designWrites(def).filter((one): one is FixedWrite => 'value' in one);

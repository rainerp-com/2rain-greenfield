/**
 * PICK-2: “gather what can be billed onto a draft”, taken apart, as the button
 * (`documentGenerations`, `target.kind: 'collect'`) works today. Nothing runs from
 * here yet: tests alone reach it, and it ends at the same press as ever. What
 * stays with the engine are its moments and guards: one press at a time for a
 * bill and for a customer, the bill and each record as they were read, a record
 * on one bill at most (`consume_once`), a customer that is still there, the
 * amount that somebody said yes to, who may read what is told, and the words that
 * a person typed on a line, which outlive a line that says the same again.
 *
 * Two contracts say it (`act-behavior.ts`). The PRESS has the choices that a
 * button makes for each kind of record. A PIECE is the bill, or one kind: which
 * of its boxes are read, which it cannot do without, and what is filled in.
 * `gatherOnto` plans from what was read which lines will stand there, what each
 * record is marked with so that it is billed once, which lines are taken off, and
 * what is left out, and why. A test holds all of it against the rows.
 *
 * A day is a day of the calendar: the first and the last one count, and no time
 * zone moves it. Hours are counted between two moments, whatever the clock showed.
 *
 * What a button asks of a design stands in `config-blocks-flow.ts`. `notDescribed`
 * names what that says is open: the tax of a line, days to pay that differ, and a
 * copy that may be empty where the line of the bill cannot do without it.
 * No record type, field or trade is known here.
 */
import { createHash } from 'node:crypto';

import {
  BehaviorRefusal,
  completeAct,
  type ActContract,
  type ActValue,
  type BehaviorValues,
  type ChosenBehaviors,
} from './act-behavior.js';
import type { Box, Fill, Needed } from './config-contract.js';
import {
  BAND_TABLE_ROW_CAP,
  billableCents,
  collectSourceDigest,
  collectSupplyKey,
  DOCGEN_COLLECT_CAP,
  selectBand,
  selectRow,
  type DocumentGenerationBillableSource,
  type DocumentGenerationDeclaration,
  type DocumentGenerationLookup,
} from './document-generation.js';
import { lineWords } from './line-words.js';
import {
  derivedOperandIds,
  evaluateDerivedField,
  pathOperandKey,
  termHeaderReads,
} from './line-totals.js';
import type { DerivedTerm } from './line-totals-schema.js';
import { mustBeGiven } from './older-may-lack.js';
import {
  active,
  rows,
  stateFieldIdOf,
  target,
  type Json,
} from './record-fact.js';

/** What the button says in a sentence of its own, all under one code. */
const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
/** A price that is worked out has so many places before the one rounding. */
const PRICE_PLACES = 12;
/** Between two moments microseconds are counted, and hours are billed. */
const AN_HOUR = 3_600_000_000n;

/** The press: what its button chooses for each kind of record it gathers. */
export const PAPER_GATHER: ActContract = {
  act: 'paper.gather',
  label: 'Gather what can be billed onto a draft',
  values: {
    record:
      'a record of this customer, in this money and these days, that comes to more than nothing and is on no bill yet',
    line: 'a line that is taken off, because its record changed or went away',
  },
  always: [
    {
      id: 'core',
      label: 'Gathering',
      needs: [
        {
          value: 'record',
          refusal: SAID,
          neededWhen: [{ value: 'line', filled: false }],
        },
      ],
      shows: [
        {
          value: 'record',
          must: false,
          empty: 'lines are taken off, and none is written',
          usedBy: 'core',
        },
        {
          value: 'line',
          must: false,
          empty: 'every line stands as it was written',
          usedBy: 'core',
        },
      ],
      runs: ['sorts', 'takesOff', 'rounds', 'marks'],
    },
  ],
  choices: [
    {
      id: 'counted',
      label: 'How much of it is billed',
      width: 'recordType',
      answers: [
        { id: 'typed', label: 'a number that stands on it' },
        { id: 'workedOut', label: 'a number that is worked out on it' },
        {
          id: 'hours',
          label: 'the hours between two moments',
          runs: ['hours'],
        },
      ],
    },
    {
      id: 'priced',
      label: 'What one of it costs',
      width: 'recordType',
      answers: [
        { id: 'own', label: 'a price that stands on it' },
        {
          id: 'linked',
          label: 'the price of a record that it links to, as it is now',
          runs: ['ofLinked'],
        },
        {
          id: 'formula',
          label: 'what a formula comes to, at each press',
          runs: ['formula'],
        },
      ],
    },
    {
      id: 'rates',
      label: 'What the formula looks up',
      width: 'recordType',
      answers: [
        { id: 'none', label: 'nothing' },
        {
          id: 'row',
          label: 'the one row of a table that fits',
          runs: ['oneRow'],
        },
        {
          id: 'band',
          label: 'the row that begins at its number, or nearest below',
          runs: ['band'],
        },
        {
          id: 'both',
          label: 'one of each',
          runs: ['oneRow', 'band'],
        },
      ],
    },
    {
      id: 'bandBy',
      label: 'The number that a row begins at',
      width: 'recordType',
      answers: [
        { id: 'none', label: 'there is none' },
        { id: 'counted', label: 'how much of it is billed' },
        { id: 'another', label: 'another number of the record' },
      ],
    },
    {
      id: 'money',
      label: 'Which money it is in',
      width: 'recordType',
      answers: [
        { id: 'own', label: 'the one that stands on it' },
        { id: 'fixed', label: 'always the same' },
      ],
    },
    {
      id: 'account',
      label: 'The account of its line',
      width: 'recordType',
      answers: [
        { id: 'ofTheBill', label: 'the one of the bill' },
        { id: 'said', label: 'one that the button says', runs: ['says'] },
      ],
    },
    {
      id: 'words',
      label: 'What its line says',
      width: 'recordType',
      answers: [
        { id: 'none', label: 'nothing of its own' },
        { id: 'own', label: 'a text of the record', runs: ['words'] },
        {
          id: 'linked',
          label: 'the name and the code of a record that it links to',
          runs: ['words'],
        },
        {
          id: 'ownElseLinked',
          label: 'its text, and where it has none that name',
          runs: ['words'],
        },
      ],
    },
    {
      id: 'copies',
      label: 'What else goes onto its line',
      width: 'recordType',
      answers: [
        { id: 'none', label: 'nothing' },
        { id: 'some', label: 'a copy of some boxes', runs: ['copies'] },
      ],
    },
  ],
  programs: [
    ...['sorts', 'takesOff', 'rounds', 'marks', 'hours', 'ofLinked'],
    ...['formula', 'oneRow', 'band', 'says', 'words', 'copies'],
  ],
  impossible: [
    {
      when: { priced: ['own', 'linked'], rates: ['row', 'band', 'both'] },
      because: 'only a formula reads what is looked up (`price.lookups`)',
    },
    {
      when: { rates: ['none', 'row'], bandBy: ['counted', 'another'] },
      because: 'no row begins at a number',
    },
    {
      when: { rates: ['band', 'both'], bandBy: ['none'] },
      because: 'a row that begins at a number is chosen by one',
    },
  ],
};

/** One kind of record that the button gathers. */
export interface GatheredKind {
  readonly source: DocumentGenerationBillableSource;
  readonly chosen: ChosenBehaviors;
  /** What it needs, which of its boxes are read, and what is filled in. */
  readonly contract: ActContract;
  /** The row its stages are kept in. */
  readonly stageId: string;
  /** What fits by the number that it says, and not as it is written. */
  readonly isNumber: (fieldId: string) => boolean;
}
export interface Gathering {
  readonly label: string;
  /** The bill itself: what it has to say before anything is gathered. */
  readonly paper: {
    readonly entityId: string;
    readonly contract: ActContract;
    readonly stageId: string;
    readonly draft: string;
    readonly customer: string;
    readonly money: string;
    readonly first: string;
    readonly last: string;
  };
  readonly line: {
    readonly entityId: string;
    readonly parentId: string;
    readonly amountId: string;
    /** Where a line says its account; absent: all go to the one of the bill. */
    readonly accountId?: string;
    /** How long a text each of its boxes takes. */
    readonly longest: (fieldId: string) => number;
  };
  readonly kinds: readonly GatheredKind[];
}

const live = (design: unknown, section: string) =>
  rows(design, section).filter(active);
const textOf = (value: unknown) =>
  value === undefined || value === null || value === ''
    ? undefined
    : String(value);

function boxesOf(design: unknown) {
  const fields = new Map(
    live(design, 'fields').map((one) => [String(one.fieldId), one]),
  );
  const links = new Map(
    live(design, 'relations').map((one) => [String(one.relationId), one]),
  );
  const types = new Map(
    live(design, 'entities').map((one) => [String(one.entityId), one.label]),
  );
  const worked = new Set(
    live(design, 'derivedDecimals').map(({ fieldId }) => String(fieldId)),
  );
  return {
    typeOf: (entityId: string) => String(types.get(entityId) ?? entityId),
    from: (id: string) => target(links.get(id)?.sourceEntity),
    label: (id: string): string =>
      String(
        fields.get(id)?.label ??
          types.get(target(links.get(id)?.targetEntity)) ??
          id,
      ),
    /** A record cannot be saved without it, so it is never empty. */
    isNeverEmpty: (id: string) =>
      fields.get(id)?.presence === 'required' ||
      links.get(id)?.required === true,
    isAsked: (id: string) => mustBeGiven(fields.get(id) ?? links.get(id)),
    isNumber: (id: string) =>
      ['integerFieldType', 'exactDecimalFieldType'].includes(
        String((fields.get(id)?.fieldType as Json | undefined)?.kind),
      ),
    worked,
    longest: (id: string) =>
      Number((fields.get(id)?.fieldType as Json | undefined)?.maximumLength),
  };
}
type Boxes = ReturnType<typeof boxesOf>;

/** What is not said here of this button; null: nothing is left out. */
export function notDescribed(design: unknown, button: unknown): string | null {
  const { target: goal, sourceEntityId } =
    button as DocumentGenerationDeclaration;
  if (goal.kind !== 'collect') return goal.kind;
  const item = live(design, 'openItems').find(
    ({ entityId }) => entityId === sourceEntityId,
  );
  if (!item?.lines) return 'a paper that is no bill';
  if (item.dueTerms !== undefined) return 'days to pay that differ';
  if (
    goal.sources.some(({ taxCode }) => taxCode !== undefined) ||
    live(design, 'documentTaxes').some((one) =>
      [one.openItemEntityId, one.entityId].includes(sourceEntityId),
    )
  )
    return 'the tax of a line';
  // The press stops there without a sentence, and without a code of its own.
  const boxes = boxesOf(design);
  if (
    goal.sources.some(({ copy = [] }) =>
      copy.some(
        ({ from, to }) => boxes.isAsked(to) && !boxes.isNeverEmpty(from),
      ),
    )
  )
    return 'an empty copy that a line cannot do without';
  return null;
}

/** What the days of a bill are, once it has both and in their order. */
const DAYS = 'days';
const DRAFT = 'draft';
const PRICE = 'price';
const AMOUNT = 'amount';
const WORDS = 'words';
/** A value of the record that a link leads to. */
const itsOwn = (relationId: string, fieldId: string) =>
  `${relationId}, its ${fieldId}`;
const asItStands = (fieldId: string) => `${fieldId}, as it stands there`;
const rateOf = (at: number) => `rate ${String(at + 1)}`;

const keysOf = (lookup: DocumentGenerationLookup) =>
  (lookup.match ?? []).map(({ recordKey }) => recordKey);

/** One kind: the boxes of it that are read, each once, and what comes of them. */
function kindOf(
  boxes: Boxes,
  source: DocumentGenerationBillableSource,
): Pick<GatheredKind, 'source' | 'chosen' | 'contract'> {
  const { quantity, price, currency, words, copy = [] } = source;
  const formula = price.kind === 'calculated' ? price : undefined;
  const lookups = formula?.lookups ?? [];
  const bands = lookups.filter(({ band }) => band);
  const needs: Needed[] = [];
  const shows = new Map<string, Box>();
  const fills: Fill[] = [];
  const values: Record<string, ActValue> = {};
  const box = (value: string, empty: string) => {
    values[value] ??= boxes.label(value);
    // What is worked out has no box: it stands there, or it does not.
    if (boxes.worked.has(value)) {
      if (!fills.some((one) => one.value === value))
        fills.push({ value, with: asItStands(value), from: [], mayFail: true });
    } else if (!shows.has(value))
      shows.set(value, {
        value,
        must: boxes.isNeverEmpty(value),
        empty,
        usedBy: 'piece',
      });
  };
  const must = (value: string) => {
    box(value, 'nothing is gathered at all');
    if (!needs.some((one) => one.value === value))
      needs.push({ value, refusal: SAID });
  };
  const filled = (
    value: string,
    label: string,
    by: string,
    from: readonly string[],
    need: Partial<Needed> = {},
  ) => {
    values[value] = label;
    fills.push({ value, with: by, from, mayFail: true });
    needs.push({ value, refusal: SAID, ...need });
  };
  // `fenceKeys`: what it is found by. An empty one is on no bill, and is told.
  for (const id of [
    source.counterpartyRelationId,
    ...('fieldId' in currency ? [currency.fieldId] : []),
    source.earnedFieldId,
  ])
    box(id, 'it is on no bill, and the press says so');
  // `priceOf`: how much, then what each lookup goes by, then the price.
  const much =
    quantity.kind === 'field'
      ? [quantity.fieldId]
      : [quantity.startFieldId, quantity.endFieldId];
  much.forEach(must);
  lookups.forEach((lookup, at) => {
    const by = lookup.band && (lookup.band.measureFieldId ?? undefined);
    const keys = keysOf(lookup);
    keys.forEach(must);
    if (by) must(by);
    filled(
      rateOf(at),
      `the ${boxes.label(lookup.valueFieldId)} of the ${boxes.typeOf(lookup.tableEntityId)} that fits`,
      rateOf(at),
      [...keys, ...(lookup.band ? (by ? [by] : much) : [])],
    );
  });
  if (price.kind === 'field') must(price.fieldId);
  else if (price.kind === 'linked') {
    must(price.relationId);
    filled(
      itsOwn(price.relationId, price.fieldId),
      `the ${boxes.label(price.fieldId)} of its ${boxes.label(price.relationId)}`,
      'ofLinked',
      [price.relationId],
    );
  } else {
    const term = price.expression as DerivedTerm;
    const elsewhere = new Set([
      ...lookups.map(({ valueFieldId }) => valueFieldId),
      ...termHeaderReads(term).map(({ fieldId }) => fieldId),
    ]);
    const own = [
      ...[...derivedOperandIds(term)].filter((id) => !elsewhere.has(id)),
      ...termHeaderReads(term).map(({ relationId }) => relationId),
    ];
    for (const id of own) box(id, 'the formula comes to nothing at all');
    filled(PRICE, 'the price that the formula comes to', 'theFormula', [
      ...new Set([...own, ...lookups.map((_one, at) => rateOf(at))]),
    ]);
  }
  const costs =
    price.kind === 'field'
      ? price.fieldId
      : price.kind === 'linked'
        ? itsOwn(price.relationId, price.fieldId)
        : PRICE;
  // Less than nothing is credited, and not billed here.
  filled(AMOUNT, 'what it comes to', 'theAmount', [...much, costs], {
    atLeast: '0',
  });
  for (const { from } of copy) box(from, 'nothing is copied');
  if (words) {
    const from = [words.ownFieldId, words.link?.relationId].filter(
      (one) => one !== undefined,
    );
    for (const id of from) box(id, 'its line says something else, or nothing');
    values[WORDS] = 'what its line says';
    fills.push({ value: WORDS, with: 'theWords', from, mayFail: true });
    // Of what comes to nothing no line is written, and none has to say it.
    if (boxes.isAsked(words.toFieldId))
      needs.push({
        value: WORDS,
        refusal: SAID,
        neededWhen: [{ value: AMOUNT, above: '0' }],
      });
  }
  const label = `a ${boxes.typeOf(source.entityId)}`;
  return {
    source,
    chosen: {
      counted:
        quantity.kind === 'duration'
          ? 'hours'
          : boxes.worked.has(quantity.fieldId)
            ? 'workedOut'
            : 'typed',
      priced: price.kind === 'field' ? 'own' : formula ? 'formula' : 'linked',
      rates: !lookups.length
        ? 'none'
        : !bands.length
          ? 'row'
          : bands.length < lookups.length
            ? 'both'
            : 'band',
      bandBy: !bands.length
        ? 'none'
        : bands.some(({ band }) => band!.measureFieldId)
          ? 'another'
          : 'counted',
      money: 'fieldId' in currency ? 'own' : 'fixed',
      account: source.role ? 'said' : 'ofTheBill',
      words: !words
        ? 'none'
        : !words.link
          ? 'own'
          : words.ownFieldId
            ? 'ownElseLinked'
            : 'linked',
      copies: copy.length ? 'some' : 'none',
    },
    contract: {
      ...{ act: 'paper.gather/kind', label, values, choices: [] },
      always: [
        { id: 'piece', label, needs, shows: [...shows.values()], fills },
      ],
    },
  };
}

/** What a button that gathers chooses, and what it reads of bill and records. */
export function gatheringOf(design: unknown, button: unknown): Gathering {
  const {
    label,
    target: goal,
    sourceEntityId,
  } = button as DocumentGenerationDeclaration;
  const more = notDescribed(design, button);
  if (goal.kind !== 'collect' || more !== null)
    throw new TypeError(`“${label}” is not described: ${String(more)}`);
  const boxes = boxesOf(design);
  const item = live(design, 'openItems').find(
    ({ entityId }) => entityId === sourceEntityId,
  )!;
  const into = item.lines as { relationId: string; amountFieldId: string };
  const posting = live(design, 'openItemPostings').find(
    (one) => one.openItemEntityId === sourceEntityId,
  )?.counterRole as { lineRoleFieldId?: string } | undefined;
  const machines = new Map(
    live(design, 'stateMachines').map((one) => [
      target(one.entity),
      stateFieldIdOf(one),
    ]),
  );
  const said = {
    customer: String(item.counterpartyRelationId),
    money: String(item.currencyFieldId),
    first: goal.periodFromFieldId,
    last: goal.periodToFieldId,
  };
  const asked = Object.values(said);
  return {
    label,
    paper: {
      entityId: sourceEntityId,
      stageId: String(machines.get(sourceEntityId)),
      draft: String((item.states as Json).draft),
      ...said,
      contract: {
        ...{ act: 'paper.gather/bill', label: `“${label}”`, choices: [] },
        values: {
          [DRAFT]: 'the bill, as long as it is a draft',
          ...Object.fromEntries(asked.map((id) => [id, boxes.label(id)])),
          [DAYS]: 'its days, the first one on or before the last one',
        },
        always: [
          {
            id: 'piece',
            label: `“${label}”`,
            needs: [DRAFT, ...asked, DAYS].map((value) => ({
              value,
              refusal: SAID,
            })),
            shows: asked.map((value) => ({
              value,
              must: boxes.isNeverEmpty(value),
            })),
            fills: [
              { value: DRAFT, with: 'theDraft', from: [], mayFail: true },
              {
                value: DAYS,
                with: 'theDays',
                from: [said.first, said.last],
                mayFail: true,
              },
            ],
          },
        ],
      },
    },
    line: {
      entityId: boxes.from(into.relationId),
      parentId: into.relationId,
      amountId: into.amountFieldId,
      ...(posting?.lineRoleFieldId
        ? { accountId: posting.lineRoleFieldId }
        : {}),
      longest: boxes.longest,
    },
    kinds: goal.sources.map((source) => ({
      ...kindOf(boxes, source),
      stageId: String(machines.get(source.entityId)),
      isNumber: boxes.isNumber,
    })),
  };
}

// ------------------------------------------------------------- at the press

/** A record as it was read: what is in its boxes, by field or link. */
export interface FoundRecord {
  readonly recordId: string;
  /** Absent: it is there for every company. */
  readonly company?: string;
  readonly revision: string;
  readonly archived: boolean;
  readonly values: BehaviorValues;
}
/** A line that holds a record: it was billed by it, and is not released. */
export interface Held {
  readonly lineId: string;
  readonly paperId: string;
  readonly company: string;
  readonly recordId: string;
  /** The record, as it stood when the line was written. */
  readonly revision: string;
  readonly digest: string;
  readonly issued: boolean;
  /** The bill is there, and a draft. */
  readonly onDraft: boolean;
  /** The line is there. */
  readonly there: boolean;
  /** And nobody changed what it bills. */
  readonly asWritten: boolean;
}
/** What the act has to know; each is read once, as the person who presses. */
export interface ReadForGathering {
  readonly paper: FoundRecord;
  /** Of a type, every record that there is. */
  readonly recordsOf: (entityId: string) => Promise<readonly FoundRecord[]>;
  readonly heldOf: (entityId: string) => Promise<readonly Held[]>;
  /** The record that a link leads to. */
  readonly linked: (
    relationId: string,
    recordId: string,
  ) => Promise<FoundRecord>;
}
/** What the record is marked with, so that it is on one bill at most and its
 * bill is not issued when it is another one by then. */
export interface GatherMark {
  readonly supplyKey: string;
  readonly company: string;
  readonly customer: string;
  readonly money: string;
  readonly revision: string;
  readonly earned: string;
  readonly once: true;
  /** The stages it may stand in when the bill is issued. */
  readonly holds: { readonly fieldId: string; readonly states: string[] };
  /** What may not change until then, with what it is now. */
  readonly kept: readonly { readonly key: string; readonly value: string }[];
  readonly digest: string;
}
export interface GatheredLine {
  readonly entityId: string;
  readonly recordId: string;
  /** The line of the bill, by its fields; its amount is written in cents. */
  readonly values: Readonly<Record<string, string>>;
  readonly mark: GatherMark;
}
/** Why a record stays off this bill. The first six are not told. */
export type LeftOutWhy =
  | 'archived'
  | 'anotherCompany'
  | 'anotherStage'
  | 'anotherCustomer'
  | 'anotherMoney'
  | 'anotherDay'
  | 'billed'
  | 'onAnotherDraft'
  | 'noCustomer'
  | 'noDay'
  | 'noMoney'
  | 'comesToNothing';
export interface Gathered {
  readonly lines: readonly GatheredLine[];
  /** The lines that go, on this bill or on one that was put away. */
  readonly takenOff: readonly string[];
  readonly stays: readonly string[];
  readonly leftOut: readonly {
    readonly entityId: string;
    readonly recordId: string;
    readonly why: LeftOutWhy;
  }[];
  /** While one of them stands no line is written; what goes, goes. */
  readonly refused: readonly {
    readonly recordId: string;
    readonly value: string;
  }[];
}

/** A written number, so many times, exactly. */
function times(value: string, factor: bigint): string {
  const [front, back = ''] = value.replace('-', '').split('.');
  const digits = String(BigInt(front! + back) * factor).padStart(
    back.length + 1,
    '0',
  );
  const at = digits.length - back.length;
  return `${value.startsWith('-') ? '-' : ''}${digits.slice(0, at)}${back ? `.${digits.slice(at)}` : ''}`;
}
const inCents = (cents: bigint) => {
  const digits = String(cents < 0n ? -cents : cents).padStart(3, '0');
  return `${cents < 0n ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
};
/** A moment as a page shows it, as a count of microseconds: what the clock there
 * showed has no say. */
function microsecondsOf(moment: unknown): bigint | undefined {
  const instant =
    typeof moment === 'object' && moment !== null && 'instant' in moment
      ? moment.instant
      : moment;
  return textOf(instant) === undefined
    ? undefined
    : BigInt(Date.parse(String(instant))) * 1000n;
}

/** What one record comes to, or the first thing that it cannot do without. */
async function priced(
  { source, contract, isNumber }: GatheredKind,
  record: FoundRecord,
  company: string,
  longest: (fieldId: string) => number,
  read: Pick<ReadForGathering, 'linked' | 'recordsOf'>,
): Promise<{
  readonly cents?: bigint;
  readonly words?: string;
  readonly refused?: BehaviorRefusal;
}> {
  const { quantity, price, words } = source;
  const own = (id: string) => textOf(record.values[id]);
  const linked = async (relationId: string, fieldId: string) => {
    const to = own(relationId);
    if (to === undefined) return undefined;
    const found = await read.linked(relationId, to);
    return found.archived ? undefined : textOf(found.values[fieldId]);
  };
  const hours = quantity.kind === 'duration';
  const much = () => {
    if (!hours) return own(quantity.fieldId);
    const [from, to] = [quantity.startFieldId, quantity.endFieldId].map((id) =>
      microsecondsOf(record.values[id]),
    );
    return from === undefined || to === undefined
      ? undefined
      : String(to - from);
  };
  const lookedUp = async (lookup: DocumentGenerationLookup) => {
    const keys = keysOf(lookup).map((id) => own(id) ?? null);
    const by = lookup.band?.measureFieldId;
    const at = by ? own(by) : much();
    if (keys.includes(null) || at === undefined) return undefined;
    const table = (await read.recordsOf(lookup.tableEntityId)).filter(
      (row) =>
        !row.archived && (row.company === undefined || row.company === company),
    );
    if (table.length > BAND_TABLE_ROW_CAP)
      throw new BehaviorRefusal(SAID, PRICE, 'The rate table is too long.');
    const cells = table.map(({ values }) => {
      const from = lookup.band && textOf(values[lookup.band.fromFieldId]);
      return {
        // The table says hours where microseconds are counted.
        from:
          from === undefined
            ? null
            : hours && !by
              ? times(from, AN_HOUR)
              : from,
        price: textOf(values[lookup.valueFieldId]) ?? null,
        keys: (lookup.match ?? []).map(
          ({ tableKey }) => textOf(values[tableKey]) ?? null,
        ),
      };
    });
    const numbers = (lookup.match ?? []).map(({ tableKey }) =>
      isNumber(tableKey),
    );
    const found = lookup.band
      ? selectBand(cells, keys, numbers, at)
      : selectRow(cells, keys, numbers);
    return found.kind === 'price' ? found.price : undefined;
  };
  const costs =
    price.kind === 'field'
      ? price.fieldId
      : price.kind === 'linked'
        ? itsOwn(price.relationId, price.fieldId)
        : PRICE;
  const lookups = (price.kind === 'calculated' && price.lookups) || [];
  const { shows = [], fills = [] } = contract.always[0]!;
  const given = Object.fromEntries(
    shows.map(({ value }) => [value, record.values[value]]),
  );
  try {
    const values = await completeAct(contract, {}, given, {
      ...Object.fromEntries(
        fills.map(({ value }) => [
          asItStands(value),
          () => record.values[value],
        ]),
      ),
      ...Object.fromEntries(
        lookups.map((one, at) => [rateOf(at), () => lookedUp(one)]),
      ),
      ofLinked: () =>
        price.kind === 'linked'
          ? linked(price.relationId, price.fieldId)
          : undefined,
      theFormula: async (sofar) => {
        if (price.kind !== 'calculated') return undefined;
        const term = price.expression as DerivedTerm;
        const reads = termHeaderReads(term);
        const operands: Record<string, string | null> = {};
        for (const id of derivedOperandIds(term))
          operands[id] = own(id) ?? null;
        for (const { relationId, fieldId } of reads)
          operands[pathOperandKey(relationId, fieldId)] =
            (await linked(relationId, fieldId)) ?? null;
        lookups.forEach(({ valueFieldId }, at) => {
          operands[valueFieldId] = textOf(sofar[rateOf(at)]) ?? null;
        });
        const made = evaluateDerivedField(
          { expression: term, precision: 38, scale: PRICE_PLACES },
          operands,
        );
        return made.kind === 'value' ? String(made.value) : undefined;
      },
      theAmount: (sofar) => {
        const [count, cost] = [much(), textOf(sofar[costs])];
        if (count === undefined || cost === undefined) return undefined;
        const cents = billableCents(count, cost, hours ? AN_HOUR : 1n);
        return cents === undefined ? undefined : inCents(cents);
      },
      theWords: async () =>
        words &&
        lineWords(
          {
            own: words.ownFieldId && own(words.ownFieldId),
            ...(words.link && {
              name: await linked(words.link.relationId, words.link.nameFieldId),
              code:
                words.link.codeFieldId &&
                (await linked(words.link.relationId, words.link.codeFieldId)),
            }),
          },
          longest(words.toFieldId),
        ),
    });
    const say = textOf(values[WORDS]);
    return {
      cents: BigInt(String(values[AMOUNT]).replace('.', '')),
      ...(say === undefined ? {} : { words: say }),
    };
  } catch (error) {
    if (error instanceof BehaviorRefusal) return { refused: error };
    throw error;
  }
}

/** Why a record is none of this bill, whatever else is billed; or nothing. */
function notOfThisBill(
  { source, stageId }: GatheredKind,
  record: FoundRecord,
  bill: Readonly<
    Record<'company' | 'customer' | 'money' | 'first' | 'last', string>
  >,
): LeftOutWhy | undefined {
  const own = (id: string) => textOf(record.values[id]);
  const { currency } = source;
  const customer = own(source.counterpartyRelationId);
  const money = 'code' in currency ? currency.code : own(currency.fieldId);
  const day = own(source.earnedFieldId);
  if (record.archived) return 'archived';
  if (record.company !== bill.company) return 'anotherCompany';
  if (!source.billableStateIds.includes(String(record.values[stageId])))
    return 'anotherStage';
  if (customer === undefined) return 'noCustomer';
  if (customer !== bill.customer) return 'anotherCustomer';
  if (day === undefined) return 'noDay';
  if (money === undefined) return 'noMoney';
  if (money !== bill.money) return 'anotherMoney';
  return day < bill.first || day > bill.last ? 'anotherDay' : undefined;
}

/** Everything that the press writes, worked out from what was read, or the first
 * thing that stops it, by its name, before anything is written. */
export async function gatherOnto(
  gathering: Gathering,
  read: ReadForGathering,
): Promise<Gathered> {
  const { paper, line } = gathering;
  const company = read.paper.company!;
  const says = await completeAct(
    paper.contract,
    {},
    Object.fromEntries(
      [paper.customer, paper.money, paper.first, paper.last].map((id) => [
        id,
        read.paper.values[id],
      ]),
    ),
    {
      theDraft: () =>
        read.paper.values[paper.stageId] === paper.draft && !read.paper.archived
          ? paper.draft
          : undefined,
      theDays: (sofar) => {
        const [from, to] = [sofar[paper.first], sofar[paper.last]].map(textOf);
        return from !== undefined && to !== undefined && from <= to
          ? `${from} to ${to}`
          : undefined;
      },
    },
  );
  const bill = {
    company,
    customer: String(says[paper.customer]),
    money: String(says[paper.money]),
    first: String(says[paper.first]),
    last: String(says[paper.last]),
  };
  const [lines, takenOff, stays, leftOut, refused] = [
    [] as GatheredLine[],
    [] as string[],
    [] as string[],
    [] as Gathered['leftOut'][number][],
    [] as Gathered['refused'][number][],
  ];
  let chosen = gathering.kinds[0]!.chosen;
  let open = 0;
  for (const kind of gathering.kinds) {
    const { source } = kind;
    const { entityId, currency } = source;
    const records = await read.recordsOf(entityId);
    const held = new Map<string, Held>();
    /** Records on another draft, or on an issued bill. */
    const elsewhere = new Map<string, LeftOutWhy>();
    for (const one of await read.heldOf(entityId)) {
      if (one.company !== company) continue;
      if (one.issued) elsewhere.set(one.recordId, 'billed');
      else if (one.paperId === read.paper.recordId) held.set(one.recordId, one);
      else if (one.onDraft && one.there)
        elsewhere.set(one.recordId, 'onAnotherDraft');
      // A draft that was put away gives back what it held, whoever it is of.
      else takenOff.push(one.lineId);
    }
    for (const record of records) {
      const { recordId } = record;
      const mine = held.get(recordId);
      held.delete(recordId);
      const why = notOfThisBill(kind, record, bill);
      const other = elsewhere.get(recordId);
      if (why ?? other) {
        if (mine) takenOff.push(mine.lineId);
        leftOut.push({ entityId, recordId, why: (why ?? other)! });
        continue;
      }
      const found = await priced(kind, record, company, line.longest, read);
      const digest =
        found.cents === undefined
          ? 'refused'
          : createHash('sha256')
              .update(`${collectSourceDigest(source)}\n${String(found.cents)}`)
              .digest('hex');
      if (
        mine?.there &&
        mine.asWritten &&
        mine.revision === record.revision &&
        mine.digest === digest
      ) {
        stays.push(mine.lineId);
        continue;
      }
      if (mine) takenOff.push(mine.lineId);
      open += 1;
      if (found.refused) {
        refused.push({ recordId, value: found.refused.value });
        continue;
      }
      if (found.cents === 0n) {
        leftOut.push({ entityId, recordId, why: 'comesToNothing' });
        continue;
      }
      const own = (id: string) => textOf(record.values[id]);
      const values: Record<string, string> = {
        [line.parentId]: read.paper.recordId,
        [line.amountId]: inCents(found.cents!),
        ...(line.accountId && source.role
          ? { [line.accountId]: source.role.roleId }
          : {}),
      };
      for (const { from, to } of source.copy ?? []) {
        const value = own(from);
        if (value !== undefined) values[to] = value;
      }
      if (source.words && found.words !== undefined)
        values[source.words.toFieldId] = found.words;
      chosen = kind.chosen;
      lines.push({
        entityId,
        recordId,
        values,
        mark: {
          supplyKey: collectSupplyKey(entityId, recordId),
          ...{ company, customer: bill.customer, money: bill.money },
          ...{ revision: record.revision, once: true, digest },
          earned: own(source.earnedFieldId)!,
          holds: {
            fieldId: kind.stageId,
            states: [...source.billableStateIds],
          },
          kept: [
            { key: source.counterpartyRelationId, value: bill.customer },
            ...('fieldId' in currency
              ? [{ key: currency.fieldId, value: bill.money }]
              : []),
            { key: '$company', value: company },
            { key: source.earnedFieldId, value: own(source.earnedFieldId)! },
          ],
        },
      });
    }
    // Its record is nowhere any more.
    for (const { lineId } of held.values()) takenOff.push(lineId);
  }
  if (open > DOCGEN_COLLECT_CAP)
    throw new BehaviorRefusal(
      SAID,
      'record',
      `At most ${String(DOCGEN_COLLECT_CAP)} records are gathered at once.`,
    );
  const [first] = refused;
  if (first && !takenOff.length)
    throw new BehaviorRefusal(SAID, first.value, 'A record cannot be billed.');
  const made = first ? [] : lines;
  await completeAct(
    PAPER_GATHER,
    chosen,
    { record: made[0]?.recordId, line: takenOff[0] },
    {},
  );
  return { lines: made, takenOff, stays, leftOut, refused };
}

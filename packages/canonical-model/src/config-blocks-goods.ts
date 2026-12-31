/**
 * SAY-1: what the stock engine states of goods that come in on a record with
 * lines and go back out of it (`operations.documentPosting`, `effect:
 * 'receive'` and `'sendBack'`), as it works today.
 * Every need stands in its code; the place is beside it. `D` is
 * `packages/postgres-provider/src/document-stock.ts` (`readDocumentStock`), `K`
 * `inventory-posting-service.ts` beside it.
 *
 * What is stated was pressed on PostgreSQL (`config-papers.proof.ts`), in a
 * company whose stock is not in its books. One whose stock is booked is “not
 * known”: costs, accounts and orders are asked for there that nobody pressed.
 */
import type { ActContract } from './act-behavior.js';
import { keptTo } from './config-blocks-bills.js';
import {
  CALENDAR,
  OWN,
  registerConfigBlock,
  type Act,
  type Inside,
  type Need,
  type Statement,
  type Want,
  type Where,
} from './config-contract.js';
import { active, rows, target, type Json } from './record-fact.js';
import costInputs from './stock-cost-inputs.json' with { type: 'json' };
import { STOCK_TRACKING_SETTING } from './stock-tracking.js';

const live = (design: unknown, section: string) =>
  rows(design, section).filter(active);
const linkOf = (design: unknown, id: unknown) =>
  live(design, 'relations').find(({ relationId }) => relationId === id);
const labelOf = (design: unknown, entityId: string) =>
  String(
    live(design, 'entities').find((one) => one.entityId === entityId)?.label ??
      entityId,
  );
const nameOf = (design: unknown, id: string) =>
  `“${String(
    live(design, 'fields').find(({ fieldId }) => fieldId === id)?.label ??
      labelOf(design, target(linkOf(design, id)?.targetEntity)),
  )}”`;

/** Whether the stock of a company is in its books (`stock_accounting_companies`). */
export const STOCK_SETTING = 'stockInBooks';
export const STOCK_OUTSIDE = 'no';
/** An act that was pressed only where the stock is outside the books: there it
 * is known, and in a company that books it “not known”. */
export const STOCK_CHOICE: ActContract['choices'][number] = {
  id: 'stock',
  label:
    'Is the stock of the company in its books (“Choose the accounts of stock”)?',
  width: 'company',
  setting: STOCK_SETTING,
  answers: [
    { id: STOCK_OUTSIDE, label: 'No: only its quantity is kept' },
    // A program that no list of its engine names is “not checked”.
    {
      id: 'yes',
      label: 'Yes: its worth is booked too',
      runs: ['the books of the stock'],
    },
  ],
};
/** Whether the company has turned on lot and serial numbers. Both answers are
 * known; what they mean is said by a need (`numbersOn`). */
export const NUMBERS_SETTING = 'trackNumbers';
const NUMBERS_CHOICE: ActContract['choices'][number] = {
  id: 'numbers',
  label: `Has the company turned on “${STOCK_TRACKING_SETTING.label}”?`,
  width: 'company',
  setting: NUMBERS_SETTING,
  answers: [
    { id: 'no', label: 'No: no goods with such a number move there' },
    { id: 'yes', label: 'Yes' },
  ],
};
/** `numbered`: a number can stand on what it moves. */
const insideOf = (numbered: boolean): Inside => ({
  contract: {
    ...{ act: 'inventory.receive', label: 'Receive stock', values: {} },
    ...{ always: [], choices: [STOCK_CHOICE] },
    ...(numbered ? { choices: [STOCK_CHOICE, NUMBERS_CHOICE] } : {}),
  },
  answers: [{ chosen: {} }],
});
const FAMILIES = Object.values(costInputs.sources).map(({ family }) => family);
/** What says what goods cost (`costReads`): whoever moves goods at a cost has to
 * be able to read all of it. The tick “without seeing the cost” stands in only
 * where goods go out (K:4094). */
function costsOf(design: unknown, { costing }: Json): readonly string[] {
  if (!['actual', 'movingAverage'].includes(String(costing))) return [];
  const types = live(design, 'entities').map(({ entityId }) =>
    String(entityId),
  );
  const ours = (family: string) =>
    types.filter((one) => one.endsWith(`:entity.${family}`));
  const { family: moved } = costInputs.sources.movements;
  const builtIn = FAMILIES.filter((one) => one !== moved).flatMap(ours);
  return [
    ...ours(moved),
    ...(builtIn.length
      ? builtIn
      : live(design, 'operations').flatMap(({ documentPosting }) => {
          const one = documentPosting as Json | undefined;
          return one?.effect === 'receive' && one.costing === 'actual'
            ? [
                String((one.header as Json).entity),
                target(
                  linkOf(design, (one.lines as Json).relation)?.sourceEntity,
                ),
              ]
            : [];
        })),
  ];
}

/** What a line says, and what the record says, as it was pressed. */
const ROLES = [
  ...['effectiveAt', 'quantity', 'unit', 'item', 'location', 'costObject'],
  ...['trackingNumber', 'unitCost', 'currency'],
];
const PARTS = [
  ...['bindingVersion', 'engine', 'header', 'lines', 'state', 'roles'],
  ...['options', 'effect', 'costing'],
];
const keysOf = (one: unknown) => Reflect.ownKeys(one as object).map(String);
/** Why this act is not stated; null: it is, and nothing is left out. */
const BACK_PARTS = [...PARTS, 'receiveOperation'];
const BACK_LINES = ['entity', 'relation', 'originalLine', 'quantity'];
/** What received these goods. */
const beforeOf = (design: unknown, posting: Json): Json | undefined =>
  live(design, 'operations').find(
    ({ operationId }) => operationId === posting.receiveOperation,
  )?.documentPosting as Json | undefined;
function gapOf(design: unknown, posting: Json): string | null {
  if (posting.effect === 'sendBack') {
    const before = beforeOf(design, posting);
    return (
      keysOf(posting).find((key) => !BACK_PARTS.includes(key)) ??
      keysOf(posting.lines).find((key) => !BACK_LINES.includes(key)) ??
      (before ? gapOf(design, before) : 'original')
    );
  }
  if (posting.effect !== 'receive') return String(posting.effect);
  return (
    keysOf(posting).find((key) => !PARTS.includes(key)) ??
    keysOf(posting.roles).find((key) => !ROLES.includes(key)) ??
    keysOf(posting.options)[0] ??
    null
  );
}

type Ask = (
  refusal: string,
  says: string,
  want: Want,
  cure: string,
  where?: Where,
) => void;
/** K:6585. A ware is shared: another company may follow it by a number. */
const numbersOn = (ask: Ask) =>
  ask(
    'INVENTORY_TRACKING_SWITCH_OFF',
    `goods with a lot or serial number move only where the company has turned on “${STOCK_TRACKING_SETTING.label}”`,
    { kind: 'limit', values: [] },
    `Let the owner turn on “${STOCK_TRACKING_SETTING.label}” for that company.`,
  );
/** The moment that goods moved, whichever way. */
function onDay(design: unknown, when: string, ask: Ask): void {
  // K:7014, `enforceForwardDate`, `enforceBackdate`, `enforcePeriodLock`. The
  // first is refused under no code of its own.
  ask(
    'Company calendar unavailable',
    'the day it came in is told by the business calendar of the company',
    { kind: 'filled', value: CALENDAR.id },
    'Have the business calendar of the company set up before anybody works there.',
  );
  for (const [refusal, says, cure] of [
    [
      'INVENTORY_FORWARD_DATE_REFUSED',
      'may not be on a day to come',
      'Type today, or a day before.',
    ],
    [
      'INVENTORY_BACKDATE_LIMIT_EXCEEDED',
      'may not be further back than the company allows',
      'Type a later day.',
    ],
    [
      'INVENTORY_PERIOD_CLOSED',
      'may not be in a month that is closed for stock',
      'Type a day after it.',
    ],
  ] as const)
    ask(
      refusal,
      `${nameOf(design, when)} ${says}`,
      keptTo(design, [when], { kind: 'limit', values: [when] }),
      cure,
    );
}
/** Goods that go back out of an arrival (`chooseReturnLines`). Without a line of
 * its own it is all that is left. */
function goodsBack(design: unknown, op: Json, posting: Json): StatedGoods {
  const { effectiveAt, originalReceipt } = posting.roles as Readonly<
    Record<string, string>
  >;
  const state = posting.state as Json;
  const lines = posting.lines as Readonly<Record<string, string>>;
  const before = beforeOf(design, posting)!;
  const original = nameOf(design, originalReceipt!);
  const here: Where = {
    at: 'here',
    relationId: lines.relation!,
    none: 'meets',
  };
  const needs: Need[] = [];
  const ask: Ask = (refusal, says, want, cure, where = OWN) =>
    needs.push({
      ...{ block: 'goods that come in', says, where, want, cure, refusal },
      otherwise: 'refuse',
    });
  for (const value of [effectiveAt!, originalReceipt!])
    ask(
      'INVENTORY_DOCUMENT_UNAVAILABLE',
      `${nameOf(design, value)} has to be filled in`,
      { kind: 'filled', value },
      `Make ${nameOf(design, value)} a must.`,
    );
  ask(
    'INVENTORY_DOCUMENT_UNAVAILABLE',
    `the goods of ${original} have to have moved`,
    { kind: 'stage', stateIds: [String((before.state as Json).to)] },
    'Let them be received first.',
    { at: 'linked', relationId: originalReceipt! },
  );
  const RETURN = 'INVENTORY_DOCUMENT_RETURN_QUANTITY';
  for (const value of [lines.originalLine!, lines.quantity!])
    ask(
      RETURN,
      `${nameOf(design, value)} has to be filled in on every line`,
      { kind: 'filled', value },
      `Make ${nameOf(design, value)} a must on the lines.`,
      here,
    );
  for (const [refusal, says, cure, ...boxes] of [
    [
      RETURN,
      `every line has to name a line of that ${original}, and each only once`,
      'Choose a line of the one it names.',
    ],
    [
      RETURN,
      `${nameOf(design, lines.quantity!)} of a line has to be above nothing, and no more than is left of it`,
      'Type a quantity that is left.',
      lines.quantity!,
    ],
    [
      RETURN,
      `something of that ${original} has to be left`,
      'Choose one of which something is left.',
    ],
    // Opened, and not pressed.
    [
      'INVENTORY_STOCK_NEGATIVE',
      'what goes back has to lie where it came in',
      'Bring it back there first.',
    ],
  ] as const)
    ask(
      ...([refusal, says] as const),
      keptTo(design, boxes, { kind: 'limit', values: [] }),
      cure,
    );
  ask(
    'INVENTORY_DOCUMENT_COST_ORDER',
    'the ware may not have moved at a later moment, because its cost stands since',
    keptTo(design, [effectiveAt!], {
      ...{ kind: 'limit', values: [effectiveAt!] },
    }),
    'Type a moment after that.',
  );
  onDay(design, effectiveAt!, ask);
  const roles = before.roles as Readonly<Record<string, string>>;
  const numbered = roles.trackingNumber !== undefined;
  if (numbered) numbersOn(ask);
  return {
    block: 'goods that come in',
    act: {
      entityId: String((posting.header as Json).entity),
      label: String(op.label ?? 'Move goods'),
      ...{ from: [String(state.from)], to: String(state.to) },
      ...{ needs, inside: insideOf(numbered) },
    },
    sees: [
      ...costsOf(design, posting),
      ...[lines.relation, (before.lines as Json).relation].map((id) =>
        target(linkOf(design, id)?.sourceEntity),
      ),
      String((before.header as Json).entity),
      ...[roles.item, roles.location, roles.costObject].map((id) =>
        target(linkOf(design, id)?.targetEntity),
      ),
    ],
  };
}

interface StatedGoods {
  readonly block: string;
  readonly act: Pick<Act, 'entityId' | 'label'> & Partial<Act>;
  readonly sees: readonly string[];
}
export function statedGoodsAct(
  design: unknown,
  op: Json,
): StatedGoods | undefined {
  const posting = op.documentPosting as Json | undefined;
  if (!posting || gapOf(design, posting) !== null) return undefined;
  if (posting.effect === 'sendBack') return goodsBack(design, op, posting);
  const roles = posting.roles as Readonly<Record<string, string>>;
  const state = posting.state as Json;
  const entityId = String((posting.header as Json).entity);
  const parent = String((posting.lines as Json).relation);
  const lines = target(linkOf(design, parent)?.sourceEntity);
  const here = { at: 'here', relationId: parent } as const;
  const needs: Need[] = [];
  const ask = (
    refusal: string,
    says: string,
    want: Want,
    cure: string,
    where: Where = OWN,
  ) =>
    needs.push({
      ...{ block: 'goods that come in', says, where, want, cure, refusal },
      otherwise: 'refuse',
    });
  const keeps = (
    refusal: string,
    says: string,
    cure: string,
    ...values: readonly string[]
  ) =>
    ask(
      ...([refusal, says] as const),
      keptTo(design, values, { kind: 'limit', values }),
      cure,
    );
  // D: `effectiveAt`, and one row for each line with all that it names.
  const onHeader = (id: string | undefined) =>
    id !== undefined &&
    target(
      live(design, 'fields').find(({ fieldId }) => fieldId === id)?.entity ??
        linkOf(design, id)?.sourceEntity,
    ) === entityId;
  ask(
    'INVENTORY_DOCUMENT_REVIEW_CHANGED',
    'it needs at least one line',
    { kind: 'some' },
    'Let lines be added before.',
    here,
  );
  for (const role of [
    ...['effectiveAt', 'costObject', 'currency'],
    ...['item', 'location', 'quantity', 'unit', 'unitCost'],
  ]) {
    const value = roles[role];
    if (value === undefined) continue;
    const name = nameOf(design, value);
    if (onHeader(value))
      ask(
        'INVENTORY_DOCUMENT_UNAVAILABLE',
        `${name} has to be filled in`,
        { kind: 'filled', value },
        `Make ${name} a must.`,
      );
    else
      ask(
        'INVENTORY_DOCUMENT_UNAVAILABLE',
        `${name} has to be filled in on every line`,
        { kind: 'filled', value },
        `Make ${name} a must on the lines.`,
        { ...here, none: 'meets' },
      );
  }
  const [item, place, unit, when, number] = [
    roles.item!,
    roles.location!,
    roles.unit!,
    roles.effectiveAt!,
    roles.trackingNumber,
  ];
  // K:6536. Its own check holds the line to it; the ware may change after.
  keeps(
    'INVENTORY_ITEM_UNIT_MISMATCH',
    `${nameOf(design, unit)} of a line has to be the one that ${nameOf(design, item)} is counted in`,
    'Type that unit, and how many of it.',
  );
  // `enforceTrackingNumber`, and K:6805. A ware is followed so only where the
  // company has turned it on; K:6583, of another company, was not pressed.
  const what = nameOf(design, item);
  // `requireIncomingNumbers` says it before that, under this code.
  const REFUSED = 'INVENTORY_STOCK_ACCOUNTING_REFUSED';
  if (number === undefined)
    keeps(
      REFUSED,
      `${what} may not be followed by lot or serial number, for the lines have no box for it`,
      'Receive it on a record whose lines have a box for the number.',
    );
  else
    for (const [refusal, says] of [
      [REFUSED, 'has to be filled in where what comes in is followed by it'],
      [
        'INVENTORY_TRACKING_NUMBER_NOT_TRACKED',
        'has to stay empty where what comes in is not followed by it',
      ],
      [REFUSED, 'stands for exactly one where it is a serial number'],
      [REFUSED, 'may not be in stock already where it is a serial number'],
    ] as const)
      ask(
        refusal,
        `${nameOf(design, number)} of a line ${says}`,
        keptTo(design, [number], { kind: 'limit', values: [] }),
        'Type the number that stands on the goods, and nothing where there is none.',
      );
  if (number !== undefined) numbersOn(ask);
  // `linkedTarget`: what is put away is found no more.
  keeps(
    'INVENTORY_DOCUMENT_UNAVAILABLE',
    `${[item, place, roles.costObject!].map((id) => nameOf(design, id)).join(', ')} may not be put away before`,
    'Restore it, or choose another one.',
  );
  // `freezeReceiptCosts`: a cost that stands is not worked out again.
  if (roles.unitCost !== undefined)
    keeps(
      'INVENTORY_DOCUMENT_COST_ORDER',
      `${what} may not have moved at a later moment, because its cost stands since`,
      'Type a moment after that.',
      when,
    );
  onDay(design, when, ask);
  return {
    block: 'goods that come in',
    act: {
      ...{ entityId, label: String(op.label ?? 'Receive stock') },
      ...{ from: [String(state.from)], to: String(state.to) },
      ...{ needs, inside: insideOf(number !== undefined) },
    },
    // `requireDocumentReads`: whoever presses it may open all it names.
    sees: [
      ...costsOf(design, posting),
      lines,
      ...[item, place, roles.costObject!].map((id) =>
        target(linkOf(design, id)?.targetEntity),
      ),
    ],
  };
}

/** The acts stand with those of all engines (`engine act`). */
registerConfigBlock({
  block: 'goods that come in',
  nature: {
    ...{ money: true, stock: true, givesRight: true },
    changed: { by: ['declareLifecycle'], but: 'which boxes it reads' },
    takenOff: { none: 'No change takes it off a live design.' },
  },
  reads: {
    operations: `documentPosting(header(entity) lines(relation originalLine quantity) state(from to)
      effect=receive|sendBack receiveOperation costing
      options roles(originalReceipt effectiveAt quantity unit item location
        costObject trackingNumber unitCost currency))`,
    relations:
      'relationId sourceEntity@ref targetEntity@ref lifecycle=active|retired',
    fields: 'fieldId entity@ref label lifecycle=active|retired',
    entities: 'entityId label lifecycle=active|retired',
  },
  quiet: {
    'how it is kept': {
      operations: `documentPosting(bindingVersion engine state(field)
        lines(entity))`,
    },
  },
  open: Object.fromEntries([
    ...[
      ...['kind', 'date', 'memo', 'reverseOn', 'number', 'account', 'side'],
      'amount',
    ]
      .map((key) => `roles.${key}`)
      .concat(
        ['manual', 'opening', 'debit', 'credit'].map((key) => `options.${key}`),
      )
      .map((key) => [
        `operations.documentPosting.${key}`,
        'engine: an entry of the books that is typed by hand',
      ]),
    // In a company whose stock is outside its books it never goes: it takes in
    // what waits for the supplier's credit, and nothing waits there.
    ...['effect=takeBack', 'sendBackOperation'].map((key) => [
      `operations.documentPosting.${key}`,
      'engine: goods that come in again wait for a credit, only where the stock is in the books',
    ]),
    ...[
      ...['effect=issue', 'effect=return', 'issueOperation'],
      ...['lines.place', 'roles.originalIssue'],
    ].map((key) => [
      `operations.documentPosting.${key}`,
      'engine: goods that go out, or come back',
    ]),
  ]),
  states: (): Statement => ({}),
});

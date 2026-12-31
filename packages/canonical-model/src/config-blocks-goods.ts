/**
 * SAY-1: what the stock engine states of goods that come in on a record with
 * lines (`operations.documentPosting`, `effect: 'receive'`), as it works today.
 * Every need stands in its code; the place is beside it. `D` is
 * `packages/postgres-provider/src/document-stock.ts` (`readDocumentStock`), `K`
 * `inventory-posting-service.ts` beside it.
 *
 * What is stated was pressed on PostgreSQL (`config-papers.proof.ts`), in a
 * company whose stock is not in its books. One whose stock is booked is “not
 * known”: costs, accounts and orders are asked for there that nobody pressed.
 */
import type { ActContract } from './act-behavior.js';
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
const INSIDE: Inside = {
  contract: {
    ...{ act: 'inventory.receive', label: 'Receive stock', values: {} },
    ...{ always: [], choices: [STOCK_CHOICE] },
  },
  answers: [{ chosen: {} }],
};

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
function gapOf(posting: Json): string | null {
  if (posting.effect !== 'receive') return String(posting.effect);
  return (
    keysOf(posting).find((key) => !PARTS.includes(key)) ??
    keysOf(posting.roles).find((key) => !ROLES.includes(key)) ??
    keysOf(posting.options)[0] ??
    null
  );
}

export function statedGoodsAct(
  design: unknown,
  op: Json,
):
  | {
      readonly block: string;
      readonly act: Pick<Act, 'entityId' | 'label'> & Partial<Act>;
      readonly sees: readonly string[];
    }
  | undefined {
  const posting = op.documentPosting as Json | undefined;
  if (!posting || gapOf(posting) !== null) return undefined;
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
  ) => ask(refusal, says, { kind: 'limit', values }, cure);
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
      keeps(
        refusal,
        `${nameOf(design, number)} of a line ${says}`,
        'Type the number that stands on the goods, and nothing where there is none.',
      );
  // `freezeReceiptCosts`: a cost that stands is not worked out again.
  if (roles.unitCost !== undefined)
    keeps(
      'INVENTORY_DOCUMENT_COST_ORDER',
      `${what} may not have moved at a later moment, because its cost stands since`,
      'Type a moment after that.',
      when,
    );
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
    keeps(refusal, `${nameOf(design, when)} ${says}`, cure, when);
  return {
    block: 'goods that come in',
    act: {
      ...{ entityId, label: String(op.label ?? 'Receive stock') },
      ...{ from: [String(state.from)], to: String(state.to) },
      ...{ needs, inside: INSIDE },
    },
    // `requireDocumentReads`: whoever presses it may open all it names.
    sees: [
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
    operations: `documentPosting(header(entity) lines(relation) state(from to)
      effect=receive options roles(effectiveAt quantity unit item location
        costObject trackingNumber unitCost currency))`,
    relations:
      'relationId sourceEntity@ref targetEntity@ref lifecycle=active|retired',
    fields: 'fieldId entity@ref label lifecycle=active|retired',
    entities: 'entityId label lifecycle=active|retired',
  },
  quiet: {
    'how it is kept': {
      operations: 'documentPosting(bindingVersion engine costing state(field))',
    },
  },
  open: Object.fromEntries([
    [
      'operations.documentPosting.roles.kind',
      'engine: an entry of the books that is typed by hand',
    ],
    ...[
      ...['effect=issue', 'effect=return', 'effect=sendBack'],
      ...['effect=takeBack', 'issueOperation', 'receiveOperation'],
      ...['sendBackOperation', 'lines.entity', 'lines.originalLine'],
      ...['lines.quantity', 'lines.place', 'roles.originalIssue'],
      ...['roles.originalReceipt'],
    ].map((key) => [
      `operations.documentPosting.${key}`,
      'engine: goods that go out, or come back',
    ]),
  ]),
  states: (): Statement => ({}),
});

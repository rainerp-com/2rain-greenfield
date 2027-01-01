/**
 * SAY-2: what the acts of stock ask in a company that keeps its stock in the
 * books, and goods that come in again out of a return (`effect: 'takeBack'`),
 * which go nowhere else. Every need stands in the code of the engine; the place
 * is beside it. `P` is `STOCK_BOOKS_REFUSALS` in
 * `packages/postgres-provider/src/inventory-posting-service.ts`, `N`
 * `stock_check_document` (0301) with `document-stock-cost-inputs.ts`.
 *
 * What is stated was pressed on PostgreSQL (`config-stock-books.proof.ts`), in a
 * company whose books are kept in one currency. Closed books refuse no arrival:
 * its entry waits, and so do the goods for whoever takes them.
 */
import type { ActContract, ActValue } from './act-behavior.js';
import {
  aboveNothing,
  keptTo,
  notBelowNothing,
} from './config-blocks-bills.js';
import {
  costsOf,
  STOCK_CHOICE,
  type statedGoodsAct,
} from './config-blocks-goods.js';
import { NOT_FREE, POOL } from './config-blocks-lines.js';
import {
  CALENDAR,
  OWN,
  registerConfigBlock,
  type Need,
  type Statement,
  type Want,
  type Where,
} from './config-contract.js';
import { active, rows, target, type Json } from './record-fact.js';

type Stated = NonNullable<ReturnType<typeof statedGoodsAct>> & {
  readonly steps?: string;
};
const BLOCK = 'stock in the books';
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
const LIMIT: Want = Object.freeze({ kind: 'limit', values: [] });
const REFUSED = 'INVENTORY_STOCK_ACCOUNTING_REFUSED';

/** The set-up value “this act of stock is switched on for the books”: each is
 * chosen by itself, with the accounts it books on. */
export const stockActOn = (operationId: string) =>
  `stock in the books: ${operationId}`;
/** And that the stock of the company is in its books at all. */
export const STOCK_IN_BOOKS = 'stock in the books';
/** What an act has to have there that keeps a quantity alone: no page gives it. */
const WITH_COST = 'an act of stock that keeps its cost';
const SETUP = 'northstar.ledger:capability.ledger_stock_setup';
const setUp = (design: unknown, label: string): ActValue => ({
  ...{ is: 'setUp', label },
  page: 'Choose the accounts of stock (set up stock accounting)',
  permissionId:
    target(
      live(design, 'operations').find(
        ({ effect }) => target((effect as Json).capability) === SETUP,
      )?.permission,
    ) || SETUP,
});

/** Whether the stock is in the books, where both were pressed. */
function choiceOf(
  design: unknown,
  op: Json,
): Pick<ActContract, 'values' | 'choices'> {
  const id = String(op.operationId);
  const { costing, effect } = op.documentPosting as Json;
  const on = stockActOn(id);
  const [outside, within] = STOCK_CHOICE.answers;
  return {
    values: {
      [on]: setUp(
        design,
        `“${String(op.label ?? id)}”, switched on where stock is kept in the books`,
      ),
      ...(costing === 'quantityOnly'
        ? {
            [WITH_COST]: setUp(
              design,
              `“${String(op.label ?? id)}” among the acts that are offered there (it keeps a quantity alone, and is not)`,
            ),
          }
        : {}),
      ...(effect === 'takeBack'
        ? { [STOCK_IN_BOOKS]: setUp(design, 'stock that is kept in the books') }
        : {}),
    },
    choices: [
      {
        ...STOCK_CHOICE,
        answers: [
          {
            ...outside!,
            // Nothing waits there for a credit, so nothing comes in again.
            ...(effect === 'takeBack'
              ? {
                  needs: [
                    {
                      value: STOCK_IN_BOOKS,
                      refusal: 'INVENTORY_DOCUMENT_RETURN_QUANTITY',
                    },
                  ],
                }
              : {}),
          },
          {
            ...{ id: within!.id, label: within!.label },
            // N: `INVENTORY_STOCK_ACTION_NOT_ENABLED`. One that keeps only a
            // quantity is offered nowhere: no page switches it on.
            ...(costing === 'quantityOnly'
              ? { needs: [{ value: WITH_COST, refusal: REFUSED }] }
              : {
                  needs: [
                    {
                      value: on,
                      refusal: 'INVENTORY_STOCK_ACTION_NOT_ENABLED',
                    },
                  ],
                }),
          },
        ],
      },
    ],
  };
}
/** One thing that is asked there, by a role of the act that it is about. */
interface Asked {
  readonly says: string;
  readonly cure: string;
  /** Absent: all that the books refuse stands under one code. */
  readonly refusal?: string;
  readonly of?: 'effectiveAt' | 'currency' | 'quantity' | 'unitCost';
  /** What it takes of that box of each line, held against the checks there. */
  readonly passes?: (box: string) => unknown;
}
const IN = 'where the stock is in the books,';
const ANEW = 'Discard it, and write it anew today.';
const LATER = 'Type a later day.';
/** What made it wait comes first. That alone lets nothing go that waits already:
 * `stock_release_hold` does, and no operation of the application runs it. */
const RELEASE =
  'Make its account active again, or reopen the books, so that nothing more waits. What waits already is released on no page of this application: ask whoever runs it to do that.';
/** `ledger_write_entry`; it is refused with no word of why. */
const firstDay = (cure: string): Asked => ({
  says: `${IN} its day may not be before their first`,
  ...{ cure, refusal: 'INVENTORY_POSTING_STORAGE_REJECTED' },
  of: 'effectiveAt',
});
/** `stock_require_append`, “stockAccounting.beforeFunding”; and
 * `stock_cost_movement_guard`, of costs and bills that count from a day. */
const later = (cure: string): readonly Asked[] => [
  {
    says: `${IN} its day may not be before the one on which something of that ware that waited was released to them`,
    ...{ cure, of: 'effectiveAt' },
  },
  {
    says: 'its day may not be before the one from which a cost that was added to that ware counts, or the price of its bill',
    ...{ cure, of: 'effectiveAt' },
  },
];
/** `stock_books_send_back`: goods that go back to whoever sold them, and those
 * that come in again. Nothing of these waits for the books. */
const SELLER: readonly Asked[] = [
  {
    says: `${IN} its day may not be one that they are closed for`,
    cure: 'Type a day in an open month, or reopen the books.',
    of: 'effectiveAt',
  },
  {
    says: `${IN} the accounts that its arrival was booked on have to be in use`,
    cure: 'Make the account active again.',
  },
  {
    says: 'a line that names a line of an order has to name the one its goods arrived for',
    cure: 'Choose the line of the order that its arrival names.',
  },
];
/** What each asks there of what is typed, and of what became of the goods. */
const ASKED: Readonly<Record<string, readonly Asked[]>> = {
  receive: [
    // `postDocumentIssue`, “a positive base quantity”; `freezeReceiptCosts`.
    {
      says: 'how much comes in on a line has to be above nothing',
      cure: 'Type how much came in, or take the line off.',
      ...{ refusal: 'INVENTORY_POSTING_INPUT_INVALID', of: 'quantity' },
      passes: aboveNothing,
    },
    {
      says: 'what one costs may not be below nothing',
      cure: 'Type a cost of nothing or more.',
      ...{ refusal: 'INVENTORY_POSTING_INPUT_INVALID', of: 'unitCost' },
      passes: notBelowNothing,
    },
    {
      says: `${IN} it has to be in their currency`,
      cure: 'Write it in the currency of the books.',
      of: 'currency',
    },
    firstDay('Type that day or a later one.'),
    {
      // `stockAccounting.heldInList`: by hand it waits, in a list it does not.
      says: `${IN} an arrival that is received with others in one press has to find them open, and its accounts in use`,
      cure: 'Make the account active again, or reopen the books, or receive it by itself.',
      of: 'effectiveAt',
    },
  ],
  issue: [
    {
      // `stock_ship_relief_average`: one that is not booked spoils the pool.
      says: `${IN} nothing of that ware may wait for them: no arrival, no slip, and nothing that was put back`,
      cure: RELEASE,
    },
    {
      says: `${IN} all that lies there of that ware has to have a cost, in one currency`,
      cure: 'Give what has no cost its cost first, or take another ware.',
    },
    firstDay('Discard it, and write it anew from that day on.'),
    ...later(ANEW),
  ],
  return: [
    {
      says: `${IN} the slip that the goods left with may not wait for them`,
      cure: RELEASE,
    },
    {
      says: `${IN} the goods have to have left since it is`,
      cure: 'Write a new arrival for goods that left before.',
    },
    firstDay('Discard it, and write it anew from that day on.'),
    ...later(ANEW),
  ],
  sendBack: [
    {
      says: `${IN} its arrival may not wait for them`,
      cure: RELEASE,
    },
    {
      says: `${IN} its arrival has to have come in since it is`,
      cure: 'Take the goods out as used, and write the credit of the seller by hand.',
    },
    ...SELLER,
    {
      // `stockAccounting.returnValue`.
      says: 'what stays of that ware has to keep a worth that fits it: where some of it left at an average, less may go back',
      cure: 'Send back fewer, or take the goods out as used, and write the credit of the seller by hand.',
      of: 'quantity',
    },
    {
      // `stockCost.receiptHasCost`, `stockCost.returnLeavesCost`.
      says: 'no cost may have been added to its arrival since, like freight or duty',
      cure: 'Take that cost off again first.',
    },
    {
      // `supplierCredit.returnTwoBills`.
      says: 'goods of two bills with tax go back one bill at a time',
      cure: 'Send back what is on one bill, and the rest on another one.',
      of: 'quantity',
    },
    firstDay('Type that day or a later one.'),
    ...later(LATER),
  ],
  takeBack: [
    ...SELLER,
    firstDay('Type that day or a later one.'),
    ...later(LATER),
  ],
};

/** The same act, and what it asks where the stock is in the books. */
export function inBooks(
  design: unknown,
  op: Json,
  stated: Stated | undefined,
): Stated | undefined {
  const { act } = stated ?? {};
  const posting = op.documentPosting as Json | undefined;
  if (!stated || !posting || !act?.inside) return stated;
  const { contract } = act.inside;
  const books = choiceOf(design, op);
  const effect = String(posting.effect);
  const boxOf = (of: Asked['of']) =>
    of === undefined
      ? []
      : [
          (posting.roles as Json)[of],
          ...(of === 'quantity'
            ? [(posting.lines as Json | undefined)?.quantity]
            : []),
        ].filter((one): one is string => typeof one === 'string');
  const need = (
    refusal: string,
    says: string,
    cure: string,
    want: Want,
    where: Where = OWN,
  ) =>
    ({
      ...{ block: BLOCK, says, cure, where, want, refusal },
      otherwise: 'refuse',
    }) satisfies Need;
  return {
    ...stated,
    act: {
      ...act,
      needs: [
        ...(act.needs ?? []),
        // assertPostingMasters checks every movement against the most
        // recent start or end of tracking for its item in this company.
        need(
          'INVENTORY_FOLLOWED_LATER',
          'the movement cannot be dated before this company last changed how it tracks the item',
          'Check the date and how the item was tracked. Record the movement under the current tracking rules only if it belongs to this period.',
          LIMIT,
        ),
        ...(effect === 'sendBack' ? NOT_FREE : []).map(
          ([refusal, says, cure]) => need(refusal, says, cure, LIMIT),
        ),
        // `#leads`: what names the ware that is gone cannot be carried on.
        ...(['sendBack', 'takeBack'].includes(effect)
          ? [
              need(
                'INVENTORY_ITEM_MERGED',
                'its ware may not have been merged into another one since',
                'Write these goods in, or out, under the ware that stayed.',
                LIMIT,
              ),
              need(...POOL, LIMIT),
            ]
          : []),
        ...(ASKED[effect] ?? []).flatMap(
          ({ says, cure, refusal = REFUSED, of, passes }) =>
            // An arrival without a box for a cost says none.
            of === 'unitCost' && !boxOf(of).length
              ? []
              : need(
                  ...([refusal, says, cure] as const),
                  keptTo(design, boxOf(of), LIMIT, passes),
                  passes
                    ? {
                        ...{ at: 'here', none: 'meets' },
                        relationId: String((posting.lines as Json).relation),
                      }
                    : OWN,
                ),
        ),
      ],
      inside: {
        ...act.inside,
        // What else its engine asks of the company stays asked.
        contract: {
          ...contract,
          ...books,
          choices: [
            ...books.choices,
            ...contract.choices.filter(({ id }) => id !== STOCK_CHOICE.id),
          ],
        },
      },
    },
  };
}

/** The parts of such an act, as they were pressed. */
const PARTS = [
  ...['bindingVersion', 'engine', 'header', 'lines', 'state', 'roles'],
  ...['options', 'effect', 'costing', 'sendBackOperation'],
];
/** Goods that come in again out of a return (`chooseReturnLines`). */
export function statedTakeBack(design: unknown, op: Json): Stated | undefined {
  const posting = op.documentPosting as Json | undefined;
  const sent = live(design, 'operations').find(
    ({ operationId }) => operationId === posting?.sendBackOperation,
  )?.documentPosting as Json | undefined;
  if (
    posting?.effect !== 'takeBack' ||
    !sent ||
    !posting.lines ||
    Reflect.ownKeys(posting).some((key) => !PARTS.includes(String(key))) ||
    Reflect.ownKeys(posting.options as Json).length > 0
  )
    return undefined;
  const { effectiveAt, originalReceipt } = posting.roles as Readonly<
    Record<string, string>
  >;
  const state = posting.state as Json;
  const lines = posting.lines as Readonly<Record<string, string>>;
  const original = nameOf(design, originalReceipt!);
  const here: Where = {
    ...{ at: 'here', none: 'meets' },
    relationId: lines.relation!,
  };
  const needs: Need[] = [];
  const ask = (
    refusal: string,
    says: string,
    want: Want,
    cure: string,
    where: Where = OWN,
  ) =>
    needs.push({
      ...{ block: BLOCK, says, where, want, cure, refusal },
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
    `the goods of ${original} have to have gone back`,
    { kind: 'stage', stateIds: [String((sent.state as Json).to)] },
    'Let them be sent back first.',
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
  for (const [says, cure, ...boxes] of [
    [
      `every line has to name a line of that ${original}, and each only once`,
      'Choose a line of the one it names.',
    ],
    [
      `${nameOf(design, lines.quantity!)} of a line has to be above nothing, and no more than still waits for the credit of the supplier`,
      'Type a quantity that still waits.',
      lines.quantity!,
    ],
    [
      'what went back has to have been billed before it went',
      'Write a new arrival for goods that nobody had billed.',
    ],
  ] as const)
    ask(RETURN, says, keptTo(design, boxes, LIMIT), cure);
  ask(
    'INVENTORY_DOCUMENT_COST_ORDER',
    'the ware may not have moved at a later moment, because its cost stands since',
    keptTo(design, [effectiveAt!], LIMIT),
    'Type a moment after that.',
  );
  ask(
    'Company calendar unavailable',
    'the day it came in is told by the business calendar of the company',
    { kind: 'filled', value: CALENDAR.id },
    'Have the business calendar of the company set up before anybody works there.',
  );
  for (const [refusal, says] of [
    ['INVENTORY_FORWARD_DATE_REFUSED', 'may not be on a day to come'],
    [
      'INVENTORY_BACKDATE_LIMIT_EXCEEDED',
      'may not be further back than the company allows',
    ],
    [
      'INVENTORY_PERIOD_CLOSED',
      'may not be in a month that is closed for stock',
    ],
  ] as const)
    ask(
      refusal,
      `${nameOf(design, effectiveAt!)} ${says}`,
      keptTo(design, [effectiveAt!], {
        ...{ kind: 'limit', values: [effectiveAt!] },
      }),
      'Type another day.',
    );
  // `enforceTrackedUnits`, where its arrival has a box for a number.
  const came = live(design, 'operations').find(
    ({ operationId }) => operationId === sent.receiveOperation,
  )?.documentPosting as Json | undefined;
  if ((came?.roles as Json | undefined)?.trackingNumber !== undefined)
    ask(
      'INVENTORY_TRACKING_UNIT_DUPLICATE',
      'a serial number that comes in again may not lie in stock already',
      LIMIT,
      'Take out first what lies there under that number.',
    );
  const back = linkOf(design, lines.originalLine);
  return {
    block: BLOCK,
    act: {
      entityId: String((posting.header as Json).entity),
      label: String(op.label ?? 'Take goods in again'),
      ...{ from: [String(state.from)], to: String(state.to), needs },
      inside: {
        contract: {
          ...{ act: 'inventory.takeBack', label: 'Take goods in again' },
          ...{ values: {}, always: [], choices: [STOCK_CHOICE] },
        },
        answers: [{ chosen: {} }],
      },
    },
    // No tick stands in for these here (`withTick`).
    sees: [
      ...costsOf(design, posting),
      target(linkOf(design, lines.relation)?.sourceEntity),
      target(back?.targetEntity),
      target(linkOf(design, originalReceipt)?.targetEntity),
    ],
  };
}

/** The acts stand with those of all engines (`engine act`). */
registerConfigBlock({
  block: BLOCK,
  nature: {
    ...{ money: true, stock: true, givesRight: true },
    changed: { none: 'It is chosen by the company, not in its design.' },
    takenOff: { none: 'It is chosen by the company, not in its design.' },
  },
  reads: {
    operations: `operationId label permission@ref
      effect:registeredCapabilityEffect(capability@ref)
      documentPosting(costing effect=receive|sendBack|takeBack|issue|return
        sendBackOperation receiveOperation header(entity) lines(relation originalLine quantity)
        state(from to) options roles(effectiveAt originalReceipt currency quantity unitCost
          trackingNumber))`,
  },
  states: (): Statement => ({}),
});

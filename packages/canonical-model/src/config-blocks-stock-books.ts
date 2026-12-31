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
import { STOCK_CHOICE, type statedGoodsAct } from './config-blocks-goods.js';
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
/** What each asks there of what is typed, and of what became of the goods; with
 * a code of its own where that is another one. */
const ASKED: Readonly<
  Record<
    string,
    readonly (readonly [says: string, cure: string, refusal?: string])[]
  >
> = {
  receive: [
    [
      'where the stock is in the books, it has to be in their currency',
      'Write it in the currency of the books.',
    ],
    [
      'where the stock is in the books, its day may not be before their first',
      'Type that day or a later one.',
      // It is refused with no word of why.
      'INVENTORY_POSTING_STORAGE_REJECTED',
    ],
  ],
  issue: [
    [
      'where the stock is in the books, the arrival of the goods may not wait for them',
      'Reopen the books, and release what waits.',
    ],
  ],
  return: [],
  sendBack: [
    [
      'where the stock is in the books, its arrival may not wait for them',
      'Reopen the books, and release what waits.',
    ],
  ],
  takeBack: [],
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
  return {
    ...stated,
    act: {
      ...act,
      needs: [
        ...(act.needs ?? []),
        ...(ASKED[String(posting.effect)] ?? []).map(
          ([says, cure, refusal = REFUSED]): Need => ({
            ...{ block: BLOCK, says, cure, where: OWN, want: LIMIT },
            ...{ otherwise: 'refuse', refusal },
          }),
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
  for (const [says, cure] of [
    [
      `every line has to name a line of that ${original}, and each only once`,
      'Choose a line of the one it names.',
    ],
    [
      `${nameOf(design, lines.quantity!)} of a line has to be above nothing, and no more than still waits for the credit of the supplier`,
      'Type a quantity that still waits.',
    ],
    [
      'what went back has to have been billed before it went',
      'Write a new arrival for goods that nobody had billed.',
    ],
  ] as const)
    ask(RETURN, says, LIMIT, cure);
  ask(
    'INVENTORY_DOCUMENT_COST_ORDER',
    'the ware may not have moved at a later moment, because its cost stands since',
    LIMIT,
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
      { kind: 'limit', values: [effectiveAt!] },
      'Type another day.',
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
    sees: [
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
      documentPosting(costing effect=receive|sendBack|takeBack
        sendBackOperation header(entity) lines(relation originalLine quantity)
        state(from to) options roles(effectiveAt originalReceipt))`,
  },
  states: (): Statement => ({}),
});

/**
 * SAY-1: what the engines of papers state, as they work today: a bill, an
 * invoice, a payment (`openItems`), what issuing one books (`openItemPostings`),
 * and money that is used on a paper (`openItemApplications`).
 * Every need stands in the code of the engine; the place is beside it. `X` is
 * `packages/postgres-provider/src/open-item-capability-executor.ts`, `plan` the
 * function `north_star_internal.open_item_post_account_plan` (0455).
 *
 * What is stated was pressed on PostgreSQL (`config-papers.proof.ts`). A paper
 * with a part that was not is “not known”, and `gapOf` says which part.
 */
import { ACCOUNT_KINDS } from './account-kinds.js';
import type { ActContract, ActValue, Behavior } from './act-behavior.js';
import {
  aboveNothing,
  billGap,
  isGiven,
  isShown,
  keptTo,
  notBelowNothing,
} from './config-blocks-bills.js';
import { STOCK_CHOICE } from './config-blocks-goods.js';
import {
  CALENDAR,
  OWN,
  registerConfigBlock,
  type Act,
  type ActRight,
  type Inside,
  type Nature,
  type Need,
  type Statement,
  type Want,
  type Where,
} from './config-contract.js';
import { active, rows, target, type Json } from './record-fact.js';

const live = (design: unknown, section: string) =>
  rows(design, section).filter(active);
const fieldOf = (design: unknown, id: unknown) =>
  live(design, 'fields').find(({ fieldId }) => fieldId === id);
const labelOf = (design: unknown, entityId: string) =>
  String(
    live(design, 'entities').find((one) => one.entityId === entityId)?.label ??
      entityId,
  );
const nameOf = (design: unknown, id: unknown) =>
  String(fieldOf(design, id)?.label ?? id);
const LEDGER = 'northstar.ledger:capability.ledger_';
/** The right that an act of the ledger takes, wherever its button stands. */
const rightOf = (design: unknown, act: string): string =>
  target(
    live(design, 'operations').find(
      ({ effect }) => target((effect as Json).capability) === `${LEDGER}${act}`,
    )?.permission,
  ) || `${LEDGER}${act}`;

/** Whether the books of a company have begun: until then a paper is issued and
 * nothing is booked, so no account is asked for (`plan`, booksNotStarted). */
export const BOOKS_SETTING = 'books';
export const BOOKS_BEGUN = 'begun';
/** The set-up value “an account for this kind”, by the kind's role; of several:
 * an account for one of them, for whoever chooses can choose that kind. */
export const accountFor = (...roleIds: readonly string[]) =>
  `account for ${[...roleIds].sort().join(' or ')}`;
const KIND = 'northstar.ledger:role.';
const kindName = (roleId: string): string => {
  const names: Readonly<Record<string, string>> = ACCOUNT_KINDS;
  return `“${names[roleId.slice(KIND.length)] ?? roleId}”`;
};
const accountValue = (
  design: unknown,
  roleIds: readonly string[],
  /** Which of several is said by whoever presses it, or on the line. */
  said: boolean,
): ActValue => ({
  is: 'setUp',
  label: `${said ? 'an account' : 'one account, or one that the account map names,'} in use for ${roleIds.map(kindName).join(' or ')}`,
  page: 'Add or change an account (put account)',
  permissionId: rightOf(design, 'account_put'),
});

/** What a paper books against, as it was pressed: by who owes whom, and why. */
const PRESSED: Readonly<Record<string, readonly string[]>> = {
  'payable debit': ['expense'],
  'receivable debit': ['revenue'],
  'payable credit': ['cash'],
  'receivable credit': ['cash', 'undeposited_funds'],
};
/** And where each line says its kind, its account, or both. */
const PRESSED_LINES: Readonly<Record<string, readonly string[]>> = {
  'payable debit': ['expense', 'fixed_asset'],
  'receivable debit': ['revenue', 'other_income'],
};
/** And a credit that takes back lines of another paper, by who owes whom. */
const PRESSED_CREDITS: Readonly<Record<string, readonly string[]>> = {
  payable: ['expense'],
  receivable: ['revenue'],
};
/** What a paper books on, and how a line says so where it does. */
const countersOf = (rule: Json) => {
  const { defaultRoleId, allowedRoleIds, lineRoleFieldId, lineAccountFieldId } =
    rule.counterRole as Json;
  return {
    first: String(defaultRoleId),
    all: (allowedRoleIds as readonly string[]).map(String),
    kind: typeof lineRoleFieldId === 'string' ? lineRoleFieldId : undefined,
    account:
      typeof lineAccountFieldId === 'string' ? lineAccountFieldId : undefined,
  };
};
const postingOf = (design: unknown, item: Json) =>
  live(design, 'openItemPostings').find(
    (one) => one.openItemEntityId === item.entityId,
  );
/** A bill of goods is compared with its order and its arrival, and its lines
 * are booked otherwise, only where the stock is in the books: `billClaim.*`,
 * `open_item_stock_line`. */
const stockOf = (design: unknown, item: Json) =>
  (postingOf(design, item)?.counterRole as Json | undefined)?.stockLines ===
  undefined
    ? []
    : [STOCK_CHOICE];
/** Why this paper's Issue is not stated; null: it is. The parts that stand in a
 * key of their own are `open` below as well, so none can be forgotten here. */
const gapOf = (design: unknown, item: Json): string | null => {
  for (const key of ['returned', 'dueTerms', 'carryIn', 'heldAs'])
    if (item[key] !== undefined) return key;
  const credited = creditedBy(design, item);
  if (item.credits !== undefined) {
    // One that takes back a paper whose lines say their kind goes back to each,
    // and takes the shop that each was booked for (`openItemPost.creditMarkUnknown`).
    const its = credited && postingOf(design, credited)?.counterRole;
    if (
      !its ||
      gapOf(design, credited) !== null ||
      ['lineRoleFieldId', 'lineAccountFieldId', 'dimensionLinks'].some(
        (key) => (its as Json)[key] !== undefined,
      )
    )
      return 'credits';
  }
  if (
    live(design, 'documentTaxes').some(
      (one) =>
        one.openItemEntityId === item.entityId ||
        one.entityId === item.entityId,
    )
  )
    return 'documentTaxes';
  if (
    live(design, 'openItemApplications').some(
      (one) =>
        (one.targetIssue ?? one.issueWithApplication) !== undefined &&
        [one.targetRelationId, one.sourceRelationId].some(
          (id) =>
            target(
              live(design, 'relations').find(
                ({ relationId }) => relationId === id,
              )?.targetEntity,
            ) === item.entityId,
        ),
    )
  )
    return 'issued with a payment used on it';
  if (
    live(design, 'documentGenerations').some(
      (one) =>
        (one.target as Json).documentEntityId === item.entityId &&
        billGap(design, one) !== null,
    )
  )
    return 'a button of an engine writes its lines';
  const rule = postingOf(design, item);
  if (!rule) return null;
  const more = Reflect.ownKeys(rule.counterRole as Json)
    .map(String)
    .find(
      (key) =>
        ![
          ...['defaultRoleId', 'allowedRoleIds'],
          ...['lineRoleFieldId', 'lineAccountFieldId', 'stockLines'],
          // `config-blocks-marks.ts`.
          ...['costObjectLink', 'dimensionLinks'],
        ].includes(key),
    );
  if (more) return more;
  const { first, all, kind, account } = countersOf(rule);
  const lined = kind !== undefined || account !== undefined;
  const roles = credited
    ? PRESSED_CREDITS[String(item.direction)]
    : (lined ? PRESSED_LINES : PRESSED)[
        `${String(item.direction)} ${String(item.side)}`
      ];
  return (kind !== undefined || (all.length === 1 && all[0] === first)) &&
    all.every((id) => roles?.some((one) => `${KIND}${one}` === id))
    ? null
    : 'counterRole';
};

/** Whether the company does business in another currency than its books are kept
 * in (`currency_setups`). Then an act that books asks for a rate of the day, an
 * account for what it gains or loses, an open day to book that on, and money
 * straight to a bank account for one in between (0451): none of it was pressed
 * whole, so there every such act is “not known”, by this name. */
export const CURRENCY_SETTING = 'otherCurrencies';
export const CURRENCY_NONE = 'no';
const CURRENCY_CHOICE: ActContract['choices'][number] = {
  id: 'currency',
  label:
    'Does the company use other currencies than its books (“Set up other currencies”)?',
  width: 'company',
  setting: CURRENCY_SETTING,
  answers: [
    { id: CURRENCY_NONE, label: 'No: all its papers are in one' },
    {
      id: 'yes',
      label: 'Yes: what a rate gains or loses is booked too',
      runs: ['the books of other currencies'],
    },
  ],
};
/** The boxes of a paper that two of them are compared by. */
const sidesOf = (item: Json): readonly string[] =>
  [item.counterpartyRelationId, item.currencyFieldId].map(String);

/** The plain read of the record that every line has to name, whose cost or income
 * it is: `ledger_cost_target_sql` asks `ledger_may` of whoever presses Issue. Where
 * a line may name none it hangs on the line, and is said there
 * (`config-blocks-marks.ts`). A shop or a place asks for no right (pressed). */
const readsOfNamed = (design: unknown, rule: Json): readonly ActRight[] => {
  const { costObjectLink } = rule.counterRole as Json;
  const types = live(design, 'relations').flatMap((one) =>
    one.required === true && one.relationId === costObjectLink
      ? [target(one.targetEntity)]
      : [],
  );
  return live(design, 'queries').flatMap((one) =>
    one.queryType === 'get' &&
    one.tier === 'q0' &&
    !one.readModel &&
    types.includes(target(one.sourceEntity))
      ? [{ permissionId: target(one.permission), to: 'read' as const }]
      : [],
  );
};

/** What Issue asks inside, tied to the record in front of it. */
function insideOfIssue(design: unknown, item: Json): Inside {
  const rule = postingOf(design, item);
  const [day, amount] = [item.documentDateFieldId, item.amountFieldId].map(
    (one) => (typeof one === 'string' ? one : undefined),
  );
  const control = `${KIND}${item.direction === 'payable' ? 'payable' : 'receivable'}`;
  const counters = rule && countersOf(rule);
  /** Each account it needs, by the kinds of which one will do. */
  const accounts: readonly (readonly string[])[] = counters
    ? [counters.kind === undefined ? [counters.first] : counters.all, [control]]
    : [];
  /** Which of several accounts, somebody says as it is written or pressed. */
  const said = ([one]: readonly string[]) =>
    one !== control &&
    (counters?.kind !== undefined ||
      counters?.account !== undefined ||
      one === `${KIND}cash`);
  const asks = (
    id: string,
    label: string,
    value: string,
    refusal: string,
  ): Behavior => ({
    ...{ id, label },
    needs: [{ value, refusal }],
    // Its box stands on the record; `binds` says which.
    shows: [{ value, must: true }],
  });
  const contract: ActContract = {
    act: 'openItem.issue',
    label: 'Issue',
    ...(rule ? { rights: readsOfNamed(design, rule) } : {}),
    values: {
      day: 'the date of the paper',
      amount: 'the amount',
      ...Object.fromEntries(
        accounts.map((one) => [
          accountFor(...one),
          accountValue(design, one, said(one)),
        ]),
      ),
    },
    always: [
      // plan: openItemPost.documentDateMissing, before the books begin too.
      ...(rule && day
        ? [
            asks(
              'day',
              'what it books has a day',
              'day',
              'openItemPost.documentDateMissing',
            ),
          ]
        : []),
      // X:2348, #draftAmounts.
      ...(amount
        ? [
            asks(
              'amount',
              'it is issued for its amount',
              'amount',
              'openItem.amountMissing',
            ),
          ]
        : []),
    ],
    choices: accounts.length
      ? [
          ...stockOf(design, item),
          {
            id: 'books',
            label:
              'Have the books of the company begun (“Set the first day of the books”)?',
            width: 'company',
            setting: BOOKS_SETTING,
            answers: [
              { id: 'notBegun', label: 'Not yet: nothing is booked' },
              {
                id: BOOKS_BEGUN,
                label: 'Yes: it is booked at once',
                // plan: ledger.unmappedRole, ledger.ambiguousRole. A paper of
                // nothing books nothing and asks for none of them.
                needs: accounts.flatMap((one) =>
                  [
                    'ledger.unmappedRole',
                    ...(said(one) ? [] : ['ledger.ambiguousRole']),
                  ].map((refusal) => ({ value: accountFor(...one), refusal })),
                ),
              },
            ],
          },
          CURRENCY_CHOICE,
        ]
      : [],
  };
  return {
    contract,
    answers: [{ chosen: {} }],
    binds: {
      ...(rule && day ? { day } : {}),
      ...(amount ? { amount } : {}),
    },
  };
}

/** Void asks for nothing that is typed: whether it can be done hangs on what
 * became of the paper since, and that is said by its needs. */
const insideOfVoid = (design: unknown, item: Json): Inside => ({
  contract: {
    ...{ act: 'openItem.void', label: 'Void' },
    ...{ values: {}, always: [] },
    choices: [
      ...stockOf(design, item),
      ...(postingOf(design, item) ? [CURRENCY_CHOICE] : []),
    ],
  },
  answers: [{ chosen: {} }],
});
/** Money that is used, or taken off again, books nothing in the money of the
 * books (`open_item_settle`): no day has to be open for it. */
const insideOfUse = (act: string, label: string): Inside => ({
  contract: {
    ...{ act, label, values: {}, always: [], choices: [CURRENCY_CHOICE] },
  },
  answers: [{ chosen: {} }],
});
const itemOf = (design: unknown, relationId: unknown) => {
  const to = target(
    live(design, 'relations').find((one) => one.relationId === relationId)
      ?.targetEntity,
  );
  return live(design, 'openItems').find(({ entityId }) => entityId === to);
};
/** The paper whose lines a credit takes back. */
const creditedBy = (design: unknown, { credits }: Json) =>
  itemOf(design, (credits as Json | undefined)?.invoiceRelationId);
/** The credits that take back lines of this paper. */
const creditorsOf = (design: unknown, item: Json) =>
  live(design, 'openItems').filter(
    (one) => creditedBy(design, one)?.entityId === item.entityId,
  );
const usesOf = (design: unknown) =>
  live(design, 'openItemApplications').map((use) => {
    const [from, to] = [use.sourceRelationId, use.targetRelationId].map((one) =>
      itemOf(design, one),
    );
    const stated =
      from !== undefined &&
      to !== undefined &&
      [from, to].every((one) => gapOf(design, one) === null);
    return { use, from, to, stated };
  });

/** What one of these engines states of an act of its own. The blocks that say
 * whose act it is, and in which stage, ask here (`stage`, `engine act`). */
export type StatedAct =
  /** It makes the move that a lifecycle names it for. */
  | { readonly inside: Inside }
  /** The whole act but for whose it is; `sees`: types it lets choose from. */
  | {
      readonly block: string;
      readonly act: Pick<Act, 'entityId' | 'label'> & Partial<Act>;
      readonly sees: readonly string[];
    };
export function statedPaperAct(
  design: unknown,
  operationId: string,
): StatedAct | undefined {
  for (const item of live(design, 'openItems')) {
    const issues = (item.issue as Json).operationId === operationId;
    const voids = (item.void as Json | undefined)?.operationId === operationId;
    if (issues || voids)
      return gapOf(design, item) !== null
        ? undefined
        : {
            inside: issues
              ? insideOfIssue(design, item)
              : insideOfVoid(design, item),
          };
  }
  for (const { use, from, to, stated } of usesOf(design)) {
    const takesOff = use.unapplyOperationId === operationId;
    if (!takesOff && use.applyOperationId !== operationId) continue;
    if (!stated) return undefined;
    const entityId = String(use.entityId);
    const [money, paper] = [from, to].map((one) =>
      labelOf(design, String(one!.entityId)),
    ) as [string, string];
    const booked = [from!, to!].some((one) => postingOf(design, one));
    const inside = (act: string, label: string) =>
      booked ? { inside: insideOfUse(`openItem.${act}`, label) } : {};
    // X, #unapply: whatever it was used on is open again for that amount.
    if (takesOff) {
      const label = `Take ${money} off ${paper} again`;
      return {
        block: 'used money',
        act: {
          ...{ entityId, label, ...inside('unapply', label) },
          unasked: true,
          // `open_item_settle`. In the money of the books it books nothing.
          needs: booked
            ? [
                {
                  ...{ block: 'used money', where: OWN, otherwise: 'refuse' },
                  refusal: 'ledger.closedBooks',
                  says: 'in another currency than the books it takes back a gain or loss, and the books may not be closed through today',
                  want: { kind: 'limit', values: [] },
                  cure: 'Reopen the books, or wait for the day after.',
                },
              ]
            : [],
        },
        // Pressed by somebody who may read neither of the two: it goes.
        sees: [],
      };
    }
    const [source, goal, amount] = [
      use.sourceRelationId,
      use.targetRelationId,
      use.amountFieldId,
    ].map(String) as [string, string, string];
    const needs: Need[] = [];
    const ask = (
      refusal: string,
      says: string,
      want: Want,
      cure: string,
      where: Where = OWN,
    ) =>
      needs.push({
        ...{ block: 'used money', says, where, want, cure, refusal },
        otherwise: 'refuse',
      });
    // X, #apply, in its order.
    for (const [item, relationId, refusal, name] of [
      [from!, source, 'openItem.sourceNotOpen', money],
      [to!, goal, 'openItem.targetNotOpen', paper],
    ] as const) {
      const states = item.states as Json;
      ask(
        'openItem.recordMissing',
        `there has to be a ${name} to choose`,
        { kind: 'some' },
        `Let somebody make a ${name}.`,
        { at: 'linked', relationId },
      );
      ask(
        refusal,
        `the ${name} has to be issued, and something of it still open`,
        {
          kind: 'stage',
          stateIds: [states.open, states.partiallySettled].map(String),
        },
        `Issue the ${name} first.`,
        { at: 'linked', relationId },
      );
    }
    const keeps = (
      refusal: string,
      says: string,
      cure: string,
      ...boxes: readonly string[]
    ) =>
      ask(
        ...([refusal, says] as const),
        keptTo(design, boxes, { kind: 'limit', values: [] }),
        cure,
      );
    const [parties, currencies] = [0, 1].map((n) =>
      [from!, to!].map((one) => sidesOf(one)[n]!),
    ) as [string[], string[]];
    keeps(
      'openItem.counterpartyMismatch',
      `the ${money} and the ${paper} have to name the same one`,
      'Choose two that belong together.',
      ...parties,
    );
    keeps(
      'openItem.currencyMismatch',
      `the ${money} and the ${paper} have to be in one currency`,
      'Choose two in one currency.',
      ...currencies,
    );
    keeps(
      'openItem.amountInvalid',
      'the amount has to be above nothing',
      'Type an amount above nothing.',
      amount,
    );
    keeps(
      'openItem.exceedsBalance',
      'it may not take more than is still open of either',
      'Type an amount that both still have.',
      amount,
    );
    // `open_item_verify_credits`.
    if (creditorsOf(design, to!).length)
      keeps(
        'openItemPost.creditUseOverInvoice',
        `all that is credited of the ${paper} may not be more than it billed`,
        'Use less, or use it on another one.',
      );
    // `open_item_verify_post`, at the end of the press.
    if (booked)
      keeps(
        'openItemPost.carryInRequired',
        'both have to be in the books, or neither',
        'Use it on one that was issued on the same side of the first day of the books.',
      );
    return {
      block: 'used money',
      act: {
        ...{ entityId, label: `Use ${money} on ${paper}`, makes: true },
        ...inside('apply', `Use ${money} on ${paper}`),
        shows: [source, goal, amount].map((value) => ({ value, must: true })),
        fills: [],
        needs,
      },
      sees: [from!, to!].map(({ entityId }) => String(entityId)),
    };
  }
  return undefined;
}

/** What Void is refused for: #void, and `open_item_post_v1` behind it. */
function needsOfVoid(
  design: unknown,
  item: Json,
): readonly { readonly actId: string; readonly need: Need }[] {
  const actId = (item.void as Json | undefined)?.operationId;
  const rule = postingOf(design, item);
  if (typeof actId !== 'string') return [];
  const found: Need[] = [];
  const ask = (
    refusal: string,
    says: string,
    want: Want,
    cure: string,
    where: Where = OWN,
  ) =>
    found.push({
      ...{ block: 'issued paper', says, where, want, cure, refusal },
      otherwise: 'refuse',
    });
  const keeps = (refusal: string, says: string, cure: string) =>
    ask(refusal, says, { kind: 'limit', values: [] }, cure);
  // X:5907, INVOICE_CREDITED.
  for (const { entityId } of creditorsOf(design, item))
    keeps(
      'SEMANTIC_OPERATION_INPUT_INVALID',
      `no ${labelOf(design, String(entityId))} may take back a line of it`,
      `Make the ${labelOf(design, String(entityId))} void first.`,
    );
  const back = creditedBy(design, item);
  // X, #creditTakesBack, where a button billed what it credits.
  if (
    back &&
    live(design, 'documentGenerations').some(
      ({ target: goal }) => (goal as Json).documentEntityId === back.entityId,
    )
  )
    keeps(
      'openItem.creditVoidBilledAgain',
      'what it set free may not be billed again since',
      `Make that ${labelOf(design, String(back.entityId))} void first.`,
    );
  if (rule) {
    ask(
      'calendar.undeclared',
      'it is taken back on the day it is, by the business calendar of the company',
      { kind: 'filled', value: CALENDAR.id },
      'Have the business calendar of the company set up before anybody works there.',
    );
    keeps(
      'ledger.closedBooks',
      'the books may not be closed through today',
      'Reopen the books, or wait for the day after.',
    );
    keeps(
      'openItemPost.voidBeforeBooks',
      'one that was issued before the books began can be made void only before they begin',
      'Bring it into the books first.',
    );
    // `fixed_asset_source_guard`: opened, and not pressed.
    if (countersOf(rule).all.includes(`${KIND}fixed_asset`))
      keeps(
        'fixedAsset.sourceCapitalized',
        'what it brought may not stand in the register of fixed assets',
        'Take the asset out of service first.',
      );
    // `bank_receipt_void_guard`.
    if (
      ['cash', 'undeposited_funds'].some(
        (one) => (rule.counterRole as Json).defaultRoleId === `${KIND}${one}`,
      )
    )
      keeps(
        'bank.receiptDeposited',
        'money that was put into the bank with others has to come out of that deposit first',
        'Make the deposit void first.',
      );
    if ((rule.counterRole as Json).defaultRoleId === `${KIND}cash`)
      for (const [refusal, says, cure] of [
        [
          'bank.entryMatched',
          'money that is matched to a line of a bank statement has to be taken off it first',
          'Take the match off, on the page of the bank account.',
        ],
        [
          'bank.entryFinished',
          'money may not stand on a bank statement that is finished',
          'Reopen that statement, or wait for the day after it.',
        ],
      ] as const)
        keeps(refusal, says, cure);
  }
  return found.map((need) => ({ actId, need }));
}

/** What the Issue of a credit asks of the paper whose lines it takes back:
 * `open_item_post_base_plan`, one after another. */
function needsOfCredit(
  design: unknown,
  item: Json,
  back: Json,
  ask: (
    refusal: string,
    says: string,
    want: Want,
    cure: string,
    where?: Where,
  ) => void,
): void {
  const name = labelOf(design, String(back.entityId));
  const states = back.states as Json;
  const day = String(item.documentDateFieldId);
  ask(
    'openItemPost.creditInvoiceUnavailable',
    `the ${name} has to be issued, and not void`,
    {
      kind: 'stage',
      stateIds: [states.open, states.partiallySettled, states.settled].map(
        String,
      ),
    },
    `Issue the ${name} first.`,
    {
      at: 'linked',
      relationId: String((item.credits as Json).invoiceRelationId),
    },
  );
  const [[party, currency], [itsParty, itsCurrency]] = [item, back].map(
    sidesOf,
  ) as unknown as [[string, string], [string, string]];
  const each = String((item.lines as Json).amountFieldId);
  for (const [refusal, boxes, says, cure, ...values] of [
    [
      'creditPartyDiffers',
      [party, itsParty],
      `it and the ${name} have to name the same one`,
      'Choose the one who was billed.',
    ],
    [
      'creditCurrencyDiffers',
      [currency, itsCurrency],
      `it and the ${name} have to be in one currency`,
      'Choose the currency that was billed.',
    ],
    [
      'creditBeforeInvoice',
      [day, String(back.documentDateFieldId)],
      `“${nameOf(design, day)}” may not be before that of the ${name}`,
      'Type that day or a later one.',
      day,
    ],
    [
      'creditLineOfAnotherInvoice',
      [String((item.credits as Json).lineRelationId)],
      `every line has to take back a line of that ${name}`,
      'Choose a line of the one it names.',
    ],
    [
      'creditAmountMissing',
      [each],
      'every line has to take back more than nothing',
      'Type an amount above nothing, or take the line off.',
    ],
    [
      'creditOverLine',
      [each],
      'no line may take back more than is left of the line it names',
      'Type a lower amount, or make an earlier credit void.',
    ],
    [
      'creditOverInvoice',
      [each],
      `all credits of a ${name} may not take back more than it billed`,
      'Type a lower amount, or take an earlier credit off it.',
    ],
    [
      'creditInvoiceNotPosted',
      [],
      `once the books have begun, the ${name} has to be in them`,
      'Credit one that was issued since.',
    ],
    [
      'creditAccountRetired',
      [],
      `the accounts that the ${name} was booked on have to be in use`,
      'Put the account back in use.',
    ],
  ] as const)
    ask(
      `openItemPost.${refusal}`,
      says,
      keptTo(
        design,
        boxes,
        { kind: 'limit', values: [...values] },
        refusal === 'creditAmountMissing' ? aboveNothing : undefined,
      ),
      cure,
      refusal === 'creditAmountMissing'
        ? {
            ...{ at: 'here', none: 'meets' },
            relationId: String((item.lines as Json).relationId),
          }
        : OWN,
    );
}

const MONEY: Nature = {
  ...{ money: true, stock: false, givesRight: true },
  changed: { by: ['declareOpenItem'], but: 'what is declared already' },
  takenOff: { none: 'No change takes a paper off a live design.' },
};
registerConfigBlock({
  block: 'issued paper',
  nature: MONEY,
  reads: {
    openItems: `entityId direction=payable|receivable side=credit|debit
      currencyFieldId documentDateFieldId amountFieldId lifecycle
      lines(relationId amountFieldId) issue(operationId) void(operationId)
      counterpartyRelationId credits(invoiceRelationId lineRelationId) states(open partiallySettled settled)`,
    openItemPostings: `openItemEntityId lifecycle
      counterRole(defaultRoleId allowedRoleIds lineRoleFieldId
        lineAccountFieldId stockLines)`,
    operations:
      'effect:registeredCapabilityEffect(capability@ref) permission@ref',
    surfaces: 'dataSource@ref lifecycle=active|retired form(omit)',
    queries: `queryId sourceEntity@ref lifecycle=active|retired permission@ref
      queryType=get tier=q0 readModel`,
  },
  quiet: {
    'how much of a line comes back; only of what was billed from stock': {
      openItems: 'credits(quantityFieldId)',
    },
    'where it stands and is kept': {
      openItems: 'states(machineId draft void)',
      openItemPostings: 'id version',
    },
    'only read by a person who prints it': { openItems: 'dueDateFieldId' },
    'only asked where the stock is in the books, and that is not known': {
      openItemPostings: `receiptComparison(orderAccountRelationId
          orderUnitPriceFieldId arrivalAccountRelationId)
        counterRole(stockLines(itemFieldId quantityFieldId receiptLink))`,
    },
  },
  open: {
    'openItems.returned': 'engine: what a credit for goods sent back needs',
    'openItems.dueTerms':
      'engine: the days to pay, and what if nobody said them',
    'openItems.carryIn': 'engine: how a paper of the old books comes in',
    'openItems.heldAs': 'engine: held money that may not be over the price',
    'openItems.sending': 'who marks it as sent, and when',
    ...Object.fromEntries(
      Object.entries({
        stockLineFieldId: 'engine: a line for goods where stock is booked',
        recognition: 'engine: a line that is booked over several months',
      }).map(([key, why]) => [`openItemPostings.counterRole.${key}`, why]),
    ),
  },
  states: (design): Statement => ({
    open: live(design, 'openItems').flatMap((item) => {
      const why = {
        counterRole:
          'It is booked against a kind of account that nobody has pressed yet, or one of several.',
        credits:
          'It takes back lines of a paper that is not known yet, or whose lines say their kind.',
      }[gapOf(design, item) ?? ''];
      return why === undefined
        ? []
        : [
            {
              ...{ block: 'issued paper', why },
              entityId: String(item.entityId),
              subject: `books ${String(item.entityId)}`,
            },
          ];
    }),
    needs: live(design, 'openItems').flatMap((item) => {
      const { operationId } = item.issue as Json;
      if (gapOf(design, item) !== null) return [];
      const rule = postingOf(design, item);
      const lines = item.lines as Json | undefined;
      const day = item.documentDateFieldId;
      const needs: Need[] = [];
      const ask = (
        refusal: string,
        says: string,
        want: Want,
        cure: string,
        where: Where = OWN,
      ) =>
        needs.push({
          ...{ block: 'issued paper', says, where, want, cure, refusal },
          otherwise: 'refuse',
        });
      if (lines) {
        const at = {
          at: 'here',
          relationId: String(lines.relationId),
        } as const;
        const name = nameOf(design, lines.amountFieldId);
        // X:2295, X:2301, X:2307, all in #draftAmounts.
        ask(
          'openItem.noLines',
          'it needs at least one line',
          { kind: 'some' },
          'Let lines be added while it is a draft.',
          at,
        );
        const inLines = (
          refusal: string,
          says: string,
          cure: string,
          passes: (box: string) => unknown,
        ) =>
          ask(
            ...([refusal, says] as const),
            keptTo(
              design,
              [String(lines.amountFieldId)],
              { kind: 'limit', values: [] },
              passes,
            ),
            cure,
            { ...at, none: 'meets' },
          );
        // It may stay empty until then: a line is open as long as its paper is,
        // and whoever is refused fills it in there.
        ask(
          'openItem.lineAmountMissing',
          `every line needs a box for “${name}”`,
          {
            ...{ kind: 'filled', value: String(lines.amountFieldId) },
            asked: false,
          },
          `Show “${name}” on the lines.`,
          { ...at, none: 'meets' },
        );
        inLines(
          'openItem.lineAmountMissing',
          `“${name}” has to be filled in on every line`,
          `Make “${name}” a must on the lines.`,
          isGiven,
        );
        inLines(
          'openItem.lineNegative',
          `“${name}” of a line may not be below nothing`,
          'Type an amount of nothing or more.',
          notBelowNothing,
        );
      }
      // X:2349.
      else
        ask(
          'openItem.amountNegative',
          `“${nameOf(design, item.amountFieldId)}” may not be below nothing`,
          keptTo(
            design,
            [String(item.amountFieldId)],
            { kind: 'limit', values: [String(item.amountFieldId)] },
            notBelowNothing,
          ),
          'Type an amount of nothing or more.',
        );
      const back = creditedBy(design, item);
      if (back) needsOfCredit(design, item, back, ask);
      if (rule && typeof day === 'string') {
        // `ledger_business_day`: calendar.undeclared.
        ask(
          'calendar.undeclared',
          'it is compared with the day it is, by the business calendar of the company',
          { kind: 'filled', value: CALENDAR.id },
          'Have the business calendar of the company set up before anybody works there.',
        );
        const name = `“${nameOf(design, day)}”`;
        const keeps = (refusal: string, says: string, cure: string) =>
          ask(
            ...([refusal, says] as const),
            keptTo(design, [day], { kind: 'limit', values: [day] }),
            cure,
          );
        // plan, one after another; the last two once the books have begun.
        keeps(
          'openItemPost.forwardDate',
          `${name} may not be a day to come`,
          'Type today, or a day before.',
        );
        keeps(
          'ledger.closedBooks',
          `${name} may not be in a month that is closed`,
          'Type a day after it, or reopen the books.',
        );
        keeps(
          'ledger.beforeBooksStart',
          `${name} may not be before the first day of the books`,
          'Type that day or a later one.',
        );
        // currency_rate_for: a paper in the money of the books asks for none.
        ask(
          'ledger.currencyNotSetUp',
          'a paper in another currency than the books needs that currency set up, and its rate',
          keptTo(design, [String(item.currencyFieldId)], {
            ...{ kind: 'limit', values: [String(item.currencyFieldId)] },
          }),
          'Choose the currency of the books, or set the other one up first.',
        );
        const { first, kind, account } = countersOf(rule);
        // `open_item_line_accounts`, and lineRoleInvalid in plan.
        if (lines && (kind !== undefined || account !== undefined)) {
          const both = [kind, account].flatMap((one) => one ?? []);
          const box = both.find((one) => isShown(design, one)) ?? both[0]!;
          const says = both.map((one) => `“${nameOf(design, one)}”`);
          const keeps = (refusal: string, says: string, cure: string) =>
            ask(
              ...([refusal, says] as const),
              keptTo(design, both, { kind: 'limit', values: [] }),
              cure,
            );
          if (kind !== undefined) {
            ask(
              'openItemPost.lineRoleInvalid',
              `every line needs a box for ${says.join(' or ')}`,
              { kind: 'filled', value: box, asked: false },
              `Show ${says.join(' or ')} on the lines.`,
              {
                ...{ at: 'here', none: 'meets' },
                relationId: String(lines.relationId),
              },
            );
            keeps(
              'openItemPost.lineRoleInvalid',
              `every line has to say ${says.join(' or ')}, with a kind that this paper may use`,
              'Choose one of the kinds that are offered.',
            );
          }
          if (account !== undefined)
            for (const [refusal, what] of [
              ['openItemPost.lineAccountUnknown', 'one that is there'],
              ['openItemPost.lineAccountRetired', 'one that is in use'],
              ['openItemPost.lineAccountKind', 'one of the kind of its line'],
              ['openItemPost.lineAccountRole', 'one this paper may use'],
              // 0395: `ledger_intercompany_accounts`.
              [
                'openItemPost.lineAccountReserved',
                'one that is not kept for what another company of the owner owes',
              ],
            ] as const)
              keeps(
                refusal,
                `“${nameOf(design, account)}” of a line has to be ${what}`,
                'Choose one of the accounts that are offered.',
              );
          keeps(
            'ledger.unmappedRole',
            'the kind a line says has to have an account',
            'Say a kind that has one, or add the account.',
          );
          keeps(
            'ledger.ambiguousRole',
            'with several accounts of one kind, the line or the account map says which',
            'Say the account on the line, or let the account map name one.',
          );
        }
        // plan: of a bank or cash account whoever presses it chooses one.
        if (first === `${KIND}cash`)
          ask(
            'ledger.ambiguousRole',
            'with several accounts for cash and bank, whoever presses it says which',
            { kind: 'limit', values: [] },
            'Choose the account, or let the account map name one.',
          );
      }
      return [
        ...needs.map((need) => ({ actId: String(operationId), need })),
        ...needsOfVoid(design, item),
      ];
    }),
  }),
});

const MONEY_USED: Nature = {
  ...{ money: true, stock: false, givesRight: true },
  changed: { none: 'No change alters which paper takes money of which.' },
  takenOff: { none: 'No change takes it off a live design.' },
};
/** The acts stand with those of all engines (`engine act`), as `statedPaperAct`
 * gives them. */
registerConfigBlock({
  block: 'used money',
  nature: MONEY_USED,
  reads: {
    openItemApplications: `entityId sourceRelationId targetRelationId
      amountFieldId applyOperationId unapplyOperationId lifecycle`,
    openItems: 'entityId states(open partiallySettled) lifecycle',
    relations: 'relationId targetEntity@ref lifecycle=active|retired',
    entities: 'entityId label lifecycle=active|retired',
  },
  open: {
    'openItemApplications.issueWithApplication':
      'engine: a paper that is issued and used in one press',
    'openItemApplications.targetIssue':
      'engine: a paper that is issued only with money used on it',
  },
  states: (design): Statement => ({
    open: usesOf(design).flatMap(({ use, from, to, stated }) =>
      stated
        ? []
        : [
            {
              block: 'used money',
              entityId: String(use.entityId),
              subject: `uses ${String(use.entityId)}`,
              why: `It is used on a paper whose own Issue is not known yet (${[from, to].map((one) => (one ? labelOf(design, String(one.entityId)) : '')).join(', ')}).`,
            },
          ],
    ),
  }),
});

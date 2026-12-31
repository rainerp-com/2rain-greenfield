/**
 * SAY-1: what the engines of papers state, as they work today: a bill, an
 * invoice, a payment (`openItems`), what issuing one books (`openItemPostings`).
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
  CALENDAR,
  OWN,
  registerConfigBlock,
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
/** The set-up value “an account for this kind”, by the kind's role. */
export const accountFor = (roleId: string) => `account for ${roleId}`;
const KIND = 'northstar.ledger:role.';
const accountValue = (design: unknown, roleId: string): ActValue => ({
  is: 'setUp',
  label: `${roleId === `${KIND}cash` ? 'an account' : 'one account, or one that the account map names,'} in use for “${(ACCOUNT_KINDS as Readonly<Record<string, string>>)[roleId.slice(KIND.length)] ?? roleId}”`,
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
const postingOf = (design: unknown, item: Json) =>
  live(design, 'openItemPostings').find(
    (one) => one.openItemEntityId === item.entityId,
  );
/** Why this paper's Issue is not stated; null: it is. The parts that stand in a
 * key of their own are `open` below as well, so none can be forgotten here. */
const gapOf = (design: unknown, item: Json): string | null => {
  for (const key of ['credits', 'returned', 'dueTerms', 'carryIn', 'heldAs'])
    if (item[key] !== undefined) return key;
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
  const rule = postingOf(design, item);
  if (!rule) return null;
  const { defaultRoleId, allowedRoleIds, ...more } =
    rule.counterRole as Json & {
      readonly allowedRoleIds: readonly string[];
    };
  if (Object.keys(more).length) return Object.keys(more)[0]!;
  const roles = PRESSED[`${String(item.direction)} ${String(item.side)}`] ?? [];
  return allowedRoleIds.length === 1 &&
    allowedRoleIds[0] === defaultRoleId &&
    roles.some((one) => `${KIND}${one}` === defaultRoleId)
    ? null
    : 'counterRole';
};

/** What Issue asks inside, tied to the record in front of it. */
function insideOfIssue(design: unknown, item: Json): Inside {
  const rule = postingOf(design, item);
  const [day, amount] = [item.documentDateFieldId, item.amountFieldId].map(
    (one) => (typeof one === 'string' ? one : undefined),
  );
  const control = `${KIND}${item.direction === 'payable' ? 'payable' : 'receivable'}`;
  const roles = rule
    ? [String((rule.counterRole as Json).defaultRoleId), control]
    : [];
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
    values: {
      day: 'the date of the paper',
      amount: 'the amount',
      ...Object.fromEntries(
        roles.map((one) => [accountFor(one), accountValue(design, one)]),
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
    choices: roles.length
      ? [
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
                needs: roles.flatMap((one) =>
                  [
                    'ledger.unmappedRole',
                    ...(one === `${KIND}cash` ? [] : ['ledger.ambiguousRole']),
                  ].map((refusal) => ({ value: accountFor(one), refusal })),
                ),
              },
            ],
          },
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

/** The inside of an act of these engines, where it is stated. The blocks that
 * say whose act it is and in which stage (`stage`, `engine act`) ask here. */
export function insideOfPaper(
  design: unknown,
  operationId: string,
): Inside | undefined {
  const item = live(design, 'openItems').find(
    ({ issue }) => (issue as Json).operationId === operationId,
  );
  return item && gapOf(design, item) === null
    ? insideOfIssue(design, item)
    : undefined;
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
      lines(relationId amountFieldId) issue(operationId)`,
    openItemPostings: `openItemEntityId lifecycle
      counterRole(defaultRoleId allowedRoleIds)`,
    operations:
      'effect:registeredCapabilityEffect(capability@ref) permission@ref',
  },
  quiet: {
    'whose paper it is: a must of its form': {
      openItems: 'counterpartyRelationId',
    },
    'where it stands and is kept': {
      openItems: 'states(machineId draft void)',
      openItemPostings: 'id version',
    },
    'only read by a person who prints it': { openItems: 'dueDateFieldId' },
  },
  open: {
    'openItems.void': 'engine: what Void asks for',
    'openItems.credits': 'engine: what a credit of billed lines needs',
    'openItems.returned': 'engine: what a credit for goods sent back needs',
    'openItems.dueTerms':
      'engine: the days to pay, and what if nobody said them',
    'openItems.carryIn': 'engine: how a paper of the old books comes in',
    'openItems.heldAs': 'engine: held money that may not be over the price',
    'openItems.sending': 'who marks it as sent, and when',
    'openItemPostings.receiptComparison':
      'engine: what a bill is compared with where goods came for it',
    ...Object.fromEntries(
      Object.entries({
        lineRoleFieldId:
          'each line says its kind, and only the kinds that are chosen need an account: there is no word yet for “one of these on each line”',
        lineAccountFieldId:
          'each line says its kind, its account, or both: there is no word yet for “one of these on each line”',
        stockLineFieldId: 'engine: a line for goods where stock is booked',
        stockLines: 'engine: a line for goods where stock is booked',
        costObjectLink: 'engine: the record that a cost is booked on',
        dimensionLinks: 'engine: the shop or place that a line is booked for',
        recognition: 'engine: a line that is booked over several months',
      }).map(([key, why]) => [`openItemPostings.counterRole.${key}`, why]),
    ),
  },
  states: (design): Statement => ({
    open: live(design, 'openItems').flatMap((item) =>
      gapOf(design, item) === 'counterRole'
        ? [
            {
              block: 'issued paper',
              entityId: String(item.entityId),
              subject: `books ${String(item.entityId)}`,
              why: 'It is booked against a kind of account that nobody has pressed yet, or one of several.',
            },
          ]
        : [],
    ),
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
        ask(
          'openItem.lineAmountMissing',
          `“${name}” has to be filled in on every line`,
          { kind: 'limit', values: [] },
          `Make “${name}” a must on the lines.`,
        );
        ask(
          'openItem.lineNegative',
          `“${name}” of a line may not be below nothing`,
          { kind: 'limit', values: [] },
          'Type an amount of nothing or more.',
        );
      }
      // X:2349.
      else
        ask(
          'openItem.amountNegative',
          `“${nameOf(design, item.amountFieldId)}” may not be below nothing`,
          { kind: 'limit', values: [String(item.amountFieldId)] },
          'Type an amount of nothing or more.',
        );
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
          ask(refusal, says, { kind: 'limit', values: [day] }, cure);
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
          { kind: 'limit', values: [String(item.currencyFieldId)] },
          'Choose the currency of the books, or set the other one up first.',
        );
        // plan: of a bank or cash account whoever presses it chooses one.
        if (String((rule.counterRole as Json).defaultRoleId) === `${KIND}cash`)
          ask(
            'ledger.ambiguousRole',
            'with several accounts for cash and bank, whoever presses it says which',
            { kind: 'limit', values: [] },
            'Choose the account, or let the account map name one.',
          );
      }
      return needs.map((need) => ({ actId: String(operationId), need }));
    }),
  }),
});

/**
 * IMPORT-BOOKS-1: the open-item engine's half of two entries of `STEP_CATALOG`,
 * for whoever runs them: a document that was open when the books start comes in
 * (`carryIn`, MOVE-IN-1), and one whose amount is typed is issued
 * (`issueBill`). Nothing here knows a page, a file or a list. The caller says
 * in `operation` which operation of the type it means.
 */
import { wordsElsewhere } from '../../canonical-model/src/words-agreed.js';
import { dayBefore, openingLeft } from './opening-balances-step.js';
import type { Pool } from 'pg';
import {
  isOpenItemCarryIn,
  type OpenItemOperationBinding,
} from '../../canonical-model/src/open-item.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import { readByAPerson } from '../../runtime/src/review-warnings.js';
import { warnsBeforeMove } from '../../operations-agent/src/catalog.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { approvedMoveOf } from '../../runtime/src/approved-move.js';
import { getOf } from './line-stock-position-read.js';
import { openingBillSentence } from './opening-bill-words.js';
import type { OpenAccountsGateway } from './open-accounts.js';
import { withRecordRead } from './record-writer-transaction.js';
import {
  currencySentence,
  RULE_WORTH_SEEN,
  worthWords,
  type CurrencyWorth,
} from '../../canonical-model/src/currency-words.js';
import {
  pressAtWorth,
  worthAtHome,
  WorthChanged,
  type Abroad,
} from './worth-before-yes.js';
import type {
  StepAnswers,
  StepEngine,
  StepThing,
  StepYes,
} from './step-engines.js';

interface Acting {
  readonly pool: Pool;
  readonly operationGateway: SemanticOperationGateway;
  readonly mediation: SemanticOperationMediationAuthority;
}
type OperationView = Parameters<SemanticOperationGateway['invoke']>[0];

const operationOf = (
  view: RequestRuntimeView,
  { entityId }: StepThing,
  { operation }: StepAnswers,
) => {
  const found = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((op) => op.operationId === operation && op.lifecycle === 'active');
  const binding =
    found && 'openItem' in found
      ? (found.openItem as OpenItemOperationBinding | undefined)
      : undefined;
  return binding && 'item' in binding && binding.item.entityId === entityId
    ? { operationId: found!.operationId, binding, item: binding.item }
    : null;
};
const mayDo =
  ({ operationGateway }: Acting): StepEngine['may'] =>
  async (view, thing, answers) => {
    const found = operationOf(view, thing, answers);
    return (
      found !== null &&
      (await operationGateway.previewTaskEligibility(
        view as OperationView,
        [found.operationId],
        thing.company,
      )) === 'eligible'
    );
  };
const press = async (
  { operationGateway, mediation }: Acting,
  view: RequestRuntimeView,
  thing: StepThing,
  operationId: string,
  input: Parameters<
    SemanticOperationMediationAuthority['issueConfirmationGrant']
  >[2],
  yes: StepYes,
  /** CURRENCY-1: the pool, and what was read of its worth at home. */
  abroad?: {
    readonly pool: Pool;
    readonly asked: Abroad;
    readonly worth: CurrencyWorth;
  },
) => {
  const act = (own: RequestRuntimeView) =>
    operationGateway.invoke(
      own as OperationView,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input,
        idempotencyKey: yes.requestKey,
        // The person's one yes covers what `agreed` holds; it is compared first.
        confirmationGrant: mediation.issueConfirmationGrant(
          own as OperationView,
          operationId,
          input,
        ),
      },
      mediation.issueInvocation(own as OperationView, 'UI', thing.company),
    );
  let done: Awaited<ReturnType<typeof act>>;
  try {
    done = await (abroad
      ? pressAtWorth(
          abroad.pool,
          view,
          yes.requestKey,
          abroad.asked,
          abroad.worth,
          act,
        )
      : act(view));
  } catch (error) {
    if (error instanceof WorthChanged)
      return {
        kind: 'refused' as const,
        reason: 'changed',
        sentence: error.sentence,
      };
    throw error;
  }
  return done.outcome === 'succeeded'
    ? {
        kind: 'done' as const,
        says: [],
        ...(done.readBack && { revision: done.readBack.revision }),
      }
    : { kind: 'refused' as const, reason: 'unavailable' };
};
const CHANGED = {
  kind: 'refused',
  reason: 'changed',
  sentence: 'What it would post changed since you read it.',
} as const;
const UNAVAILABLE = { kind: 'refused', reason: 'unavailable' } as const;

/** One that is not used yet lowers what is owed. */
const LOWERS = {
  receivable: 'Lowers what customers owe',
  payable: 'Lowers what you owe suppliers',
} as const;
const WORDS = {
  receivable: {
    onto: 'Comes onto what customers owe',
    owed: 'owed by customers',
    account: 'the receivable account',
  },
  payable: {
    onto: 'Comes onto what you owe suppliers',
    owed: 'owed to suppliers',
    account: 'the payable account',
  },
} as const;
const money = (amount: string) => {
  const [whole, part = ''] = amount.split('.') as [string, string?];
  return `${whole.replace(/\B(?=(?:\d{3})+$)/gu, ',')}.${part.padEnd(2, '0')}`;
};

/** ADOPT-4: `start` and `day` are null where no books have begun: the bills come
 * in with their old numbers, and nothing is said of books. */
interface Standing {
  readonly start: string | null;
  /** The currency the books are kept in; null where they keep several apart. */
  readonly home: string | null;
  /** They are kept in one, and it is not told here (`openPapersHome`). */
  readonly homeShut?: true;
  readonly day: string | null;
  readonly open: boolean;
  readonly bills: readonly {
    readonly currency: string;
    readonly amount: string;
  }[];
  /** Balances of that day that were held against them (BOOKS-IN-1). */
  readonly balances: readonly {
    readonly currency: string;
    readonly entryNumber: number;
    readonly left: string | null;
  }[];
}

export function carryInEngine(
  options: Acting & {
    readonly openAccounts: OpenAccountsGateway;
    readonly queryGateway: SemanticQueryGateway;
  },
): StepEngine {
  /** Its two dates as the record has them, through the ordinary read. */
  const datesOf = async (
    view: RequestRuntimeView,
    { entityId, recordId, company }: StepThing,
    fieldIds: readonly (string | undefined)[],
  ) => {
    const queryId = getOf(entityId!);
    const scope = registeredQueryFromPinnedView(
      view,
      queryId,
    )?.legalEntityScope;
    const { records } = await options.queryGateway.invoke(view as never, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId,
      arguments: {
        recordId,
        ...(scope && {
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? company : [company!],
        }),
      },
    });
    return fieldIds.map((id) => (id ? records[0]?.values[id] : undefined));
  };
  const standing = async (
    view: RequestRuntimeView,
    { company, entityId }: StepThing,
  ): Promise<Standing | null> =>
    (
      await withRecordRead(
        options.pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{ read: Standing | null }>(
            'SELECT platform.opening_bills_read($1,$2,$3,$4,$5) AS read',
            [
              view.release.releaseId,
              view.pointer.fence,
              getOf(entityId!),
              company,
              entityId,
            ],
          ),
      )
    ).rows[0]!.read;
  /** What came in so far, and whether the books say the same of that day. */
  const soFar = async (
    view: RequestRuntimeView,
    thing: StepThing,
    now: Standing,
  ): Promise<readonly string[]> => {
    const binding = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    )
      .map((op) =>
        'openItem' in op
          ? (op.openItem as OpenItemOperationBinding | undefined)
          : undefined,
      )
      .find(
        (one) => isOpenItemCarryIn(one) && one.item.entityId === thing.entityId,
      );
    const since = now.balances.flatMap(({ currency, left }) =>
      left === null ? [] : [openingLeft(currency, left)],
    );
    if (!binding || !('item' in binding) || !now.bills.length) return since;
    const { direction } = binding.item;
    const { owed, account } = WORDS[direction];
    const sums = new Map<string, { cents: bigint; count: number }>();
    for (const { currency, amount } of now.bills) {
      const [whole, part = ''] = amount.split('.') as [string, string?];
      const sum = sums.get(currency) ?? { cents: 0n, count: 0 };
      sums.set(currency, {
        cents: sum.cents + BigInt(whole + part.padEnd(4, '0')),
        count: sum.count + 1,
      });
    }
    const said = [...sums].map(([currency, { cents, count }]) => {
      const digits = String(cents).padStart(5, '0');
      return `Brought in so far: ${currency} ${money(`${digits.slice(0, -4)}.${digits.slice(-4).replace(/0{1,2}$/u, '')}`)} on ${String(count)} ${count === 1 ? 'document' : 'documents'}.`;
    });
    // There is no account to hold them against.
    if (!now.day) return [...said, ...since];
    const asked = await options.openAccounts.read(view, {
      direction,
      company: thing.company!,
      day: now.day,
    });
    if (asked.kind !== 'accounts' || asked.ledger?.kind !== 'compared')
      return [
        ...said,
        ...since,
        `It was not compared with ${account}: that needs the right to read the books.`,
      ];
    return [
      ...said,
      ...since,
      ...asked.ledger.rows.map((row) => {
        const listed = `On ${asked.day}, ${row.currency ?? ''} ${money(row.listed)} is ${owed} in all, `;
        return row.difference !== null && /^-?0(?:\.0+)?$/u.test(row.difference)
          ? `${listed}and ${account} holds the same.`
          : `${listed}but ${account} holds ${row.ledger === null ? 'nothing it can compare' : money(row.ledger)}. Look at the open accounts of that day to see why.`;
      }),
    ];
  };
  return {
    kind: 'carryIn',
    may: mayDo(options),
    comes(view, thing, sums) {
      const item = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      )
        .map((op) =>
          'openItem' in op
            ? (op.openItem as OpenItemOperationBinding | undefined)
            : undefined,
        )
        .flatMap((one) =>
          isOpenItemCarryIn(one) && one.item.entityId === thing.entityId
            ? [one.item]
            : [],
        )[0];
      if (!item) return [];
      // A paper of what is owed to us is a debit there, one of what we owe a
      // credit, and what is not used yet the other way round.
      const credit =
        (item.direction === 'payable') !== (item.side === 'credit');
      return sums.map(({ currency, amount }) => ({
        accountKind: item.direction,
        currency,
        amount: credit ? `-${amount}` : amount,
      }));
    },
    async notBeside(view, thing, currencies) {
      const now = await standing(view, thing);
      if (now?.homeShut)
        return 'Which currency your books are kept in is not told here yet, so nobody can say whether these papers fit. Leave this list and the balances out, bring these papers in on their own page once the books have begun, and then the balances. Whoever runs this system can open it.';
      const home = now?.home;
      const other = currencies.find((one) => one && home && one !== home);
      return other
        ? `These papers are in ${other}, and your books are kept in ${home!}, so what they come to there is not known exactly here. Leave this list and the balances out, bring these papers in on their own page once the books have begun, where each rate is read before its yes, and then the balances.`
        : null;
    },
    async restsOn(view, thing) {
      return dayBefore((await standing(view, thing))?.day ?? null);
    },
    async stays(view, thing) {
      const now = await standing(view, thing);
      return now?.day && !now.open
        ? `They are booked on ${now.day}, the day before the books start, and that day is closed. Ask who may to open it again.`
        : null;
    },
    async holds(view, thing, currency) {
      const on = ((await standing(view, thing))?.balances ?? []).filter(
        (one) => currency === null || one.currency === currency,
      );
      return on.length
        ? `${on.map((one) => `The balances in ${one.currency} were held against these: journal entry ${String(one.entryNumber)}.`).join(' ')} Take the balances back first.`
        : null;
    },
    async read(view, thing, answers, { filled }) {
      const found = operationOf(view, thing, answers);
      if (!found || !isOpenItemCarryIn(found.binding)) return UNAVAILABLE;
      const now = await standing(view, thing);
      if (!now) return { kind: 'refused', reason: 'notAllowed' };
      const { start } = now;
      if (start && !now.open)
        return {
          kind: 'nothing',
          says: [
            `Your books start on ${start}. What was open then is booked on ${now.day!}, the day before, and that day is not over yet or is closed.`,
            ...(await soFar(view, thing, now)),
          ].join(' '),
        };
      const asksApproval = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).some((op) => {
        const move = approvedMoveOf(op);
        return move?.byEngine && move.entityId === thing.entityId;
      });
      // No first day tells an old bill from one of today (0512).
      if (!start && asksApproval)
        return {
          kind: 'nothing',
          says: openingBillSentence('openItemCarryIn.approvalAsked')!,
        };
      const follows = {
        kind: 'follows' as const,
        sentences: [
          start
            ? `Each is one entry on ${now.day!}, the day before the books start on ${start}. No sale, cost or tax is counted again.`
            : 'This is for bills of another program only; one you make here is issued the ordinary way. Each comes in with its old number and what is left of it. No sale, cost or tax is counted again.',
          // BILL-CONTROL-1: only where the ordinary way asks somebody.
          ...(asksApproval
            ? [
                `These come in without the approval that Issue asks for, as long as ${now.day!} is open: close the books through that day once the old ones are in.`,
              ]
            : []),
          'If you have a workflow that starts when such a document is new, it starts for each of these too. One that waits for it to become Open does not.',
          'Tax inside an open one is not worked out here: it was reported from the old system, so it does not come onto a tax return of this one.',
        ],
      };
      if (!filled)
        return {
          kind: 'ask',
          parts: [
            follows,
            {
              kind: 'facts',
              rows: (await soFar(view, thing, now)).map((value) => ({
                label: '',
                value,
              })),
            },
          ],
          starts: {},
          problem: null,
        };
      const { number = '', outstanding = '', currency = '' } = answers;
      if (!/[1-9]/u.test(outstanding) || outstanding.startsWith('-'))
        return {
          kind: 'refused',
          reason: 'unavailable',
          sentence: openingBillSentence('openItemCarryIn.amountNotPositive')!,
        };
      const { documentDateFieldId, dueDateFieldId } = found.binding;
      const [date, due] = await datesOf(view, thing, [
        documentDateFieldId,
        dueDateFieldId,
      ]);
      if (typeof date === 'string' && typeof due === 'string' && due < date)
        return {
          kind: 'refused',
          reason: 'unavailable',
          sentence: `It is due on ${due}, before its own date, ${date}.`,
        };
      // CURRENCY-1: what it comes to at home on that day, before the yes and bound by it.
      const asked: Abroad | null = now.day
        ? {
            company: thing.company!,
            currency: currency.trim().toUpperCase(),
            day: now.day,
            amount: outstanding,
            operationId: found.operationId,
          }
        : null;
      let worth: CurrencyWorth | null;
      try {
        worth = asked && (await worthAtHome(options.pool, view, asked));
      } catch (error) {
        const why = error instanceof Error && currencySentence(error.message);
        if (!why) throw error;
        return { kind: 'refused', reason: 'unavailable', sentence: why };
      }
      const agreed = {
        ...(worth && { worth }),
        operation: found.operationId,
        day: now.day,
        number,
        outstanding,
        currency,
      };
      return {
        kind: 'review',
        parts: [
          {
            kind: 'totals',
            rows: [
              {
                label: `${
                  found.item.side === 'credit'
                    ? LOWERS[found.item.direction]
                    : WORDS[found.item.direction].onto
                }${start ? ', against opening balances' : ''}`,
                amount: outstanding,
                currency,
              },
            ],
          },
          // Marked as a rate, so that a list of many says it before the yes too.
          ...(asked && worth
            ? [
                {
                  kind: 'follows' as const,
                  rate: true as const,
                  sentences: [worthWords(asked.currency, worth)],
                },
              ]
            : []),
          follows,
        ],
        moves: { currency, amount: outstanding },
        agreed,
        locks: null,
        run: async (yes) =>
          yes.stillAgreed(agreed)
            ? press(
                options,
                view,
                thing,
                found.operationId,
                {
                  recordId: thing.recordId,
                  expectedRevision: Number(answers.revision),
                  arguments: { mode: 'create', number, outstanding },
                },
                yes,
                asked && worth
                  ? { pool: options.pool, asked, worth }
                  : undefined,
              )
            : CHANGED,
      };
    },
  };
}

export function issueEngine(options: Acting): StepEngine {
  return {
    kind: 'issueBill',
    may: mayDo(options),
    async read(view, thing, answers, { filled }) {
      const found = operationOf(view, thing, answers);
      if (!found) return UNAVAILABLE;
      if (!filled || !thing.recordId)
        return { kind: 'ask', parts: [], starts: {}, problem: null };
      const { review } =
        await options.operationGateway.prepareIssueConfirmation(
          view as OperationView,
          found.operationId,
          thing.recordId,
          thing.company!,
          undefined,
          undefined,
          // The caller's one yes covers it: no token of its own leaves here.
          false,
        );
      const warnings = readByAPerson(review);
      const agreed = {
        operation: found.operationId,
        ...(warnings && { warnings }),
        columns: review.columns,
        rows: review.rows,
      };
      return {
        kind: 'review',
        parts: [
          {
            kind: 'table',
            title: review.summary,
            columns: review.columns.map((label) => ({ label: String(label) })),
            rows: review.rows.map((row) => row.map(String)),
          },
        ],
        ...(review.money && {
          moves: {
            currency: review.money.currency,
            amount: review.money.total,
          },
        }),
        agreed,
        locks: null,
        run: async (yes) =>
          yes.stillAgreed(agreed)
            ? press(options, view, thing, found.operationId, review.input, yes)
            : CHANGED,
      };
    },
  };
}

/** The record's own move, where no figure stands behind it. */
export function moveEngine(options: Acting): StepEngine {
  const moveOf = (view: RequestRuntimeView, thing: StepThing, id?: string) =>
    parsePinnedOperationCatalog(view.projections.operation.payload).find(
      (op) =>
        op.operationId === id &&
        op.lifecycle === 'active' &&
        op.effect.kind === 'transitionStateEffect' &&
        op.effect.entity.targetId === thing.entityId,
    );
  return {
    kind: 'move',
    async may(view, thing, { operation }) {
      const move = moveOf(view, thing, operation);
      return (
        move !== undefined &&
        (await options.operationGateway.previewTaskEligibility(
          view as OperationView,
          [move.operationId],
          thing.company,
        )) === 'eligible'
      );
    },
    async read(view, thing, answers, { filled }) {
      const move = moveOf(view, thing, answers.operation);
      if (!move) return UNAVAILABLE;
      // AI-WARNS-1: whoever says yes here reads them here.
      const looked =
        filled &&
        thing.recordId &&
        warnsBeforeMove(
          parsePinnedOperationCatalog(view.projections.operation.payload),
          move,
        )
          ? ([
              view as OperationView,
              move.operationId,
              thing.recordId,
              thing.company,
            ] as const)
          : null;
      // OUTSIDE-1-A4: words are agreed to on the page of the record alone.
      const words = looked
        ? wordsElsewhere(
            move.label ?? 'This action',
            await options.operationGateway.previewWords(...looked),
          )
        : null;
      if (words?.sure)
        return {
          kind: 'refused' as const,
          reason: 'refused' as const,
          sentence: words.sentence,
        };
      const warnings = looked
        ? [
            ...(await options.operationGateway.previewMoveWarnings(...looked)),
            ...(words ? [words.sentence] : []),
          ]
        : [];
      // CURRENCY-1: what a posting rule books at home on this step.
      const worth =
        filled && thing.recordId
          ? await options.operationGateway.previewRuleWorth(
              view as OperationView,
              move.operationId,
              thing.recordId,
              thing.company,
            )
          : null;
      const sentences = [...warnings, ...(worth === null ? [] : [worth])];
      const agreed = {
        operation: move.operationId,
        ...(warnings.length && { warnings }),
        ...(worth !== null && { worth }),
      };
      return filled
        ? {
            kind: 'review' as const,
            parts: sentences.length
              ? [{ kind: 'follows' as const, sentences }]
              : [],
            agreed,
            locks: null,
            run: async (yes: StepYes) =>
              !yes.stillAgreed(agreed)
                ? CHANGED
                : press(
                    options,
                    view,
                    thing,
                    move.operationId,
                    {
                      recordId: thing.recordId,
                      expectedRevision: Number(answers.revision),
                      ...(worth !== null && { [RULE_WORTH_SEEN]: worth }),
                    },
                    yes,
                  ),
          }
        : { kind: 'ask' as const, parts: [], starts: {}, problem: null };
    },
  };
}

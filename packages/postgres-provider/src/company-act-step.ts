/**
 * BOOKS-PARTS-1: the engine half of every act on a company as a whole
 * (`books-acts.ts`). One half for all of them: it finds the operation by its
 * capability, asks the review that operation has, and presses that same
 * operation with the key of the form. What an act means, what it refuses and
 * who may do it stay with the ledger; nothing here tells one act from another.
 * BOOKS-EASE-1: what the books know already is not asked (`books-act-asks.ts`).
 */
import type { Pool } from 'pg';

import {
  journalReversalsRead,
  type JournalReversals,
} from './journal-reversals.js';
import { reversalTriedWords } from './journal-reversal-words.js';
import {
  BOOKS_ACTS,
  type BooksAct,
} from '../../canonical-model/src/books-acts.js';
import { pickWords, tickedIn } from '../../canonical-model/src/ask-list.js';
import { tickTotals } from '../../canonical-model/src/amount-totals.js';
import { dayText } from '../../canonical-model/src/day-text.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  SpreadEndChoiceNeeded,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  bankCompletionTaskInputReview,
  bankDiscardTaskInputReview,
  bankLinePostTaskInputReview,
  bankMatchTaskInputReview,
  composedTaskInputReview,
} from './bank-completion-review.js';
import { accountNameReview } from './account-name-review.js';
import { bankDepositTaskInputReview } from './bank-deposit-review.js';
import { booksActAsks, type BooksAsked } from './books-act-asks.js';
import {
  pressAtWorth,
  wordsAtHome,
  worthAtHome,
  WorthChanged,
  type Abroad,
} from './worth-before-yes.js';
import { booksRefused, FIRST_DAY_STAYS } from './books-refused.js';
import { saysItWaits } from './ready-before.js';
import {
  duringPress,
  readyBeforePress,
  type ReadyBeforeGateway,
} from '../../runtime/src/ready-before-press.js';
import type { SourceRowsOfRecord } from './engine-source-list.js';
import { recordLabelFields } from './record-labels.js';
import { currencyTaskInputReview } from './currency-review.js';
import { fixedAssetTaskInputReview } from './fixed-asset-review.js';
import { intercompanyTaskInputReview } from './intercompany-review.js';
import { recordChoices } from './record-choices.js';
import {
  withRecordRead,
  withRecordWrite,
} from './record-writer-transaction.js';
import { foldedKey } from './row-matches.js';
import { stockSetupTaskInputReview } from './stock-setup-review.js';
import type {
  StepAnswers,
  StepAsking,
  StepChoice,
  StepEngine,
  StepPart,
  StepRefused,
  StepThing,
  StepYes,
} from './step-engines.js';

type Gateway = Pick<
  SemanticOperationGateway,
  | 'invoke'
  | 'previewTaskEligibility'
  | 'previewTickEligibility'
  | 'prepareIssueConfirmation'
>;
type Held = Parameters<Gateway['invoke']>[0];

interface Operation {
  readonly operationId: string;
  readonly readBackQueryId: string;
  /** The record type its company is. */
  readonly entityId: string;
}
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
const refused = (
  reason: string,
  more: Omit<StepRefused, 'kind' | 'reason'> = {},
): StepRefused => ({ kind: 'refused', reason, ...more });

/** The books' own reason, by its name; null for anything that is no refusal. */
const REASON =
  /^(?:ledger|bank|fixedAsset|recognition|intercompany|stockSetup|tax)\.[A-Za-z]+/u;
const refusalOf = (error: unknown): StepRefused | null => {
  for (
    let at: unknown = error, depth = 0;
    at instanceof Error && depth < 4;
    at = at.cause, depth += 1
  ) {
    const message = at.message.trim();
    if (message === 'ledger.unavailable') return refused('notAllowed');
    if (message === 'ledger.staleRevision') return refused('changed');
    // CLOSE-LIST-1: what the press waits for, in its own words.
    if (saysItWaits(at)) return refused('refused', { sentence: message });
    // A sentence for the person stands before the name it was made of.
    if (
      (at as { code?: unknown }).code === 'SEMANTIC_OPERATION_INPUT_INVALID' &&
      /[ ].*\.$/su.test(message)
    )
      return refused('refused', { sentence: message });
    if (REASON.test(message))
      return refused('refused', {
        named: message,
        sentence: booksRefused(at) ?? `The books refused it: ${message}`,
      });
  }
  return null;
};
/** The journals a close waits for, each a way to its page; without the read the
 * sentence alone says why. */
const closeWaitsFor = async (
  reversals: JournalReversals,
  view: RequestRuntimeView,
  company: string,
  why: StepRefused,
  through: string | undefined,
): Promise<StepRefused> => {
  if (!through || !/^ledger\.closeReversalDue: \d+$/u.test(why.named ?? ''))
    return why;
  const due = await reversals.due(view, company, through).catch(() => null);
  if (!due?.journals.length) return why;
  const more = due.total - due.journals.length;
  return {
    ...why,
    parts: [
      {
        kind: 'follows',
        title: 'What the close waits for',
        sentences: [
          ...due.journals.map((one) => [
            {
              entityId: one.entityId,
              recordId: one.recordId,
              label: `Journal entry ${String(one.entryNumber)}`,
              company,
            },
            `, to be reversed on ${one.reverseOn}${one.refused ? `. ${reversalTriedWords(one.refused)}` : ''}`,
          ]),
          ...(more > 0 ? [`And ${String(more)} more.`] : []),
        ],
      },
    ],
  };
};
/** How the ledger is asked whether a thing an act made is in use, and what its
 * answer is in words. */
const IN_USE: Readonly<
  Record<
    NonNullable<BooksAct['makes']>['thing'],
    {
      readonly asks: string;
      readonly says: (name: string, use: string) => string;
    }
  >
> = {
  account: {
    asks: 'SELECT platform.ledger_account_used($1::uuid,$2) AS used',
    says: (name, use) =>
      `Account ${name} is in use by now: ${use === 'entry' ? 'an entry stands on it' : 'the settings of the books name it'}. Switched off, whatever books on it would be refused.`,
  },
};
/** How the ledger is asked for a thing by its name, and whether it is the one the
 * answers describe, in words. */
const THERE: Readonly<
  Record<
    NonNullable<BooksAct['makes']>['thing'],
    {
      readonly asks: string;
      readonly same: (
        found: Readonly<Record<string, unknown>>,
        answers: StepAnswers,
      ) => string | null;
    }
  >
> = {
  account: {
    asks: 'SELECT platform.ledger_account_rests($1::uuid,ARRAY[$2::text])->0 AS found',
    same: ({ code, label, kind, active }, answers) =>
      active === true &&
      kind === answers.kind &&
      foldedKey(String(label)) === foldedKey(answers.label ?? '')
        ? `Account ${String(code)} “${String(label)}” is here already with this name and kind, so nothing is done.`
        : null,
  },
};
/** How the ledger is asked what holds something that all books rest on, and what
 * its answer is in words. */
interface Holding {
  readonly why: string;
  readonly count: number;
  readonly entries: readonly {
    readonly number: number;
    readonly day: string;
  }[];
}
const entriesTold = ({ count, entries }: Holding): readonly string[] =>
  entries.length
    ? [
        `In the books stands what does not go with this: ${entries.map(({ number, day }) => `journal entry ${String(number)} of ${day}`).join(', ')}${count > entries.length ? `, and ${String(count - entries.length)} more` : ''}.`,
      ]
    : [];
const HOLDS_ALL: Readonly<
  Record<
    NonNullable<BooksAct['holdsAll']>,
    {
      readonly asks: string;
      readonly says: (found: Holding) => string;
      /** What the company booked itself, where the thing itself stays. */
      readonly under: (found: Holding) => string;
    }
  >
> = {
  booksStart: {
    asks: 'SELECT platform.ledger_start_rests($1::uuid,$2::uuid[],$3) AS found',
    says: (found) =>
      [
        ...entriesTold(found),
        FIRST_DAY_STAYS[found.why] ?? `The books refused it: ${found.why}`,
      ].join(' '),
    under: (found) =>
      [
        ...entriesTold(found),
        'This company has booked something of its own beside what was brought in here, so all of it stays. One list alone can still be taken back on its own page.',
      ].join(' '),
  },
};
/** Long text (a pasted statement) is told by how much it is. */
const told = (value: string) =>
  value.length <= 400
    ? value
    : `${String(value.trim().split('\n').length)} rows`;

export function companyActEngines(options: {
  readonly pool: Pool;
  readonly operationGateway: Gateway;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: SemanticQueryGateway;
  /** The one reader of every source. */
  readonly rowsOfRecord: SourceRowsOfRecord;
  /** CLOSE-LIST-1: which lists an act waits for, asked before its yes. */
  readonly readyBefore: ReadyBeforeGateway;
}): readonly StepEngine[] {
  const { pool, operationGateway, mediation, queryGateway, rowsOfRecord } =
    options;
  const askedOf = booksActAsks({ pool, rowsOfRecord });
  const reversals = journalReversalsRead(pool);
  const reviews = composedTaskInputReview(
    stockSetupTaskInputReview(pool),
    bankCompletionTaskInputReview(pool),
    bankMatchTaskInputReview(pool),
    bankDiscardTaskInputReview(pool),
    bankDepositTaskInputReview(pool),
    bankLinePostTaskInputReview(pool),
    intercompanyTaskInputReview(pool),
    fixedAssetTaskInputReview(pool),
    currencyTaskInputReview(pool),
    accountNameReview(pool),
  );

  const operationOf = (
    view: RequestRuntimeView,
    { capabilityId }: BooksAct,
  ): Operation | null => {
    const found = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find(
      ({ lifecycle, effect }) =>
        lifecycle === 'active' &&
        effect.kind === 'registeredCapabilityEffect' &&
        effect.capability.targetId === capabilityId,
    );
    const query =
      found && registeredQueryFromPinnedView(view, found.readBackQueryId);
    return query
      ? {
          operationId: found.operationId,
          readBackQueryId: found.readBackQueryId,
          entityId: query.sourceEntityId,
        }
      : null;
  };
  /** By the person's own right, or by a tick of their role for that company; and
   * only who may open the company's record, as on its own page. */
  const wayIn = async (
    view: RequestRuntimeView,
    operation: Operation,
    company: string,
  ): Promise<'own' | 'tick' | null> => {
    const way = await rightTo(view, operation, company);
    return way && (await revisionOf(view, operation, company)) !== null
      ? way
      : null;
  };
  const rightTo = async (
    view: RequestRuntimeView,
    { operationId }: Operation,
    company: string,
  ): Promise<'own' | 'tick' | null> =>
    // Asked of no one company: the books' own rights are never those of a role
    // of one company, which has a way in by its tick and by nothing else.
    (await operationGateway.previewTaskEligibility(
      view as Held,
      [operationId],
      null,
    )) === 'eligible'
      ? 'own'
      : (await operationGateway.previewTickEligibility(
            view as Held,
            operationId,
            company,
          )) === 'eligible'
        ? 'tick'
        : null;
  /** The company of the page: the record itself where that is one. */
  const companyOf = (operation: Operation, thing: StepThing) =>
    thing.entityId === operation.entityId ? thing.recordId : thing.company;
  const own = async (
    view: RequestRuntimeView,
    operation: Operation,
    chosen: readonly string[],
  ): Promise<readonly StepChoice[]> => {
    const seen = await recordChoices(
      queryGateway,
      view,
      operation.entityId,
      [],
      chosen,
    );
    const may = await Promise.all(
      seen.map(({ id }) => wayIn(view, operation, id)),
    );
    return seen.filter((_, at) => may[at] !== null);
  };
  /** Asked once for all the buttons of one request. */
  type Read = {
    readonly revision: number;
    readonly values: Readonly<Record<string, unknown>>;
  } | null;
  const records = new WeakMap<RequestRuntimeView, Map<string, Promise<Read>>>();
  const recordOf = (
    view: RequestRuntimeView,
    operation: Operation,
    company: string,
  ): Promise<Read> => {
    const known = records.get(view) ?? new Map<string, never>();
    records.set(view, known);
    const read = known.get(company) ?? readRecord(view, operation, company);
    known.set(company, read);
    return read;
  };
  const revisionOf = async (
    ...of: Parameters<typeof recordOf>
  ): Promise<number | null> => (await recordOf(...of))?.revision ?? null;
  /** The code the books know a company by, as this person may read it. */
  const codeOf = async (
    view: RequestRuntimeView,
    operation: Operation,
    company: string,
  ): Promise<string> => {
    const { code } = recordLabelFields(view as never, operation.entityId);
    const read = code && (await recordOf(view, operation, company));
    return String((read && read.values[code]) || company);
  };
  const readRecord = async (
    view: RequestRuntimeView,
    operation: Operation,
    company: string,
  ): Promise<Read> => {
    const scope = registeredQueryFromPinnedView(
      view,
      operation.readBackQueryId,
    )?.legalEntityScope;
    try {
      const read = await queryGateway.invoke(
        view as Held,
        {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: operation.readBackQueryId,
          arguments: {
            recordId: company,
            ...(scope && {
              [scope.operand.parameterId]:
                scope.cardinality === 'exactlyOne' ? company : [company],
            }),
          },
        } as never,
      );
      const [record] = read.records;
      return record
        ? { revision: record.revision, values: record.values }
        : null;
    } catch (error) {
      if (error instanceof SemanticQueryPolicyDeniedError) return null;
      throw error;
    }
  };
  /** The act as a review of its operation knows it: an input by its argument. */
  const asTask = (act: BooksAct, { operationId }: Operation) => ({
    steps: [
      {
        operation: { targetId: operationId },
        bindings: argumentsOf(act).map((id) => ({
          path: ['arguments', id],
          value: { source: 'input', inputId: id },
        })),
      },
    ],
  });
  const argumentsOf = ({ asks, found = [], pages, joins }: BooksAct) => [
    ...asks.flatMap(({ id }) => (id === joins?.from ? [] : [id])),
    ...found.map(({ id }) => id),
    ...(pages ? [pages] : []),
  ];

  /** What the ledger proposes by itself, or why there is nothing. */
  const proposal = async (
    view: RequestRuntimeView,
    { operationId }: Operation,
    company: string,
    ends: string | undefined,
  ) => {
    const { review } = await operationGateway.prepareIssueConfirmation(
      view as Held,
      operationId,
      company,
      company,
      undefined,
      undefined,
      false,
      ends,
    );
    return {
      abroad: null,
      input: review.input as Readonly<Record<string, ImmutableJsonValue>>,
      parts: [
        {
          kind: 'table',
          title: review.summary,
          columns: review.columns.map((label, at) => ({
            label,
            ...(at > 0 && { figures: true as const }),
          })),
          rows: review.rows,
        },
      ] satisfies StepPart[],
    };
  };
  /** What a person filled in, as its review reads it and works out the rest. */
  const filledIn = async (
    view: RequestRuntimeView,
    act: BooksAct,
    operation: Operation,
    company: string,
    answers: StepAnswers,
    /** What a person picked is called, by the question. */
    named: StepAnswers,
  ) => {
    const { asks: every, found = [], pages, says, joins } = act;
    const asks = every.filter(({ id }) => id !== joins?.from);
    let inputs: Record<string, string> = Object.fromEntries(
      asks.map(({ id }) => [id, answers[id] ?? '']),
    );
    const task = asTask(act, operation);
    const shown = new Map<string, string[]>();
    const notices: string[] = [];
    let books: Abroad | undefined;
    const tables: StepPart[] = [];
    let bound: Readonly<Record<string, string>> = {};
    for (let page = 1, last = 1; page <= last; page += 1) {
      const seen = await reviews.review(view, task, company, {
        ...inputs,
        ...(pages && { [pages]: String(page) }),
      });
      if (seen?.kind === 'refused')
        return refused('refused', { sentence: seen.message });
      if (!seen) break;
      bound = seen.inputs;
      if (seen.books)
        books = {
          company,
          ...seen.books,
          operationId: operation.operationId,
        };
      for (const [id, words] of Object.entries(seen.shown)) {
        const before = shown.get(id) ?? [];
        // The same words on every page are said once.
        if (!before.includes(words)) shown.set(id, [...before, words]);
      }
      if (seen.notice && !notices.includes(seen.notice))
        notices.push(seen.notice);
      if (seen.table)
        tables.push({
          kind: 'table',
          title: seen.table.summary,
          columns: seen.table.columns.map((label) => ({ label })),
          rows: seen.table.rows,
        });
      // The next page is of the same review: it takes what this one gave.
      if (pages) {
        last = Number(/ of (\d+)$/u.exec(seen.shown[pages] ?? '')?.[1] ?? 1);
        inputs = { ...inputs, ...seen.carried };
      }
    }
    for (const { id, follows } of asks)
      if (follows && inputs[id]) notices.push(follows);
    // CURRENCY-1: what it books is worth this at home, before the yes and bound by it.
    const worth = books ? await worthAtHome(pool, view, books) : null;
    if (books) notices.push(...wordsAtHome(books.currency, worth));
    const revision = await revisionOf(view, operation, company);
    if (revision === null) return refused('notFound');
    const all: Readonly<Record<string, string>> = { ...inputs, ...bound };
    const nameOf = (id: string) => (shown.get(id) ?? []).join(' ');
    return {
      abroad: books && worth ? { asked: books, worth } : null,
      input: {
        recordId: company,
        expectedRevision: revision,
        arguments: {
          ...Object.fromEntries(
            [...asks, ...found].map(({ id }) => [id, all[id] || null]),
          ),
          ...says,
        },
      },
      parts: [
        {
          kind: 'facts' as const,
          rows: [
            ...asks.flatMap(({ id, label, type, none }) =>
              all[id]
                ? [
                    {
                      label,
                      value:
                        nameOf(id) ||
                        named[id] ||
                        (type === 'day'
                          ? dayText(all[id])
                          : type === 'yesNo'
                            ? all[id] === 'yes'
                              ? 'Yes'
                              : 'No'
                            : told(all[id])),
                    },
                  ]
                : nameOf(id) || none
                  ? [{ label, value: nameOf(id) || none! }]
                  : [],
            ),
            ...found.flatMap(({ id, label }) =>
              nameOf(id) || all[id]
                ? [{ label, value: nameOf(id) || all[id]! }]
                : [],
            ),
          ],
        },
        ...tables,
        ...(notices.length
          ? [{ kind: 'follows' as const, sentences: notices }]
          : []),
      ] satisfies StepPart[],
    };
  };

  /** `run`: what the act set stays, and that run of a set asks; null: it goes. */
  const holding = async (
    view: RequestRuntimeView,
    what: NonNullable<BooksAct['holdsAll']>,
    thing: StepThing,
    going: ReadonlySet<string>,
    run: string | null,
  ): Promise<Holding | null> => {
    const { rows } = await withRecordRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        client.query<{ found: Holding | null }>(HOLDS_ALL[what].asks, [
          thing.company,
          [...going],
          run,
        ]),
    );
    return rows[0]?.found ?? null;
  };

  return BOOKS_ACTS.map((act): StepEngine =>
    Object.freeze({
      kind: act.kind,
      may: async (view, thing, { company }) => {
        const operation = operationOf(view, act);
        if (!operation) return false;
        const one = company || companyOf(operation, thing);
        return one
          ? (await wayIn(view, operation, one)) !== null
          : (await own(view, operation, [])).length > 0;
      },
      companies: async (view) => {
        const operation = operationOf(view, act);
        return operation
          ? (await own(view, operation, [])).map(({ id }) => id)
          : [];
      },
      ...(act.holdsAll && {
        stays: async (view, thing, _own, going) => {
          const found = await holding(view, act.holdsAll!, thing, going, null);
          return found ? HOLDS_ALL[act.holdsAll!].says(found) : null;
        },
        staysUnder: async (view, thing, run) => {
          const found = await holding(
            view,
            act.holdsAll!,
            thing,
            new Set(),
            run,
          );
          return found ? HOLDS_ALL[act.holdsAll!].under(found) : null;
        },
      }),
      ...(act.makes && {
        usedBy: async (view, thing, answers) => {
          const { thing: what, by } = act.makes!;
          const name = answers[by] ?? '';
          const { rows } = await withRecordWrite(
            pool,
            trustedContextForRequestRuntimeView(view),
            (client) =>
              client.query<{ used: string | null }>(IN_USE[what].asks, [
                answers.company ?? thing.company,
                name,
              ]),
          );
          const used = rows[0]?.used;
          return used ? IN_USE[what].says(name, used) : null;
        },
        standsAlready: async (view, thing, answers) => {
          const { thing: what, by } = act.makes!;
          const { rows } = await withRecordRead(
            pool,
            trustedContextForRequestRuntimeView(view),
            (client) =>
              client.query<{ found: Record<string, unknown> | null }>(
                THERE[what].asks,
                [answers.company ?? thing.company, answers[by] ?? ''],
              ),
          );
          const found = rows[0]?.found;
          return found ? THERE[what].same(found, answers) : null;
        },
      }),
      async read(view, thing, answers, { filled, named = {}, settled }) {
        const operation = operationOf(view, act);
        if (!operation) return refused('unavailable');
        const known = (company: string) =>
          askedOf(act, {
            view,
            company,
            answers,
            companies: async () =>
              recordChoices(queryGateway, view, operation.entityId, [], []),
          });
        /** What the act's own review offers to pick from, where it does. */
        const pickedFor = (company: string) =>
          reviews.offers(view, asTask(act, operation), company);
        type Picked = Awaited<ReturnType<typeof pickedFor>>;
        const choicesOf = (
          picked: Picked,
        ): Readonly<Record<string, readonly StepChoice[]>> =>
          Object.fromEntries(
            Object.entries(picked?.inputs ?? {}).map(
              ([id, { options: of }]) => [
                id,
                of.map(({ value, ...one }) => ({ id: value, ...one })),
              ],
            ),
          );
        /** What its own review lists only a part of. */
        const writtenToo = (picked: Picked): readonly string[] =>
          Object.entries(picked?.inputs ?? {}).flatMap(([id, one]) =>
            one.typed ? [id] : [],
          );
        const asking = async (
          problem: string | null,
          choices: StepAsking['choices'] = {},
          problemAt?: string,
        ): Promise<StepAsking> => {
          const here = companyOf(operation, thing);
          const companies = await own(
            view,
            operation,
            [here, answers.company].flatMap((id) => (id ? [id] : [])),
          );
          const company =
            answers.company ||
            companies.find(({ id }) => id === here)?.id ||
            (companies.length === 1 ? companies[0]!.id : '');
          const offered = company
            ? await reviews.suggestions(view, asTask(act, operation), company)
            : null;
          // What is waiting, by name, where the act picks from it.
          const picked = company ? await pickedFor(company) : null;
          const none = Object.entries(picked?.inputs ?? {}).find(
            ([, { options: of }]) => !of.length,
          )?.[0];
          const now: BooksAsked | null = company ? await known(company) : null;
          return {
            kind: 'ask',
            parts: [],
            hints: [
              ...(picked
                ? // Beside the question it leaves without a choice.
                  [none ? { ask: none, says: picked.note } : picked.note]
                : []),
              ...(now?.hints ?? []),
            ],
            starts: { ...now?.starts, ...(company && { company }) },
            partly: [...(now?.partly ?? []), ...writtenToo(picked)],
            choices: {
              company: companies,
              ...now?.choices,
              ...choicesOf(picked),
              ...Object.fromEntries(
                Object.entries(offered ?? {}).map(([id, labels]) => [
                  id,
                  labels.map((label) => ({ id: label, label })),
                ]),
              ),
              ...choices,
            },
            // What the books know is not asked, and stands there in words.
            closed: {
              ...Object.fromEntries(
                Object.entries(now?.known ?? {}).map(([id, { says }]) => [
                  id,
                  says,
                ]),
              ),
              ...(act.adds &&
                picked && {
                  [act.adds.as]: 'It is what the ticked rows come to.',
                }),
            },
            problem,
            ...(problemAt && { problemAt }),
          };
        };
        if (!filled) return asking(null);
        const { company = '', ends } = answers;
        const way = await wayIn(view, operation, company);
        if (way === null) return refused('notAllowed');
        const [name] = await recordChoices(
          queryGateway,
          view,
          operation.entityId,
          [],
          [company],
        ).then((all) => all.filter(({ id }) => id === company));
        const now = act.proposed ? null : await known(company);
        // One pick that names an entry and its line names both, once.
        if (act.splits) {
          const { of, as } = act.splits;
          const given = answers[of] ?? '';
          const [, line] = /^\d+:(\d+)$/u.exec(given) ?? [];
          if (given.includes(':') && (!line || (answers[as] || line) !== line))
            return asking(
              line
                ? `“${given}” says line ${line} and “${answers[as]!}” stands beside it. Choose again.`
                : `“${given}” is no entry and line. Write it such as 12:3.`,
              {},
              of,
            );
        }
        if (now?.needs) return asking(now.needs.says, {}, now.needs.ask);
        if (act.oneOf?.every((id) => !answers[id]))
          return asking(
            'Tick at least one line, or go back.',
            {},
            act.oneOf[0],
          );
        // What was not asked is what the books knew; what was sent all the same
        // is sent on, and they judge it.
        const all: Record<string, string> = { ...answers };
        for (const [id, { value }] of Object.entries(now?.known ?? {}))
          if (!settled || answers[id] === undefined)
            all[id] = answers[id] || value;
        if (act.alone && answers[act.alone])
          for (const [id, start] of Object.entries(now?.starts ?? {}))
            if (id !== act.alone && all[id] === start) all[id] = '';
        if (act.joins)
          all[act.joins.of] = [all[act.joins.of], all[act.joins.from]]
            .filter(Boolean)
            .join(',');
        const calls: Record<string, string> = { ...named };
        for (const { id, company: other, agrees, options: of } of act.asks) {
          if (of && all[id]) calls[id] ??= of[all[id]] ?? all[id];
          if (other && UUID.test(all[id] ?? '')) {
            const [one] = (
              await recordChoices(
                queryGateway,
                view,
                operation.entityId,
                [],
                [all[id]!],
              )
            ).filter((each) => each.id === all[id]);
            calls[id] = one?.label ?? all[id]!;
            all[id] = await codeOf(view, operation, all[id]!);
          }
          if (!agrees || !now?.without) continue;
          if (all[id] !== 'yes')
            return asking(
              `${now.without.says} Say yes to go on without ${/^1 /u.test(now.without.says) ? 'it' : 'them'}.`,
              {},
              id,
            );
          all[id] = now.without.digest;
          calls[id] = now.without.says;
        }
        // What was picked is called as it stands on its list at this moment, and
        // the yes is to those words: another line under the same number is
        // another yes, and one that is there no more is none.
        const picked = act.proposed ? null : await pickedFor(company);
        const offers = { ...now?.choices, ...choicesOf(picked) };
        const partly = [...(now?.partly ?? []), ...writtenToo(picked)];
        const words: Record<string, string> = {};
        for (const {
          id,
          label,
          type,
          from,
          company: other,
          options,
        } of act.asks) {
          const list = offers[id];
          if (
            !list?.length ||
            !answers[id] ||
            other ||
            options ||
            !['choice', 'several'].includes(type ?? '')
          )
            continue;
          const said = tickedIn(answers[id]).map((one) => {
            // An entry and its line may come apart, as two answers.
            const { of, as } = act.splits ?? {};
            const whole =
              as && id === of && !one.includes(':')
                ? `${one}:${answers[as] || '1'}`
                : one;
            const there = list.find((each) => each.id === whole);
            // What an account holds may move; what was picked did not.
            return there && (from ? there.label : pickWords(there));
          });
          if (said.some((one) => one === undefined) && !partly.includes(id))
            // An account without a statement is the ledger's own to refuse.
            if (from) continue;
            else
              return asking(
                `What was chosen for “${label}” is not there any more. Choose again.`,
                {},
                id,
              );
          words[id] = said
            .map((one, at) => one ?? tickedIn(answers[id]!)[at]!)
            .join('; ');
          calls[id] = words[id];
        }
        if (act.splits && all[act.splits.of]?.includes(':')) {
          const [first = '', second = ''] = all[act.splits.of]!.split(':');
          all[act.splits.of] = first;
          all[act.splits.as] = answers[act.splits.as] || second;
        } else if (act.splits && all[act.splits.of])
          all[act.splits.as] = answers[act.splits.as] || '1';
        if (act.adds && !all[act.adds.as]) {
          const ticks = tickedIn(all[act.adds.of] ?? '');
          const sums = tickTotals(
            (choicesOf(await pickedFor(company))[act.adds.of] ?? []).flatMap(
              ({ id, amount }) =>
                amount && ticks.includes(id)
                  ? [
                      {
                        value: amount.value,
                        unit: amount.currency,
                        money: true,
                      },
                    ]
                  : [],
            ),
          );
          // Over two currencies there is no one total; the review says so.
          all[act.adds.as] = sums[0]?.value ?? '';
        }
        let found: Exclude<Awaited<ReturnType<typeof filledIn>>, StepRefused>;
        try {
          const seen = act.proposed
            ? await proposal(view, operation, company, ends || undefined)
            : await filledIn(view, act, operation, company, all, calls);
          if ('kind' in seen) return seen;
          found = seen as typeof found;
        } catch (error) {
          if (error instanceof SpreadEndChoiceNeeded)
            return asking(
              'No month is due. A cost can be booked to its end now: choose which.',
              {
                ends: error.choices.map(({ recordId, words }) => ({
                  id: recordId,
                  label: words,
                })),
              },
            );
          const why = refusalOf(error);
          if (why) return why;
          throw error;
        }
        const { input, parts, abroad } = found;
        const { operationId } = operation;
        const ready = readyBeforePress(view, operationId)
          ? await options.readyBefore.standing(view, {
              operationId,
              recordId: company,
              company,
              input,
            })
          : null;
        return {
          kind: 'review',
          ...(ready && { waits: { operationId, company, ready } }),
          parts: [
            {
              kind: 'facts',
              rows: [{ label: 'Company', value: name?.label ?? company }],
            },
            ...parts,
            ...(now?.notices?.length
              ? [
                  {
                    kind: 'follows' as const,
                    title: 'Read this first',
                    sentences: now.notices,
                  },
                ]
              : []),
          ],
          agreed: {
            input,
            picked: words,
            ...(abroad && { worth: abroad.worth }),
          },
          // The ledger finds what it locks under its own first lock.
          locks: null,
          run: async ({ requestKey, past = [] }: StepYes) => {
            try {
              const press = async (own: RequestRuntimeView) => {
                const pressed =
                  way === 'tick'
                    ? mediation.issueTickPress(own as Held, company)
                    : mediation.issueInvocation(own as Held, 'UI', company);
                // The yes is to what is gone past too, so its grant is given
                // inside that press.
                const confirmationGrant = await duringPress(
                  {
                    view: own,
                    operationId,
                    input: input as never,
                    past,
                    byPerson: true,
                  },
                  () =>
                    Promise.resolve(
                      mediation.issueConfirmationGrant(
                        own as Held,
                        operationId,
                        input as never,
                      ),
                    ),
                );
                return operationGateway.invoke(
                  own as Held,
                  {
                    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId,
                    input: input as never,
                    idempotencyKey: requestKey,
                    confirmationGrant,
                  },
                  past.length
                    ? mediation.goingPast(own as Held, pressed, past)
                    : pressed,
                );
              };
              const done = await (abroad
                ? pressAtWorth(
                    pool,
                    view,
                    requestKey,
                    abroad.asked,
                    abroad.worth,
                    press,
                  )
                : press(view));
              if (done.outcome !== 'succeeded') return refused('unavailable');
            } catch (error) {
              if (error instanceof WorthChanged)
                return refused('changed', { sentence: error.sentence });
              const why = refusalOf(error);
              if (why)
                return closeWaitsFor(
                  reversals,
                  view,
                  company,
                  why,
                  answers.date,
                );
              throw error;
            }
            return {
              kind: 'done',
              says: [`Done: ${name?.label ?? 'the company'}.`],
            };
          },
        };
      },
    } satisfies StepEngine),
  );
}

/**
 * BOOKS-PARTS-1: the engine half of every act on a company as a whole
 * (`books-acts.ts`). One half for all of them: it finds the operation by its
 * capability, asks the review that operation has, and presses that same
 * operation with the key of the form. What an act means, what it refuses and
 * who may do it stay with the ledger; nothing here tells one act from another.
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
  bankMatchTaskInputReview,
  composedTaskInputReview,
} from './bank-completion-review.js';
import { bankDepositTaskInputReview } from './bank-deposit-review.js';
import { booksRefused, FIRST_DAY_STAYS } from './books-refused.js';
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
const HOLDS_ALL: Readonly<
  Record<
    NonNullable<BooksAct['holdsAll']>,
    { readonly asks: string; readonly says: (found: Holding) => string }
  >
> = {
  booksStart: {
    asks: 'SELECT platform.ledger_start_rests($1::uuid,$2::uuid[]) AS found',
    says: ({ why, count, entries }) =>
      [
        ...(entries.length
          ? [
              `In the books stands what does not go with this: ${entries.map(({ number, day }) => `journal entry ${String(number)} of ${day}`).join(', ')}${count > entries.length ? `, and ${String(count - entries.length)} more` : ''}.`,
            ]
          : []),
        FIRST_DAY_STAYS[why] ?? `The books refused it: ${why}`,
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
}): readonly StepEngine[] {
  const { pool, operationGateway, mediation, queryGateway } = options;
  const reversals = journalReversalsRead(pool);
  const reviews = composedTaskInputReview(
    stockSetupTaskInputReview(pool),
    bankCompletionTaskInputReview(pool),
    bankMatchTaskInputReview(pool),
    bankDepositTaskInputReview(pool),
    intercompanyTaskInputReview(pool),
    fixedAssetTaskInputReview(pool),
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
  const revisions = new WeakMap<
    RequestRuntimeView,
    Map<string, Promise<number | null>>
  >();
  const revisionOf = (
    view: RequestRuntimeView,
    operation: Operation,
    company: string,
  ): Promise<number | null> => {
    const known = revisions.get(view) ?? new Map<string, never>();
    revisions.set(view, known);
    const read = known.get(company) ?? readRevision(view, operation, company);
    known.set(company, read);
    return read;
  };
  const readRevision = async (
    view: RequestRuntimeView,
    operation: Operation,
    company: string,
  ): Promise<number | null> => {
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
      return read.records[0]?.revision ?? null;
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
  const argumentsOf = ({ asks, found = [], pages }: BooksAct) => [
    ...asks.map(({ id }) => id),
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
  ) => {
    const { asks, found = [], pages, says } = act;
    let inputs: Record<string, string> = Object.fromEntries(
      asks.map(({ id }) => [id, answers[id] ?? '']),
    );
    const task = asTask(act, operation);
    const shown = new Map<string, string[]>();
    const notices: string[] = [];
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
    const revision = await revisionOf(view, operation, company);
    if (revision === null) return refused('notFound');
    const all: Readonly<Record<string, string>> = { ...inputs, ...bound };
    const nameOf = (id: string) => (shown.get(id) ?? []).join(' ');
    return {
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
            ...asks.flatMap(({ id, label, none }) =>
              all[id]
                ? [{ label, value: nameOf(id) || told(all[id]) }]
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
          const { asks, says } = HOLDS_ALL[act.holdsAll!];
          const { rows } = await withRecordRead(
            pool,
            trustedContextForRequestRuntimeView(view),
            (client) =>
              client.query<{ found: Holding | null }>(asks, [
                thing.company,
                [...going],
              ]),
          );
          const found = rows[0]?.found;
          return found ? says(found) : null;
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
      async read(view, thing, answers, { filled }) {
        const operation = operationOf(view, act);
        if (!operation) return refused('unavailable');
        const asking = async (
          problem: string | null,
          choices: StepAsking['choices'] = {},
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
          const picked = company
            ? await reviews.offers(view, asTask(act, operation), company)
            : null;
          return {
            kind: 'ask',
            parts: [],
            ...(picked && { hints: [picked.note] }),
            starts: { ...(company && { company }) },
            choices: {
              company: companies,
              ...Object.fromEntries(
                Object.entries(picked?.inputs ?? {}).map(
                  ([id, { options }]) => [
                    id,
                    options.map(({ value, label }) => ({ id: value, label })),
                  ],
                ),
              ),
              ...Object.fromEntries(
                Object.entries(offered ?? {}).map(([id, labels]) => [
                  id,
                  labels.map((label) => ({ id: label, label })),
                ]),
              ),
              ...choices,
            },
            problem,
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
        let found: Exclude<Awaited<ReturnType<typeof filledIn>>, StepRefused>;
        try {
          const seen = act.proposed
            ? await proposal(view, operation, company, ends || undefined)
            : await filledIn(view, act, operation, company, answers);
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
        const { input, parts } = found;
        return {
          kind: 'review',
          parts: [
            {
              kind: 'facts',
              rows: [{ label: 'Company', value: name?.label ?? company }],
            },
            ...parts,
          ],
          agreed: input,
          // The ledger finds what it locks under its own first lock.
          locks: null,
          run: async ({ requestKey }: StepYes) => {
            try {
              const done = await operationGateway.invoke(
                view as Held,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId: operation.operationId,
                  input: input as never,
                  idempotencyKey: requestKey,
                  confirmationGrant: mediation.issueConfirmationGrant(
                    view as Held,
                    operation.operationId,
                    input as never,
                  ),
                },
                way === 'tick'
                  ? mediation.issueTickPress(view as Held, company)
                  : mediation.issueInvocation(view as Held, 'UI', company),
              );
              if (done.outcome !== 'succeeded') return refused('unavailable');
            } catch (error) {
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

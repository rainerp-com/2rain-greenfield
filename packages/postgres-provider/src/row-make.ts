/**
 * BANK-RULES-1: something is made of one row of a source, and taken back. The
 * rules stand in the design (`row-rule.ts`); this half reads the row, finds which
 * of them fits, works out every value and every cent, and then makes the record,
 * its lines and the rule's acts by the operations a person would press, ties the
 * row to it (`row-hosts.ts`) and keeps that it was made, all in one transaction or
 * nothing. A review tries exactly that and undoes it, so what the books would
 * refuse is read before the yes. It names no source, no type and no bank.
 */
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

import { canonicalizeAndHash } from '../../canonical-model/src/index.js';
import type { ProvidedSource } from '../../canonical-model/src/engine-sources.js';
import type { Json } from '../../canonical-model/src/record-fact.js';
import {
  archiveOf,
  createOf,
  fitsRows,
  rowActs,
  type RowAct,
  type RowField,
  type RowRule,
} from '../../canonical-model/src/row-rule.js';
import {
  ofFitRow,
  ROW_FITS_SOURCE,
  ROW_MAKES_SOURCE,
} from '../../canonical-model/src/row-make-ids.js';
import { RULE_WORTH_SEEN } from '../../canonical-model/src/currency-words.js';
import { startingValues } from '../../canonical-model/src/starting-value-schema.js';
import { chosenWords } from '../../canonical-model/src/starting-value.js';
import { declaresJournalCostObject } from '../../canonical-model/src/ledger-cost-object.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { warnsBeforeMove } from '../../operations-agent/src/catalog.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  readByAPerson,
  type Warned,
} from '../../runtime/src/review-warnings.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { booksRefused } from './books-refused.js';
import { storageOf } from './charge-so-far.js';
import type { SourceRowsOfRecord } from './engine-source-list.js';
import { fieldLabel, linkLabel, optionLabel } from './page-labels.js';
import { recordChoices } from './record-choices.js';
import {
  commitConfirmedSteps,
  rehearseConfirmedSteps,
  withConfirmedStepRequest,
  withRecordWrite,
} from './record-writer-transaction.js';
import {
  type BookRowsItself,
  type LimitsOf,
  rowsAtOnce,
} from './row-make-all.js';
import { bookedBefore, learntRules } from './row-rule-learnt.js';
import { readsBalance, waitsOf, type RowWait } from './row-rule-waits.js';
import { RowRefusal, type RowHost, type RowMade } from './row-hosts.js';
import {
  dayMoved,
  fittingRow,
  judged,
  NOT_SPLIT,
  placesOf,
  readRow,
  shownCents,
  splitRow,
  storedCents,
  valueFor,
  type RowRead,
} from './row-rule-judge.js';
import type {
  FormReceipts,
  StepAnswers,
  StepAsking,
  StepDone,
  StepEngine,
  StepPart,
  StepReading,
  StepRefused,
  StepThing,
} from './step-engines.js';

/** Everything that is made, worked out and not written yet. */
export interface RowPlan {
  readonly rule: RowRule;
  readonly entityId: string;
  readonly day: string | null;
  readonly fields: Readonly<Record<string, string>>;
  readonly lines: readonly {
    readonly cents: bigint;
    readonly fields: Readonly<Record<string, string>>;
  }[];
  readonly acts: readonly RowAct[];
  /** What a part was worked out from, as it stood at the end of that day. */
  readonly figures: readonly {
    readonly part: number;
    readonly of: string;
    readonly day: string | null;
    readonly cents: bigint;
  }[];
}

const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});
const isLink = (id: string) => id.includes(':relation.');

const CLOSED_WORDS = 'The books are closed through ';
const CLOSED = /^ledger\.closedBooks: (\d{4}-\d{2}-\d{2})/u;
/** What a refusal of the books, of a record or of a host says to a person. */
export function rowRefusal(error: unknown): StepRefused | null {
  for (
    let at: unknown = error, depth = 0;
    at instanceof Error && depth < 6;
    at = at.cause, depth += 1
  ) {
    if (at instanceof RowRefusal) return refused(at.reason, at.sentence);
    switch ((at as { readonly code?: unknown }).code) {
      case 'SEMANTIC_OPERATION_POLICY_DENIED':
        return refused('notAllowed');
      case 'MODULE_REVISION_CONFLICT':
        return refused('changed');
      case 'MODULE_ARCHIVE_RESTRICTED':
        return refused(
          'refused',
          'Something hangs on what was made, such as lines that were typed on it. Remove that first, on its own page, then undo it here. Nothing was done.',
        );
      // BATCH-302: what the company's own rule on the move waits for, in the
      // words the press on its page uses: a paper, a photo, words to agree to.
      case 'MODULE_TRANSITION_GUARD_REFUSED':
        return refused(
          'refused',
          at.message.replace(/ Nothing was changed\./u, ' Nothing was done.'),
        );
      // Its type posts by a rule of the company, which says why it refuses.
      case 'MODULE_POSTING_RULE_REFUSED':
        return refused(
          'refused',
          at.message.startsWith('This record is posted.')
            ? 'What was made is in the books. If its entry is matched, undo that match, then turn the record back on its own page, then undo it here. Nothing was done.'
            : `${at.message} Nothing was done.`,
        );
      case 'MODULE_OPERATION_PRECONDITION_REFUSED':
        return refused(
          'refused',
          'What was made is in a stage where this step is not allowed. If it was posted for good, such as goods that came in, it stands and holds its row. Else move it back first, on its own page. Nothing was done.',
        );
    }
    const message = at.message.trim();
    const day = CLOSED.exec(message)?.[1];
    if (day)
      return refused(
        'refused',
        `${CLOSED_WORDS}${day}. The first open day is ${dayAfter(day)}: name that one or a later one, or ask who may to open that month again. Nothing was done.`,
      );
    switch (message.split(':')[0]) {
      case 'rowMake.taken':
        return refused('taken');
      case 'rowMake.undone':
        return refused('refused', 'This was undone already.');
      case 'rowMake.asksAPerson':
      case 'bank.asksAPerson':
        return refused(
          'refused',
          'A person is asked for this one here: the rule may not go alone in this company, or what it would have done was not looked at for it. Nothing was done.',
        );
      case 'rowMake.refused':
      case 'ledger.unavailable':
        return refused('notAllowed');
      case 'rowMake.notTakenBack':
      case 'rowMake.notTied':
      case 'ledger.previewChanged':
      case 'ledger.staleRevision':
      case 'bank.lineTaken':
        return refused('changed');
      case 'ledger.accountInactive':
      case 'ledger.accountUnavailable':
        return refused(
          'refused',
          'One of the accounts is not in use in this company. Look at the numbers, or use the account again. Nothing was done.',
        );
      case 'ledger.beforeBooksStart':
        return refused(
          'refused',
          'The books of this company start later than that day. Nothing was done.',
        );
      case 'ledger.controlRoleRefused':
        return refused(
          'refused',
          'One of the accounts is kept by its own papers (what customers owe, what you owe suppliers), so nothing is booked on it by hand. Match the line with the paper instead.',
        );
      case 'bank.entryAfterPeriod':
        return refused(
          'refused',
          'The entry would be later than your company allows after the day of the line. How many days that may be is said in Customize, where a match with the bank is set up. Nothing was done.',
        );
      case 'bank.entryFinished':
      case 'bank.entryFinishedReopen':
      case 'bank.reconciliationLocked':
        return refused(
          'refused',
          'It is on a bank statement that is finished. Reopen the statement first. Nothing was done.',
        );
    }
  }
  const books = booksRefused(error);
  return books ? refused('refused', books) : null;
}

/** What a record type is called, for a person. */
export const typeLabel = (
  view: RequestRuntimeView,
  entityId: string,
): string => {
  const found = (
    view.projections.surface.payload as {
      readonly surfaces?: readonly {
        readonly surfaceId: string;
        readonly label?: unknown;
      }[];
    }
  ).surfaces?.find(
    ({ surfaceId }) =>
      surfaceId === `${entityId.replace(':entity.', ':surface.')}_detail`,
  )?.label;
  return typeof found === 'string'
    ? found.replace(/\s+(?:detail|form|list)$/iu, '')
    : entityId.replace(/^.*:entity\.(?:custom_)?/u, '').replaceAll('_', ' ');
};

export function rowMakeEngines(options: {
  readonly pool: Pool;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    | 'invoke'
    | 'previewTaskEligibility'
    | 'prepareIssueConfirmation'
    | 'previewMoveWarnings'
    | 'previewRuleWorth'
    | 'reviewWorth'
    | 'proposeChoices'
  >;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: SemanticQueryGateway;
  readonly rowsOf: SourceRowsOfRecord;
  readonly receipts: FormReceipts;
  readonly hosts: readonly RowHost[];
  readonly limitsNow: LimitsOf;
  /** The act that writes the opposite of a posted record. */
  readonly reverses: () => StepEngine | null;
}): {
  readonly engines: readonly StepEngine[];
  readonly itself: BookRowsItself;
} {
  const { pool, operationGateway, mediation, queryGateway, rowsOf } = options;
  type View = Parameters<typeof operationGateway.invoke>[0];
  const hostOf = (thing: string) =>
    options.hosts.find((one) => one.thing === thing) ?? null;
  const rulesOf = (view: RequestRuntimeView): readonly RowRule[] =>
    ((view.projections.query.payload as { readonly rowRules?: unknown })
      .rowRules ?? []) as readonly RowRule[];
  const sourceOf = (view: RequestRuntimeView, sourceId: string) =>
    (view.engines?.sources ?? []).find((one) => one.sourceId === sourceId);
  const catalogOf = (view: RequestRuntimeView) =>
    parsePinnedOperationCatalog(view.projections.operation.payload);
  const asJson = (view: RequestRuntimeView) =>
    catalogOf(view) as unknown as readonly Json[];
  /** The rules for a thing, whichever source shows it. */
  const rulesFor = (view: RequestRuntimeView, thing: string) =>
    rulesOf(view).filter(
      ({ sourceId }) => sourceOf(view, sourceId)?.carries?.thing === thing,
    );
  /** Every sort of row the rules of the company are for. */
  const thingsOf = (view: RequestRuntimeView): readonly string[] => [
    ...new Set(
      rulesOf(view).flatMap(
        ({ sourceId }) => sourceOf(view, sourceId)?.carries?.thing ?? [],
      ),
    ),
  ];
  /** What a press is on: the thing and its key. */
  const pressedOn = (view: RequestRuntimeView, on: StepThing) => {
    if (on.rowId !== null) {
      // The list of all rows and their rules names each by its sort and key.
      if (on.sourceId === ROW_FITS_SOURCE)
        return ofFitRow(on.rowId, thingsOf(view));
      const thing = on.sourceId && sourceOf(view, on.sourceId)?.carries?.thing;
      return thing ? { thing, key: on.rowId } : null;
    }
    return on.entityId && on.recordId
      ? { thing: on.entityId, key: on.recordId }
      : null;
  };

  const rowIn = async (
    view: RequestRuntimeView,
    company: string,
    source: ProvidedSource,
    key: string,
  ): Promise<RowRead | null> => {
    const found = await rowsOf(view, {
      sourceId: source.sourceId,
      company,
      rowIds: [key],
      most: 1,
    });
    const row = found?.rows[0];
    return row ? readRow(source, row.rowId, row.values) : null;
  };

  /** How each field of what is made gets its value from this row. */
  const valuesOf = async (
    view: RequestRuntimeView,
    row: RowRead,
    day: string | null,
    label: string,
  ): Promise<(fields: readonly RowField[]) => Record<string, string>> => {
    const storage = (await storageOf(pool, view)) as StorageTargetPayloadV1;
    const bounds = new Map(
      storage.entities.flatMap(({ columns }) =>
        columns.map(
          (one) =>
            [
              one.canonicalFieldId,
              one.fieldContract.bounds.maximumLength,
            ] as const,
        ),
      ),
    );
    const valueFrom = ({
      fieldId,
      value,
    }: RowField): readonly [string, string][] => {
      const found = valueFor(row, value, day, label);
      if (found === null) return [];
      const most = bounds.get(fieldId);
      // Words of a row may be longer than the field that keeps them.
      return [
        [
          fieldId,
          value.from === 'column' && most && found.length > most
            ? `${found.slice(0, most - 1).trimEnd()}…`
            : found,
        ],
      ];
    };
    return (fields: readonly RowField[]) =>
      Object.fromEntries(fields.flatMap(valueFrom));
  };

  /** CHOICE-MEMORY-1: what the company lets start from what was chosen before and
   * this rule says nothing of: the record gets it as it is made, so it is read
   * before the yes. A field that is only suggested stays empty here. */
  const remembered = async (
    view: RequestRuntimeView,
    company: string,
    plan: RowPlan,
  ): Promise<Readonly<Record<string, { value: string; says: string }>>> => {
    const create = catalogOf(view).find(
      ({ operationId }) =>
        operationId === createOf(asJson(view), plan.entityId),
    );
    const found: Record<string, { value: string; says: string }> = {};
    const contract =
      create && 'inputContract' in create ? create.inputContract : undefined;
    for (const { fieldId, remembers, suggest } of startingValues(
      contract?.resolvedValues,
    )) {
      if (!remembers || suggest || plan.fields[fieldId] !== undefined) continue;
      const [one] = await operationGateway.proposeChoices(view as View, {
        entityId: plan.entityId,
        fieldId,
        company,
        same: [plan.fields],
      });
      if (one && !one.onlySuggested && typeof one.value === 'string')
        found[fieldId] = { value: one.value, says: chosenWords(one) };
    }
    return found;
  };

  /** Every value of what this rule makes of this row, or why it cannot. */
  const planOf = async (
    view: RequestRuntimeView,
    company: string,
    row: RowRead,
    rule: RowRule,
    day: string | null,
    /** The parts a person put together, in place of the rule's. */
    parts: NonNullable<RowRule['make']['lines']>['parts'] | null,
  ): Promise<RowPlan> => {
    const { make } = rule;
    const valuesFrom = await valuesOf(view, row, day, rule.label);
    const places = placesOf(row.currency);
    const known = new Map(
      rowActs(asJson(view), make.entityId).map((one) => [one.operationId, one]),
    );
    const acts = make.then.map((id) => known.get(id));
    if (acts.some((one) => one === undefined))
      throw new RowRefusal(
        'refused',
        `A step of “${rule.label}” is not there any more, or cannot be taken back. Change the rule in Customize. Nothing was done.`,
      );
    const lines: { cents: bigint; fields: Record<string, string> }[] = [];
    const figures: RowPlan['figures'][number][] = [];
    const wanted = make.lines;
    if (wanted) {
      const { cents } = row;
      if (cents === null || cents === 0n || places === null)
        throw new RowRefusal('refused', NOT_SPLIT);
      const chosen = parts ?? wanted.parts;
      const split = await splitRow(
        { rowsOf, sourceOf: (id) => sourceOf(view, id) },
        view,
        company,
        row,
        chosen,
        day,
      );
      figures.push(...split.figures);
      if (wanted.whole) lines.push({ cents, fields: valuesFrom(wanted.whole) });
      chosen.forEach((part, at) =>
        lines.push({
          cents: split.parts[at]!,
          fields: valuesFrom(part.fields),
        }),
      );
    }
    return {
      rule,
      entityId: make.entityId,
      day,
      fields: valuesFrom(make.fields),
      lines,
      acts: acts as readonly RowAct[],
      figures,
    };
  };
  /** What a person has to know of the other rows this rule fits. */
  const besideOf = (
    view: RequestRuntimeView,
    company: string,
    row: RowRead,
    rule: RowRule,
  ) =>
    waitsOf(rowsOf, view, company, row.source, rule, row, (rowId, values) =>
      fittingRow(rule, readRow(row.source, rowId, values)),
    );

  /** One operation under a request of its own; what it refuses ends all. */
  const stepOf =
    (
      view: RequestRuntimeView,
      company: string,
      key: string,
      channel: 'UI' | 'AGENT' = 'UI',
      /** What is looked at on the way, for the warnings of the company. */
      looked: Warned[] = [],
      /** Nobody reads what is said here. */
      alone = false,
    ) =>
    async (
      part: string,
      operationId: string,
      inputOf: (
        child: RequestRuntimeView,
      ) => Promise<Readonly<Record<string, unknown>>>,
      /** The record whose own review gives the input and its yes. */
      reviewed: string | null = null,
    ): Promise<number> =>
      withConfirmedStepRequest(
        view,
        openedRecordKey(key, `${part} request`),
        async (child) => {
          const issue =
            reviewed === null
              ? null
              : await operationGateway.prepareIssueConfirmation(
                  child as View,
                  operationId,
                  reviewed,
                  company,
                );
          const catalog = catalogOf(child);
          const operation = catalog.find(
            (one) => one.operationId === operationId,
          )!;
          const { confirmation } = operation;
          const given = await inputOf(child);
          const { recordId } = given as { readonly recordId: string };
          // CURRENCY-1: what it books in another currency than that of the books
          // is read with its rate, as a warning is: before the yes that is bound
          // to it, or by nobody, and then the row stays.
          const abroad =
            !issue && 'documentPosting' in operation
              ? await operationGateway.reviewWorth(
                  child as View,
                  operationId,
                  recordId,
                  company,
                )
              : null;
          const byRule =
            operation.effect.kind === 'transitionStateEffect'
              ? await operationGateway.previewRuleWorth(
                  child as View,
                  operationId,
                  recordId,
                  company,
                )
              : null;
          const worth = issue?.review.worth ?? abroad?.worth ?? byRule;
          // RULE-ACCOUNT-1: in the money of the books it is said to who is asked,
          // and where nobody is it keeps nothing back.
          const kept =
            worth !== null &&
            worth === byRule &&
            alone &&
            (await operationGateway.previewRuleWorth(
              child as View,
              operationId,
              recordId,
              company,
              undefined,
              true,
            )) === null;
          if (worth && !kept) looked.push({ warnings: [worth] });
          const input = (issue?.review.input ??
            abroad?.input ?? {
              ...given,
              ...(byRule !== null && { [RULE_WORTH_SEEN]: byRule }),
            }) as unknown as ImmutableJsonValue;
          if (issue) looked.push(issue.review);
          // BATCH-296: what the company wants a person to read before this move.
          else if (
            (operation.effect.kind === 'transitionStateEffect' ||
              operation.effect.kind === 'archiveRecordEffect') &&
            warnsBeforeMove(catalog, operation)
          )
            looked.push({
              warnings: await operationGateway.previewMoveWarnings(
                child as View,
                operationId,
                recordId,
                company,
              ),
            });
          const done = await operationGateway.invoke(
            child as View,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input: input as never,
              idempotencyKey: openedRecordKey(key, part),
              // The one yes covers every step of it.
              confirmationGrant:
                confirmation === 'none'
                  ? null
                  : issue
                    ? issue.grant
                    : mediation.issueConfirmationGrant(
                        child as View,
                        operationId,
                        input as never,
                      ),
            },
            mediation.issueInvocation(child as View, channel, company),
          );
          if (done.outcome !== 'succeeded') throw new RowRefusal('unavailable');
          return done.readBack?.revision ?? 0;
        },
      );
  const locked = (view: RequestRuntimeView, keys: readonly string[]) =>
    withRecordWrite(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) => {
        for (const key of keys)
          await client.query(
            'SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
            [key],
          );
      },
    );
  const keyOfRow = (
    { tenantId, environmentId }: RequestRuntimeView,
    company: string,
    thing: string,
    key: string,
  ) => `row.make:${tenantId}:${environmentId}:${company}:${thing}:${key}`;
  const recordOf = (key: string) => openedRecordKey(key, 'row record');
  /** The yes is to the warnings that were read: others end it. */
  const sameWarnings = (
    looked: readonly Warned[],
    read: readonly string[] | null,
  ) => {
    if (JSON.stringify(readByAPerson(...looked)) !== JSON.stringify(read))
      throw new RowRefusal('changed');
  };

  /** Makes it and ties it, or only tries. */
  const make = async (
    view: RequestRuntimeView,
    company: string,
    row: Pick<RowRead, 'thing' | 'key' | 'source' | 'currency'>,
    plan: RowPlan,
    key: string,
    proof: Readonly<Record<string, unknown>>,
    /** With a yes: whether all of it is still what was read, asked again when
     * nobody else can book these rows any more. Without: it is only tried. */
    stillSo: (() => Promise<boolean>) | null,
    /** The run of the AI it is done in, with nobody asked. */
    run?: string,
    /** The warnings the person read, or null for none. Left out: nobody reads
     * them here, and a warning ends it. */
    read?: readonly string[] | null,
  ): Promise<{
    readonly books: boolean;
    readonly warnings: readonly string[] | null;
  }> => {
    const channel = run === undefined ? 'UI' : 'AGENT';
    const how = stillSo ? 'yes' : 'try';
    const posts = plan.acts.some((one) => one.posts);
    const context = trustedContextForRequestRuntimeView(view);
    const catalog = catalogOf(view);
    const host = hostOf(row.thing);
    // What posts nothing leaves the row to who books it.
    const books = host !== null && posts;
    const { entityId, rule } = plan;
    const made: RowMade = { entityId, recordId: recordOf(key) };
    const looked: Warned[] = [];
    const alone = read === undefined && (stillSo !== null || run !== undefined);
    const step = stepOf(view, company, key, channel, looked, alone);
    const inputFor = (
      operationId: string,
      recordId: string,
      values: Readonly<Record<string, string>>,
      links: Readonly<Record<string, string>> = {},
    ) => {
      const operation = catalog.find((one) => one.operationId === operationId)!;
      const system =
        'inputContract' in operation
          ? operation.inputContract?.systemInput
          : undefined;
      const all = Object.entries(values);
      return Promise.resolve({
        recordId,
        values: Object.fromEntries(all.filter(([id]) => !isLink(id))),
        relations: {
          ...Object.fromEntries(all.filter(([id]) => isLink(id))),
          ...links,
        },
        ...(system ? { [system.argumentKey]: company } : {}),
      });
    };
    await (how === 'try' ? rehearseConfirmedSteps : commitConfirmedSteps)(
      pool,
      context,
      how === 'try' ? randomUUID() : key,
      async () => {
        await locked(view, [
          // Two rows of one rule wait for each other, also on two accounts.
          ...(rule.once || readsBalance(rule)
            ? [
                `row.rule:${view.tenantId}:${view.environmentId}:${company}:${rule.ruleId}`,
              ]
            : []),
          keyOfRow(view, company, row.thing, row.key),
        ]);
        await host?.hold(view, company, row.key, posts, entityId);
        if (stillSo && !(await stillSo())) throw new RowRefusal('changed');
        const create = createOf(asJson(view), entityId)!;
        let revision = await step('row record', create, () =>
          inputFor(create, made.recordId, plan.fields),
        );
        const { lines } = rule.make;
        if (lines && plan.lines.length) {
          const places = placesOf(row.currency)!;
          const storage = await storageOf(pool, view);
          const lineType = storage.relations.find(
            ({ relationId }) => relationId === lines.relationId,
          )!.sourceEntityId;
          const createLine = createOf(asJson(view), lineType)!;
          for (const [at, line] of plan.lines.entries())
            await step(`row line ${String(at + 1)}`, createLine, () =>
              inputFor(
                createLine,
                openedRecordKey(key, `row line ${String(at + 1)} record`),
                {
                  ...line.fields,
                  [lines.amountFieldId]: storedCents(line.cents, places),
                  ...(lines.numberFieldId && {
                    [lines.numberFieldId]: String(at + 1),
                  }),
                },
                { [lines.relationId]: made.recordId },
              ),
            );
        }
        for (const [at, act] of plan.acts.entries())
          revision = await step(
            `row act ${String(at + 1)}`,
            act.operationId,
            () =>
              Promise.resolve({
                recordId: made.recordId,
                expectedRevision: revision,
              }),
            // Its Post wants the digest of what it posts, worked out by itself.
            act.posts &&
              declaresJournalCostObject(
                catalog.find(
                  (one) => one.operationId === act.operationId,
                )! as never,
              )
              ? made.recordId
              : null,
          );
        if (read !== undefined) sameWarnings(looked, read);
        else if (stillSo || run !== undefined) {
          const words = readByAPerson(...looked);
          if (words)
            throw new RowRefusal(
              'refused',
              ['A person has to read a warning first.', ...words].join(' '),
            );
        }
        // Kept first: a match with nobody asked looks for it.
        await withRecordWrite(pool, context, (client) =>
          client.query('SELECT platform.row_make_keep($1,$2,$3)', [
            view.release.releaseId,
            company,
            JSON.stringify({
              makeId: openedRecordKey(key, 'row make'),
              thing: row.thing,
              rowKey: row.key,
              sourceId: row.source.sourceId,
              recordTypeId: entityId,
              recordId: made.recordId,
              books,
              ruleId: rule.ruleId,
              rule: {
                ...rule,
                digest: canonicalizeAndHash(rule as never).contentHash,
              },
              proof: { ...proof, ...(run !== undefined && { run }) },
              byItself: run !== undefined,
            }),
          ]),
        );
        if (host && posts)
          await withConfirmedStepRequest(
            view,
            openedRecordKey(key, 'row tie request'),
            (child) =>
              host.tie(
                child,
                company,
                row.key,
                made,
                openedRecordKey(key, 'row tie'),
                run,
              ),
          );
      },
    );
    return { books, warnings: readByAPerson(...looked) };
  };

  // ---- What a person reads ------------------------------------------------------
  const partsOf = async (
    view: RequestRuntimeView,
    company: string,
    row: RowRead,
    plan: RowPlan,
    starts: Awaited<ReturnType<typeof remembered>>,
  ): Promise<readonly StepPart[]> => {
    const { lines, entityId } = plan.rule.make;
    const names = new Map<string, string>();
    const { relations } = await storageOf(pool, view);
    const types = [
      entityId,
      ...relations.flatMap(({ relationId, sourceEntityId }) =>
        relationId === lines?.relationId ? [sourceEntityId] : [],
      ),
    ];
    const labelOf = (id: string) =>
      isLink(id)
        ? linkLabel(view, entityId, id)
        : (fieldLabel(view, id) ?? plainName(id, types));
    const linked = plan.lines
      .flatMap(({ fields }) => Object.entries(fields))
      .concat(
        Object.entries(plan.fields),
        Object.entries(starts).map(([id, { value }]) => [id, value]),
      )
      .filter(([id]) => isLink(id));
    for (const [id, record] of linked) {
      const to = relations.find(
        ({ relationId }) => relationId === id,
      )?.targetEntityId;
      const named = to
        ? (
            await recordChoices(queryGateway, view, to, [], [record], company)
          ).find(({ id: one }) => one === record)
        : undefined;
      names.set(record, named?.label ?? 'A record that is not shown to you');
    }
    const shown = (value: string) =>
      names.get(value) ??
      (/:option\./u.test(value) ? (optionLabel(view, value) ?? value) : value);
    const columns = [
      ...new Set(plan.lines.flatMap(({ fields }) => Object.keys(fields))),
    ];
    return [
      { kind: 'facts', rows: factsOf(row) },
      {
        kind: 'facts',
        rows: [
          { label: 'What is made', value: typeLabel(view, entityId) },
          ...Object.entries(plan.fields).map(([id, value]) => ({
            label: labelOf(id),
            value: shown(value),
          })),
          ...Object.entries(starts).map(([id, { value, says }]) => ({
            label: labelOf(id),
            value: `${shown(value)} (${says})`,
          })),
        ],
      },
      ...(lines && plan.lines.length
        ? [
            {
              kind: 'table' as const,
              title: 'Its lines',
              columns: [
                ...columns.map((id) => ({ label: labelOf(id) })),
                {
                  label: `Amount, ${row.currency ?? ''}`,
                  figures: true as const,
                },
              ],
              rows: plan.lines.map(({ fields, cents }) => [
                ...columns.map((id) => shown(fields[id] ?? '')),
                shownCents(cents, placesOf(row.currency)!),
              ]),
            },
          ]
        : []),
    ];
  };

  // ---- The rights -----------------------------------------------------------------
  const lineCreate = async (view: RequestRuntimeView, rule: RowRule) => {
    const { lines } = rule.make;
    if (!lines) return [];
    const type = (await storageOf(pool, view)).relations.find(
      ({ relationId }) => relationId === lines.relationId,
    )?.sourceEntityId;
    const create = type && createOf(asJson(view), type);
    return create ? [create] : [];
  };
  const mayRule = async (
    view: RequestRuntimeView,
    company: string,
    rule: RowRule,
  ): Promise<boolean> => {
    const create = createOf(asJson(view), rule.make.entityId);
    if (!create) return false;
    for (const operationId of [
      create,
      ...(await lineCreate(view, rule)),
      ...rule.make.then,
    ])
      if (
        (await operationGateway.previewTaskEligibility(
          view as View,
          [operationId],
          company,
        )) !== 'eligible'
      )
        return false;
    return true;
  };
  const mayThing = async (
    view: RequestRuntimeView,
    thing: string,
    company: string,
  ) => (await hostOf(thing)?.may(view, company)) ?? true;

  const doneAs = (
    view: RequestRuntimeView,
    company: string,
    entityId: string,
    key: string,
    books: boolean | null,
  ): StepDone => ({
    kind: 'done',
    says: [
      books === false
        ? 'It is made. Nothing is booked by it.'
        : 'It is made and booked.',
    ],
    made: [
      {
        entityId,
        recordId: recordOf(key),
        company,
        label: typeLabel(view, entityId),
      },
    ],
  });

  /** After the second time: the rule this row and one before it would give. It is
   * booked by now, so a fault here is no fault of the booking. */
  const suggestsRule = async (
    view: RequestRuntimeView,
    company: string,
    { thing, key }: RowRead,
    rule: RowRule,
  ): Promise<Pick<StepDone, 'suggests'>> => {
    if (fitsRows(rule)) return {};
    try {
      const [learnt] = await learntRules({ pool, rowsOf }, view, company, {
        thing,
        rowKey: key,
      });
      return learnt
        ? {
            suggests: {
              says: `You booked this the same way ${learnt.times === 2 ? 'twice' : `${String(learnt.times)} times`}. Make this a rule? ${learnt.says}. You read all of it, and what it would have done, before you say yes.`,
              label: 'Make this a rule',
              change: learnt.patch as { readonly kind: string },
            },
          }
        : {};
    } catch {
      return {};
    }
  };

  /** Whether what a rule makes is written into the books. */
  const postsBy = (view: RequestRuntimeView, { make }: RowRule) =>
    rowActs(asJson(view), make.entityId).some(
      ({ operationId, posts }) => posts && make.then.includes(operationId),
    );

  // ---- Book -----------------------------------------------------------------------
  const book: StepEngine = {
    kind: 'makeFromRow',
    may: async (view, on) => {
      const pressed =
        on.rowId === null && on.recordId === null ? null : pressedOn(view, on);
      const thing =
        pressed?.thing ??
        (on.sourceId
          ? sourceOf(view, on.sourceId)?.carries?.thing
          : on.entityId);
      if (!on.company) return false;
      // Over the list of all rows, before one is chosen: any of them.
      const things = thing
        ? [thing]
        : on.sourceId === ROW_FITS_SOURCE && !pressed
          ? thingsOf(view)
          : [];
      for (const one of things)
        if (await mayThing(view, one, on.company))
          for (const rule of rulesFor(view, one))
            if (await mayRule(view, on.company, rule)) return true;
      return false;
    },
    did: async (view, on, requestKey) => {
      const creates = [
        ...new Set(
          rulesOf(view).flatMap(
            ({ make: { entityId } }) => createOf(asJson(view), entityId) ?? [],
          ),
        ),
      ];
      for (const create of creates)
        if (
          await options.receipts(
            view,
            [create],
            openedRecordKey(requestKey, 'row record'),
          )
        )
          return doneAs(
            view,
            on.company ?? '',
            rulesOf(view).find(
              ({ make: { entityId } }) =>
                createOf(asJson(view), entityId) === create,
            )!.make.entityId,
            requestKey,
            null,
          );
      return null;
    },
    read: async (view, on, answers, { filled, search }) => {
      const pressed = pressedOn(view, on);
      const { company } = on;
      if (!pressed || !company) return refused('unavailable');
      const may: RowRule[] = [];
      for (const rule of rulesFor(view, pressed.thing))
        if (await mayRule(view, company, rule)) may.push(rule);
      if (!may.length || !(await mayThing(view, pressed.thing, company)))
        return refused('notAllowed');
      // The row as each source of a rule shows it; most often one.
      const rows = new Map<string, RowRead>();
      for (const id of new Set(may.map(({ sourceId }) => sourceId))) {
        const read = await rowIn(
          view,
          company,
          sourceOf(view, id)!,
          pressed.key,
        );
        if (read) rows.set(id, read);
      }
      const row = [...rows.values()][0];
      if (!row) return refused('notFound');
      // What is done is not booked again; a paper may still be asked for.
      const rules = row.done ? may.filter((rule) => !postsBy(view, rule)) : may;
      if (!rules.length)
        return refused('refused', 'This is matched already. Nothing was done.');
      const { all, fit } = judged(rules, ({ sourceId }) => rows.get(sourceId));
      const nameOf = (id: string) =>
        rules.find(({ ruleId }) => ruleId === id)!.label;
      const said =
        fit.fits === 'one'
          ? `Your rule “${nameOf(fit.ruleId)}” fits.`
          : fit.fits === 'several'
            ? `${String(fit.ruleIds.length)} of your rules fit: ${fit.ruleIds.map(nameOf).join(', ')}. Choose one.`
            : fit.fits === 'almost'
              ? fit.guesses
                  .map(
                    (one) =>
                      `“${nameOf(one.ruleId)}” almost fits: ${one.miss}.`,
                  )
                  .join(' ')
              : null;
      const byHand = rules.filter((rule) => !fitsRows(rule));
      const starts =
        fit.fits === 'one'
          ? fit.ruleId
          : fit.fits === 'none' && byHand.length === 1
            ? byHand[0]!.ruleId
            : '';
      const rule = rules.find(
        ({ ruleId }) => ruleId === (answers.rule ?? starts),
      );
      const asks = rule?.make.lines?.asks;
      // Asked while nobody said a part yet; what a person emptied stays empty.
      const before =
        asks && !Object.keys(answers).some((id) => id.startsWith('parts.'))
          ? await bookedBefore(
              { pool, rowsOf },
              view,
              company,
              rows.get(rule.sourceId)!,
              rule,
            )
          : null;
      const chosen = [
        ...Object.entries(answers)
          .filter(([id, value]) => /^parts\.\d+\.beside$/u.test(id) && value)
          .map(([, value]) => value),
        ...(before?.beside ?? []),
      ];
      // Everything of any type a part can be for, and by which link.
      const beside = new Map<string, { linkId: string; label: string }>();
      if (asks?.linkIds) {
        const { relations } = await storageOf(pool, view);
        const searched = Object.entries(search)
          .filter(([id]) => /^parts\.\d+\.beside$/u.test(id))
          .map(([, words]) => words);
        for (const linkId of asks.linkIds) {
          const to = relations.find(
            ({ relationId }) => relationId === linkId,
          )?.targetEntityId;
          if (!to) continue;
          for (const { id, label } of await recordChoices(
            queryGateway,
            view,
            to,
            searched,
            chosen,
            company,
          ))
            beside.set(id, {
              linkId,
              label:
                asks.linkIds.length > 1
                  ? `${typeLabel(view, to)}: ${label}`
                  : label,
            });
        }
      }
      const asking: StepAsking = {
        kind: 'ask',
        parts: [{ kind: 'facts', rows: factsOf(row) }],
        starts: { rule: starts, day: row.day ?? '' },
        ...(before && {
          fills: before.fills,
        }),
        choices: {
          rule: rules.map(({ ruleId, label }) => ({ id: ruleId, label })),
          'parts.how': [
            { id: 'amount', label: 'This amount' },
            { id: 'share', label: 'Percent of it' },
            { id: 'rest', label: 'What is left' },
          ],
          'parts.beside': [...beside].map(([id, { label }]) => ({ id, label })),
        },
        hints: [...(said ? [said] : []), ...(before ? [before.says] : [])],
        closed: {
          ...(row.day === null && {
            day: 'It has no day of its own; what is made keeps the day it says.',
          }),
          ...(rule &&
            !asks && {
              parts: rule.make.lines
                ? `As “${rule.label}” says. The review shows each part.`
                : 'What this makes has no lines.',
            }),
        },
        problem: null,
      };
      if (!filled) return asking;
      if (!rule)
        return { ...asking, problem: 'Choose what it is, from the list.' };
      // What stands beside a part was typed as an ID: it has to be one of the
      // records this person was offered.
      if (chosen.some((one) => !beside.has(one)))
        return {
          ...asking,
          problem: 'Choose what a part is for from the list.',
        };
      const parts = asks
        ? partsTyped(
            rule,
            answers,
            row.currency ?? '',
            (id) => beside.get(id)?.linkId,
          )
        : null;
      if (parts && 'problem' in parts)
        return { ...asking, problem: parts.problem };
      const of = rows.get(rule.sourceId);
      if (!of) return refused('notFound');
      const day = row.day === null ? null : (answers.day ?? row.day);
      try {
        const plan = await planOf(
          view,
          company,
          of,
          rule,
          day,
          parts?.parts ?? null,
        );
        const waits = await besideOf(view, company, of, rule);
        const starts = await remembered(view, company, plan);
        const proof = {
          row: of.values,
          fits: fit.fits,
          rules: all.map(({ ruleId, misses }) => ({ ruleId, misses })),
          figures: plainPlan(plan).figures,
          waits,
          // What the person said, where the rule leaves it to them.
          ...(parts && { parts: parts.parts }),
        };
        const agreed = {
          company,
          plan: plainPlan(plan),
          row: of.values,
          waits,
          starts,
        };
        const stillSo = async () => {
          const again = await rowIn(view, company, of.source, of.key);
          return (
            again !== null &&
            digestOf({
              company,
              plan: plainPlan(
                await planOf(
                  view,
                  company,
                  again,
                  rule,
                  day,
                  parts?.parts ?? null,
                ),
              ),
              row: again.values,
              waits: await besideOf(view, company, again, rule),
              starts: await remembered(view, company, plan),
            }) === digestOf(agreed)
          );
        };
        const tried = await make(
          view,
          company,
          of,
          plan,
          randomUUID(),
          proof,
          null,
        );
        const beside = tried.books
          ? []
          : ((await hostOf(of.thing)?.says(
              view,
              company,
              of.key,
              plan.entityId,
            )) ?? []);
        // What the row does not say is not made up, and not left out in silence.
        const empty = rule.make.fields.flatMap(({ fieldId, value }) => {
          if (value.from !== 'column' || plan.fields[fieldId] !== undefined)
            return [];
          const from = of.source.columns.find(
            ({ columnId }) => columnId === value.columnId,
          );
          const label = isLink(fieldId)
            ? linkLabel(view, plan.entityId, fieldId)
            : (fieldLabel(view, fieldId) ??
              plainName(fieldId, [plan.entityId]));
          return [
            `“${label}” stays empty: this row says nothing under “${from?.label ?? 'a column that is gone'}”, or it is not shown to you.`,
          ];
        });
        return {
          kind: 'review',
          parts: [
            ...(await partsOf(view, company, of, plan, starts)),
            {
              kind: 'follows',
              sentences: [
                ...(tried.warnings ?? []),
                ...(said ? [said] : []),
                ...waits.map(({ says }) => says),
                ...plan.figures.map(
                  ({ part, of: account, day: at, cents }) =>
                    `Part ${String(part + 1)} is worked out from ${shownCents(cents, placesOf(of.currency)!)} on ${account}${at === null ? '' : `, as it stood at the end of ${at}`}.`,
                ),
                ...plan.acts.map(({ label }) => `Then: ${label}.`),
                tried.books
                  ? 'It is posted, and the line is matched with it. A line is a cost once: if a bill for it comes later, undo this first.'
                  : 'Nothing is booked by it, and the row itself stays as open as it is.',
                ...beside,
                ...empty,
                ...(day !== null && row.day !== null && day !== row.day
                  ? [`The row is of ${row.day}, and this is dated ${day}.`]
                  : []),
                'One press takes all of it back, on the list of what was made.',
              ],
            },
          ],
          agreed: {
            ...agreed,
            ...(tried.warnings && { warnings: tried.warnings }),
          } as never,
          locks: null,
          run: async ({ requestKey }) => {
            try {
              const { books } = await make(
                view,
                company,
                of,
                plan,
                requestKey,
                proof,
                stillSo,
                undefined,
                tried.warnings,
              );
              return {
                ...doneAs(view, company, plan.entityId, requestKey, books),
                ...(await suggestsRule(view, company, of, rule)),
              };
            } catch (error) {
              const why = rowRefusal(error);
              if (why) return why;
              throw error;
            }
          },
        } satisfies StepReading;
      } catch (error) {
        const why = rowRefusal(error);
        // Another day is all it takes, so the form stays as it was filled in.
        if (day !== null && why?.sentence?.startsWith(CLOSED_WORDS))
          return { ...asking, problem: why.sentence };
        if (why) return why;
        throw error;
      }
    },
  };

  // ---- Undo -----------------------------------------------------------------------
  interface Kept {
    readonly thing: string;
    readonly rowKey: string;
    readonly recordTypeId: string;
    readonly recordId: string;
    readonly books: boolean;
    readonly rule: RowRule;
    readonly live: boolean;
    /** What became of the record since, whoever did it (`row_made_back`). */
    readonly back: 'archived' | 'turnedBack' | 'voided' | 'issued' | null;
    /** The request that marked it undone. */
    readonly undoneRequest: string | null;
  }
  /** Taken back already: the row is only let go. */
  const isBack = ({ back }: Kept) => back !== null && back !== 'issued';
  const markOf = (key: string) => openedRecordKey(key, 'row undo mark');
  const kept = async (
    view: RequestRuntimeView,
    company: string,
    makeId: string,
    marks: boolean,
  ): Promise<Kept> =>
    (
      await (marks
        ? withRecordWrite(
            pool,
            trustedContextForRequestRuntimeView(view),
            (client) =>
              client.query<{ kept: Kept }>(
                'SELECT platform.row_make_undo($1,$2,$3,true) AS kept',
                [view.release.releaseId, company, makeId],
              ),
          )
        : rehearseConfirmedSteps(
            pool,
            trustedContextForRequestRuntimeView(view),
            randomUUID(),
            () =>
              withRecordWrite(
                pool,
                trustedContextForRequestRuntimeView(view),
                (client) =>
                  client.query<{ kept: Kept }>(
                    'SELECT platform.row_make_undo($1,$2,$3,false) AS kept',
                    [view.release.releaseId, company, makeId],
                  ),
              ),
          ))
    ).rows[0]!.kept;
  /** What takes the record back: the opposite of its entry, or its removal. */
  const backOf = (view: RequestRuntimeView, { rule, recordTypeId }: Kept) => {
    const acts = rowActs(asJson(view), recordTypeId);
    const posted = rule.make.then.find(
      (id) =>
        acts.find(({ operationId }) => operationId === id)?.undo === 'reverse',
    );
    return posted !== undefined
      ? ({ how: 'reverse', operationId: posted } as const)
      : ({
          how: 'archive',
          operationId: archiveOf(asJson(view), recordTypeId),
        } as const);
  };
  const revisionOf = async (
    view: RequestRuntimeView,
    company: string,
    { recordTypeId, recordId }: Kept,
  ): Promise<number | null> => {
    const query = (
      view.projections.query.payload as {
        readonly queries: readonly {
          readonly queryId: string;
          readonly queryType: string;
          readonly lifecycle: string;
          readonly sourceEntityId: string;
          readonly readModel?: unknown;
          readonly legalEntityScope?: {
            readonly cardinality: string;
            readonly operand: { readonly parameterId: string };
          };
        }[];
      }
    ).queries.find(
      (one) =>
        one.queryType === 'get' &&
        one.lifecycle === 'active' &&
        one.sourceEntityId === recordTypeId &&
        one.readModel === undefined,
    );
    if (!query) return null;
    const scope = query.legalEntityScope;
    const { records } = await queryGateway.invoke(
      view as never,
      {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
          recordId,
          ...(scope && {
            [scope.operand.parameterId]:
              scope.cardinality === 'exactlyOne' ? company : [company],
          }),
        },
      } as never,
    );
    return records[0]?.revision ?? null;
  };
  const undoing = async (
    view: RequestRuntimeView,
    company: string,
    makeId: string,
    found: Kept,
    revision: number | null,
    key: string,
    /** With the yes: the warnings that were read. */
    how: 'try' | { readonly read: readonly string[] | null },
  ): Promise<{
    readonly parts: readonly StepPart[];
    readonly warnings: readonly string[] | null;
  }> => {
    const looked: Warned[] = [];
    const host = hostOf(found.thing);
    const made: RowMade = {
      entityId: found.recordTypeId,
      recordId: found.recordId,
    };
    let parts: readonly StepPart[] = [];
    await (how === 'try' ? rehearseConfirmedSteps : commitConfirmedSteps)(
      pool,
      trustedContextForRequestRuntimeView(view),
      how === 'try' ? randomUUID() : key,
      async () => {
        await locked(view, [
          keyOfRow(view, company, found.thing, found.rowKey),
        ]);
        // First of all: only then does the row let go of what it is tied to.
        // Under a request of its own, so that this very form knows it again.
        const now = await withConfirmedStepRequest(view, markOf(key), (child) =>
          kept(child, company, makeId, true),
        );
        if (now.back !== found.back) throw new RowRefusal('changed');
        if (host && found.books)
          await withConfirmedStepRequest(
            view,
            openedRecordKey(key, 'row untie request'),
            (child) =>
              host.untie(
                child,
                company,
                found.rowKey,
                made,
                openedRecordKey(key, 'row untie'),
              ),
          );
        const back = backOf(view, found);
        if (isBack(found)) return;
        if (back.how === 'archive') {
          if (!back.operationId || revision === null)
            throw new RowRefusal('notAllowed');
          await stepOf(
            view,
            company,
            key,
            'UI',
            looked,
          )('row undo', back.operationId, () =>
            Promise.resolve({
              recordId: found.recordId,
              expectedRevision: revision,
            }),
          );
          if (how !== 'try') sameWarnings(looked, how.read);
          return;
        }
        parts = await withConfirmedStepRequest(
          view,
          openedRecordKey(key, 'row undo request'),
          async (child) => {
            const engine = options.reverses();
            const on: StepThing = { ...made, company, rowId: null };
            if (!engine || !(await engine.may(child, on, {})))
              throw new RowRefusal('notAllowed');
            const opened = await engine.read(
              child,
              on,
              {},
              { filled: false, search: {} },
            );
            if (opened.kind === 'refused')
              throw new RowRefusal('refused', opened.sentence);
            const reading =
              opened.kind === 'ask'
                ? await engine.read(child, on, opened.starts, {
                    filled: true,
                    search: {},
                  })
                : opened;
            if (reading.kind === 'refused')
              throw new RowRefusal('refused', reading.sentence);
            if (reading.kind !== 'review') throw new RowRefusal('unavailable');
            const done = await reading.run({
              requestKey: openedRecordKey(key, 'row undo'),
              proof: null,
              carry: null,
              stillAgreed: () => true,
            });
            if (done.kind === 'refused')
              throw new RowRefusal('refused', done.sentence);
            return reading.parts.filter(({ kind }) => kind !== 'follows');
          },
        );
      },
    );
    return { parts, warnings: readByAPerson(...looked) };
  };
  const undo: StepEngine = {
    kind: 'undoMake',
    // Who may read the list of what was made; whether they may take this one
    // back is asked for its record, so a rule that is gone takes nothing away.
    may: async (view, { company }) =>
      company !== null &&
      (await rowsOf(view, {
        sourceId: ROW_MAKES_SOURCE,
        company,
        rowIds: [],
        most: 1,
      })) !== null,
    did: async (view, { company, rowId }, requestKey) => {
      if (!company || !rowId) return null;
      try {
        const { undoneRequest } = await kept(view, company, rowId, false);
        return undoneRequest === markOf(requestKey)
          ? { kind: 'done', says: ['The booking is undone.'] }
          : null;
      } catch (error) {
        // Who may not read it any more is told so by the undo itself.
        if (rowRefusal(error)) return null;
        throw error;
      }
    },
    read: async (view, { company, rowId }, _answers, { filled }) => {
      if (!company || !rowId) return refused('unavailable');
      if (!filled) return { kind: 'ask', parts: [], starts: {}, problem: null };
      try {
        const found = await kept(view, company, rowId, false);
        if (!found.live) return refused('refused', 'This was undone already.');
        // Also where nothing is left to take back: who may only read lets no
        // row go.
        const { operationId } = backOf(view, found);
        if (
          !operationId ||
          (await operationGateway.previewTaskEligibility(
            view as View,
            [operationId],
            company,
          )) !== 'eligible'
        )
          return refused('notAllowed');
        if (found.back === 'issued')
          return refused(
            'refused',
            `${typeLabel(view, found.recordTypeId)} is issued already. Void it first, on its own page, then undo the booking here. Nothing was done.`,
          );
        const revision = isBack(found)
          ? null
          : await revisionOf(view, company, found);
        const { parts, warnings } = await undoing(
          view,
          company,
          rowId,
          found,
          revision,
          randomUUID(),
          'try',
        );
        const back = backOf(view, found);
        return {
          kind: 'review',
          parts: [
            {
              kind: 'facts',
              rows: [
                {
                  label: 'What was made',
                  value: {
                    entityId: found.recordTypeId,
                    recordId: found.recordId,
                    company,
                    label: typeLabel(view, found.recordTypeId),
                    ...(found.back === 'archived' && {
                      archived: true as const,
                    }),
                  },
                },
                { label: 'By', value: found.rule.label },
              ],
            },
            ...parts,
            {
              kind: 'follows',
              sentences: [
                ...(warnings ?? []),
                ...(found.books ? ['The match of the row is undone.'] : []),
                isBack(found)
                  ? `${BACK_ALREADY[found.back as keyof typeof BACK_ALREADY]} Only the row is let go.${found.back === 'turnedBack' ? ' The record stays, and can be booked again. Remove it, if it is not wanted.' : ''}`
                  : back.how === 'archive'
                    ? 'The record is removed; its history stays.'
                    : 'Both entries stay in the books, and each names the other.',
                'The row is open again, also where its month is closed. No rule books it by itself any more: a person does. A row that is taken back and comes in again by a new file is a new row.',
              ],
            },
          ],
          agreed: {
            company,
            makeId: rowId,
            revision,
            back: found.back,
            ...(warnings && { warnings }),
          },
          locks: null,
          run: async ({ requestKey }) => {
            try {
              await undoing(view, company, rowId, found, revision, requestKey, {
                read: warnings,
              });
              return { kind: 'done', says: ['The booking is undone.'] };
            } catch (error) {
              const why = rowRefusal(error);
              if (why) return why;
              throw error;
            }
          },
        };
      } catch (error) {
        const why = rowRefusal(error);
        if (why) return why;
        throw error;
      }
    },
  };
  const all = rowsAtOnce({
    pool,
    rowsOf,
    rulesOf,
    sourceOf,
    hostOf,
    mayRule,
    mayThing,
    planOf,
    remembered,
    waitsOne: besideOf,
    digestOfPlan: (plan) => canonicalizeAndHash(plainPlan(plan)).contentHash,
    make,
    postsBy,
    limitsNow: options.limitsNow,
  });
  return Object.freeze({
    engines: Object.freeze(
      [book, undo, all.engine].map((one) => Object.freeze(one)),
    ),
    itself: all.itself,
  });
}

const BACK_ALREADY = {
  archived: 'The record was removed before.',
  turnedBack: 'Its entry was turned back before. Nothing more is posted.',
  voided: 'It was voided before. Nothing more is posted.',
} as const;

/** A field that no page names: the last part of its ID, without its type's. */
function plainName(id: string, types: readonly string[]): string {
  const words = id.replace(/^.*:field\./u, '');
  const own = types
    .map((type) => `${type.replace(/^.*:entity\./u, '')}_`)
    .filter((type) => words.startsWith(type))
    .sort((a, b) => b.length - a.length)[0];
  const said = words
    .slice(own?.length ?? 0)
    .replace(/^custom_/u, '')
    .replaceAll('_', ' ');
  return `${said.charAt(0).toUpperCase()}${said.slice(1)}`;
}

/** The row as a person knows it: its short columns, one under the other. */
function factsOf(row: RowRead) {
  return row.source.columns.flatMap(({ columnId, label, value }) => {
    const text = row.values[columnId];
    if (!text || value.kind === 'record' || value.kind === 'page') return [];
    const option =
      value.kind === 'choice'
        ? value.options.find(({ optionId }) => optionId === text)?.label
        : undefined;
    return [{ label, value: option ?? text }];
  });
}

/** What was typed under "What it goes to", as parts of this rule. */
function partsTyped(
  { make }: RowRule,
  answers: StepAnswers,
  /** Of the row: an amount is typed as the row's own. */
  currency: string,
  linkOf: (recordId: string) => string | undefined,
):
  | { readonly parts: NonNullable<RowRule['make']['lines']>['parts'] }
  | { readonly problem: string } {
  const lines = make.lines!;
  const { fieldId } = lines.asks!;
  const pattern = lines.parts
    .at(-1)!
    .fields.filter((one) => one.fieldId !== fieldId);
  const numbers = [
    ...new Set(
      Object.keys(answers).flatMap((id) => {
        const at = /^parts\.(\d+)\./u.exec(id)?.[1];
        return at !== undefined && answers[id] ? [Number(at)] : [];
      }),
    ),
  ].sort((a, b) => a - b);
  const typed = numbers.map((at) => {
    const of = (name: string) => answers[`parts.${String(at)}.${name}`] ?? '';
    return {
      to: of('to'),
      beside: of('beside'),
      how: of('how'),
      much: of('much'),
    };
  });
  if (!typed.length) return { problem: 'Say what it goes to.' };
  const lasts = typed.filter(({ how }) => how === 'rest');
  if (lasts.length !== 1)
    return {
      problem: 'One part takes “What is left”, so that nothing is missing.',
    };
  if (typed.some(({ how, much }) => how !== 'rest' && !much))
    return {
      problem: 'Say how much each part is, or that it takes what is left.',
    };
  return {
    parts: [...typed.filter(({ how }) => how !== 'rest'), ...lasts].map(
      ({ to, beside, how, much }) => ({
        take:
          how === 'amount'
            ? { kind: 'amount' as const, amount: much, currency }
            : how === 'share'
              ? { kind: 'share' as const, percent: much }
              : { kind: 'rest' as const },
        fields: [
          ...pattern,
          { fieldId, value: { from: 'fixed' as const, value: to } },
          ...(beside
            ? [
                {
                  fieldId: linkOf(beside)!,
                  value: { from: 'fixed' as const, value: beside },
                },
              ]
            : []),
        ],
      }),
    ),
  };
}

/** The plan without big numbers of the language, for the digest of a yes. */
const plainPlan = ({
  rule,
  entityId,
  day,
  fields,
  lines,
  acts,
  figures,
}: RowPlan) => ({
  rule: canonicalizeAndHash(rule as never).contentHash,
  entityId,
  day,
  fields,
  lines: lines.map((one) => ({ cents: one.cents.toString(), ...one.fields })),
  acts: acts.map(({ operationId }) => operationId),
  figures: figures.map((one) => ({ ...one, cents: one.cents.toString() })),
});
const digestOf = (value: {
  readonly waits: readonly RowWait[];
  readonly [other: string]: unknown;
}) => canonicalizeAndHash(value as never).contentHash;
const dayAfter = (day: string) => dayMoved(day, 1);

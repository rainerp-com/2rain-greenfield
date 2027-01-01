/**
 * The engine of the catalogue entry `settle` (TICK-ACT-1; the press is that of
 * BOOKS-MONTH-1): open documents are settled whole by ONE new document for each
 * party and currency, issued into the books and used on them. The runner of
 * ticked rows opens the one transaction, so all of it is made or none.
 *
 * Every step is the operation its own button runs, with that person's rights,
 * its own review and its own confirmation.
 *
 * Order (LEDGER-ENTRIES-1): the parties' keys, the documents and parties in one
 * order, a second read of the documents, the drafts, then the plan of all
 * entries. After the plan nothing is waited for. Nothing leaves the program.
 */
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  isOpenItemIssue,
  type OpenItemTypeBinding,
} from '../../canonical-model/src/open-item.js';
import { LEDGER_CASH_ROLE } from '../../canonical-model/src/settling-document.js';
import {
  MOST_TICKED_GROUPS,
  type CompiledTickAction,
} from '../../canonical-model/src/tick-actions.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { CurrentPolicyGateway } from '../../runtime/src/request-runtime-view.js';
import { fieldsHiddenFromRoles } from '../../runtime/src/role-reads.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  SemanticOperationPolicyDeniedError,
  type CashAccountChoice,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  TickRefusal,
  TickRowsLeft,
  TickStopped,
  type TickedHalf,
  type TickedRow,
  type TickResult,
  type TickRun,
} from '../../runtime/src/tick-engine.js';
import { storageOf } from './charge-so-far.js';
import { readCompanyCivilDays } from './company-civil-days.js';
import { planJournalEntries } from './entry-plan.js';
import { counterpartyLockText } from './issue-locks.js';
import { fieldOf, queryOf } from './line-stock-position-read.js';
import { LineStockStorage } from './line-stock-guard.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  withConfirmedStepRequest,
  withRecordWrite,
} from './record-writer-transaction.js';
import { withTrustedRequestRead } from './request-context.js';
import { tickedOnly, type StepEngine } from './step-engines.js';
import { lockStepRecords } from './step-locks.js';
import {
  readMinor,
  trimmedText,
} from '../../canonical-model/src/money-text.js';

const CASH_ACCOUNT_OPEN = `ledger.ambiguousRole: ${LEDGER_CASH_ROLE}`;

export interface Shape {
  /** The new document. */
  readonly pays: OpenItemTypeBinding;
  /** What it is used on: the types of the ticked rows, each with the operation
   * that uses it there. */
  readonly opens: readonly {
    readonly item: OpenItemTypeBinding;
    readonly apply: string;
  }[];
  readonly nameFieldId: string;
  readonly dateFieldId: string;
  readonly amountFieldId: string;
  readonly partyEntityId: string;
  readonly create: string;
  readonly issue: string;
}

/** The cash accounts of a company a person may pick for the new document. */
export const cashChoices = async (
  client: PoolClient,
  view: RequestRuntimeView,
  { issue }: Pick<Shape, 'issue'>,
  company: string,
): Promise<readonly CashAccountChoice[]> =>
  (
    await client.query<{ choices: CashAccountChoice[] | null }>(
      'SELECT platform.open_item_cash_choices($1,$2,$3) AS choices',
      [view.release.releaseId, issue, company],
    )
  ).rows[0]?.choices ?? [];

/** What the released application of one document to these rows is made of. */
function shapeOf(
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  { on }: Pick<CompiledTickAction, 'on'>,
): Shape | null {
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).filter((op) => op.lifecycle === 'active');
  const bindings = on.flatMap(({ entityId, operationId }) => {
    const apply = catalog.find((op) => op.operationId === operationId);
    const binding = apply && 'openItem' in apply ? apply.openItem : undefined;
    return binding?.bindingVersion === 'openItem.apply/v1' &&
      binding.target.entityId === entityId
      ? [{ binding, apply: operationId }]
      : [];
  });
  const paying = bindings[0]?.binding.source.entityId;
  if (
    paying === undefined ||
    bindings.length !== on.length ||
    // One document for a party: every type is settled by the same kind of it.
    bindings.some(({ binding }) => binding.source.entityId !== paying)
  )
    return null;
  const issue = catalog.find(
    (op) =>
      'openItem' in op &&
      isOpenItemIssue(op.openItem) &&
      op.openItem.item.entityId === paying,
  );
  const own =
    issue && 'openItem' in issue && isOpenItemIssue(issue.openItem)
      ? issue.openItem.item
      : undefined;
  const create = catalog.find(
    (op) =>
      op.effect.kind === 'createRecordEffect' &&
      op.effect.entity.targetId === paying,
  );
  const party = target.relations.find(
    (r) => r.relationId === own?.counterpartyRelationId,
  );
  return issue &&
    own?.posting?.counterRole.defaultRoleId === LEDGER_CASH_ROLE &&
    own.amountFieldId &&
    create &&
    party
    ? {
        pays: own,
        opens: bindings.map(({ binding, apply }) => ({
          item: binding.target,
          apply,
        })),
        nameFieldId: fieldOf(paying, 'name'),
        dateFieldId: own.posting.documentDateFieldId,
        amountFieldId: own.amountFieldId,
        partyEntityId: party.targetEntityId,
        create: create.operationId,
        issue: issue.operationId,
      }
    : null;
}

/** An open document as it stands now. */
export interface OpenRow {
  readonly entityId: string;
  readonly recordId: string;
  readonly revision: number;
  readonly partyId: string;
  readonly currency: string;
  readonly balance: string;
  /** Its own date, where it has one. */
  readonly day: string | null;
}

/** Exactly these documents of one company: those still open, or all. */
export async function readOpenRows(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  opens: readonly { readonly item: OpenItemTypeBinding }[],
  company: string,
  only: readonly Pick<TickedRow, 'entityId' | 'recordId'>[],
  open: boolean,
): Promise<readonly OpenRow[]> {
  const found: OpenRow[] = [];
  for (const { item } of opens) {
    const ids = only.flatMap(({ entityId, recordId }) =>
      entityId === item.entityId ? [recordId] : [],
    );
    if (ids.length)
      found.push(...(await readType(client, target, item, company, ids, open)));
  }
  return found.sort((a, b) => (a.recordId < b.recordId ? -1 : 1));
}
async function readType(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  item: OpenItemTypeBinding,
  company: string,
  only: readonly string[],
  open: boolean,
): Promise<readonly OpenRow[]> {
  const storage = new LineStockStorage(target);
  const entity = storage.entity(item.entityId);
  const stored = (fieldId: string) =>
    entity.derivedStateFields?.find((d) => d.fieldId === fieldId)?.physicalName;
  const column = (fieldId: string) =>
    `x.${stored(fieldId) ? `"${stored(fieldId)!}"` : storage.column(entity, fieldId)}`;
  const { rows } = await client.query<OpenRow>(
    `SELECT $5::text AS "entityId", x.${storage.id(entity)}::text AS "recordId",
            x.${storage.revision(entity)}::int AS revision,
            x.${storage.relation(entity, item.counterpartyRelationId)}::text AS "partyId",
            ${column(item.currencyFieldId)}::text AS currency,
            ${column(item.balanceFieldId)}::text AS balance,
            ${item.posting ? `to_char(${column(item.posting.documentDateFieldId)}, 'YYYY-MM-DD')` : 'NULL::text'} AS day
       FROM ${storage.table(entity)} x
      WHERE x.tenant_id = north_star_internal.trusted_tenant_id()
        AND x.environment_id = north_star_internal.trusted_environment_id()
        AND x.${storage.company(entity)} = $1::uuid AND x.${storage.archived(entity)} IS NULL
        AND (NOT $4::boolean OR (${column(item.stateFieldId)}::text = ANY($3::text[])
                                 AND ${column(item.balanceFieldId)} > 0))
        AND x.${storage.id(entity)} = ANY($2::uuid[])
      ORDER BY 1`,
    [
      company,
      only,
      [item.states.open, item.states.partiallySettled],
      open,
      item.entityId,
    ],
  );
  return rows;
}

/**
 * These documents, held until the transaction ends, as they stand now: the keys
 * of their parties, then documents and parties in one order, then a second read.
 * One that is not as it was read ends the press.
 */
export async function holdOpenRows(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  {
    opens,
    partyEntityId,
  }: Pick<Shape, 'partyEntityId'> & {
    readonly opens: Parameters<typeof readOpenRows>[2];
  },
  scope: { readonly tenantId: string; readonly environmentId: string },
  company: string,
  wanted: readonly Pick<TickedRow, 'entityId' | 'recordId' | 'revision'>[],
): Promise<readonly OpenRow[]> {
  const read = () =>
    withModuleRuntimeRole(client, () =>
      readOpenRows(client, target, opens, company, wanted, true),
    );
  // Apply takes the party's key before its documents; so does this, for all.
  const parties = [...new Set((await read()).map((row) => row.partyId))].sort();
  for (const text of parties
    .map((id) => counterpartyLockText(scope, company, id))
    .sort())
    await client.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      [text],
    );
  await withModuleRuntimeRole(client, () =>
    lockStepRecords(
      client,
      target,
      scope,
      wanted.map(({ entityId, recordId }) => ({ entityId, recordId })),
      parties.map((recordId) => ({ entityId: partyEntityId, recordId })),
    ),
  );
  const now = await read();
  const left = wanted.filter(
    ({ entityId, recordId, revision }) =>
      !now.some(
        (one) =>
          one.entityId === entityId &&
          one.recordId === recordId &&
          one.revision === revision &&
          parties.includes(one.partyId),
      ),
  );
  if (left.length) throw new TickRowsLeft(left.map((row) => row.recordId));
  return now;
}

export const units = (amount: string, scale: number): bigint => {
  const value = readMinor(amount, scale);
  if (value === null) throw new RangeError('not an amount');
  return value;
};
/** Without zeros at its end, as a stored amount is given to a form. */
export const decimal = trimmedText;

export const SETTLE_DATE = 'date';
export const SETTLE_ACCOUNT = 'account';
/** Only what the ticked rows need: the rights of no other type are asked. */
const ofRows = (
  { on }: Pick<CompiledTickAction, 'on'>,
  rows: readonly Pick<TickedRow, 'entityId'>[],
): Pick<CompiledTickAction, 'on'> => ({
  on: on.filter(({ entityId }) =>
    rows.some((row) => row.entityId === entityId),
  ),
});
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const isDay = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/u.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;

export function settling(
  pool: Pool,
  policy: CurrentPolicyGateway,
  queries: Pick<SemanticQueryGateway, 'authorizeWholeTypes'>,
  operations: Pick<
    SemanticOperationGateway,
    'invoke' | 'prepareIssueConfirmation' | 'reviewUse'
  >,
  mediation: Pick<
    SemanticOperationMediationAuthority,
    'issueInvocation' | 'issueConfirmationGrant'
  >,
) {
  type OperationView = Parameters<typeof operations.invoke>[0];
  /** Whole documents only: who sees only their own, or not one of these
   * fields, settles none rather than a part of what is owed. */
  const mayReadAll = async (
    view: RequestRuntimeView,
    company: string,
    { pays, opens, amountFieldId }: Shape,
  ) => {
    const items = [pays, ...opens.map(({ item }) => item)];
    const read = await queries.authorizeWholeTypes(
      view as Parameters<typeof queries.authorizeWholeTypes>[0],
      items.map(({ entityId }) => ({
        entityId,
        queryId: queryOf(entityId),
      })),
      company,
    );
    const hidden = await fieldsHiddenFromRoles(
      policy,
      view,
      [
        amountFieldId,
        ...items.flatMap((item) => [
          item.counterpartyRelationId,
          item.currencyFieldId,
          item.numberFieldId,
          item.totalFieldId,
          item.balanceFieldId,
          item.stateFieldId,
        ]),
      ].filter((id) => id !== undefined),
      [company],
    );
    return !!read && !hidden.length;
  };

  /** A result is known by whom and what it is for, never by its place. */
  const partOf = (one: {
    readonly partyId: string;
    readonly currency: string;
  }) => `settled ${one.partyId} ${one.currency}`;

  const run = async (
    { view, company, action, key, rows: wanted, answers }: TickRun,
    /** Of one document alone the keys need no name of its party. */
    called: typeof partOf = partOf,
  ): Promise<readonly TickResult[]> => {
    const target = await storageOf(pool, view);
    const shape = shapeOf(view, target, ofRows(action, wanted));
    if (!shape || !company || !(await mayReadAll(view, company, shape)))
      throw new SemanticOperationPolicyDeniedError(
        action.operationId,
        view as OperationView,
      );
    const context = trustedContextForRequestRuntimeView(view);
    const date = answers.once[SETTLE_DATE];
    const account = answers.once[SETTLE_ACCOUNT];
    if (!isDay(date)) throw new TickRefusal('Give the date first.');
    const scope = {
      tenantId: view.tenantId,
      environmentId: view.environmentId,
    };
    const documents = await withRecordWrite(pool, context, async (client) => {
      const today = (
        await withModuleRuntimeRole(client, () =>
          readCompanyCivilDays(client, company, new Date(), [0]),
        )
      ).get(0)!.day;
      if (date > today)
        throw new TickRefusal(
          'The date is after today. The books take it on that day or later.',
        );
      return holdOpenRows(client, target, shape, scope, company, wanted);
    });
    const groups = [
      ...Map.groupBy(
        documents,
        (one) => `${one.partyId} ${one.currency}`,
      ).entries(),
    ]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([, own]) => own);
    if (groups.length > MOST_TICKED_GROUPS)
      throw new TickRefusal(
        `The ticked rows make ${String(groups.length)} documents, one for each party and currency. One press makes at most ${String(MOST_TICKED_GROUPS)}: tick fewer.`,
      );
    const invoke = async (
      step: RequestRuntimeView,
      operationId: string,
      input: ImmutableJsonValue,
      part: string,
      confirmed: boolean,
    ) => {
      const own = step as OperationView;
      const done = await operations.invoke(
        own,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input,
          idempotencyKey: openedRecordKey(key, part),
          confirmationGrant: confirmed
            ? mediation.issueConfirmationGrant(own, operationId, input)
            : null,
        },
        mediation.issueInvocation(own, 'UI', company),
      );
      if (done.outcome !== 'succeeded')
        throw new SemanticOperationPolicyDeniedError(operationId, own);
    };
    const { scale } = shape.pays;
    const documentsMade = groups.map((own) => ({
      part: called(own[0]!),
      own,
      recordId: openedRecordKey(key, `${called(own[0]!)} record`),
      partyId: own[0]!.partyId,
      currency: own[0]!.currency,
      amount: decimal(
        own.reduce((sum, one) => sum + units(one.balance, scale), 0n),
        scale,
      ),
    }));
    /** One step for one party; a refusal names it. */
    const step = async <T>(
      { part: own, partyId }: (typeof documentsMade)[number],
      part: string,
      work: (child: RequestRuntimeView) => Promise<T>,
    ): Promise<T> => {
      try {
        return await withConfirmedStepRequest(
          view,
          openedRecordKey(key, `${own} ${part} request`),
          work,
        );
      } catch (error) {
        throw new TickStopped(
          { of: { entityId: shape.partyEntityId, recordId: partyId } },
          error,
        );
      }
    };
    for (const one of documentsMade)
      await step(one, 'create', (child) =>
        invoke(
          child,
          shape.create,
          {
            recordId: one.recordId,
            legalEntityId: company,
            values: {
              [shape.nameFieldId]: `${action.button} ${date}`,
              [shape.pays.currencyFieldId]: one.currency,
              [shape.dateFieldId]: date,
              [shape.amountFieldId]: one.amount,
            },
            relations: { [shape.pays.counterpartyRelationId]: one.partyId },
          },
          `${one.part} create`,
          false,
        ),
      );
    // Every lock of every entry, before the first one is written.
    await withRecordWrite(pool, context, (client) =>
      planJournalEntries(client, view.release.releaseId, {
        companyId: company,
        slips: 0,
        items: [],
        series: documentsMade.map(() => shape.pays.number.sequenceId),
      }),
    );
    // CURRENCY-1: an account takes one currency. The one a person picked is for
    // the documents in it; the others go through the one account of theirs.
    const picked =
      typeof account === 'string' && UUID.test(account) ? account : undefined;
    const offered = picked
      ? await withRecordWrite(pool, context, (client) =>
          cashChoices(client, view, shape, company),
        )
      : [];
    const pickedIn = offered.find((one) => one.accountId === picked)?.currency;
    const accountFor = (currency: string) =>
      pickedIn === undefined || pickedIn === currency ? picked : undefined;
    const results: TickResult[] = [];
    for (const one of documentsMade) {
      const review = await step(one, 'issue', async (child) => {
        const prepared = await operations
          .prepareIssueConfirmation(
            child as OperationView,
            shape.issue,
            one.recordId,
            company,
            undefined,
            accountFor(one.currency),
            // The one yes of this press covers it: no token of its own leaves.
            false,
          )
          .catch((error: unknown) => {
            // The refusal ended the transaction, so it comes as the books said it.
            const why = error instanceof Error ? error.message : '';
            const [, home] = /^ledger\.cashMovedNeeded: .*, (\w+), \w+$/u.exec(
              why,
            ) ?? [undefined, pickedIn];
            if (
              home !== undefined &&
              home !== one.currency &&
              (why.startsWith('ledger.cashMovedNeeded:') ||
                why === CASH_ACCOUNT_OPEN)
            )
              throw new TickRefusal(
                offered.some(({ currency }) => currency === one.currency)
                  ? `The account you picked is in ${home}. For what is owed in ${one.currency} there is not one account to take by itself. Tick the papers in one currency at a time.`
                  : `The money would go through an account in ${home}, and there is none in ${one.currency}. What the bank shows for each payment in ${one.currency} has to be typed, and there is no place for it here. Pay these one at a time, each with a payment of its own.`,
              );
            throw error;
          });
        await invoke(
          child,
          shape.issue,
          prepared.review.input,
          `${one.part} issue`,
          true,
        );
        return prepared.review;
      });
      let revision =
        (review.input as { readonly expectedRevision: number })
          .expectedRevision + 1;
      // CURRENCY-1: what each use gains or loses in the currency of the books.
      const said: string[] = [];
      for (const { item, apply } of shape.opens) {
        const own = one.own.filter((open) => open.entityId === item.entityId);
        if (!own.length) continue;
        const expectedRevision = revision;
        revision += 1;
        await step(one, `apply ${item.entityId}`, async (child) => {
          const input = {
            recordId: one.recordId,
            expectedRevision,
            arguments: {
              lines: own.map((open) => ({
                applicationId: openedRecordKey(key, `applied ${open.recordId}`),
                target: open.recordId,
                amount: decimal(units(open.balance, scale), scale),
              })),
            },
          };
          const words = await operations.reviewUse(
            child as OperationView,
            apply,
            input,
            company,
          );
          if (words) said.push(words);
          await invoke(
            child,
            apply,
            input,
            `${one.part} apply ${item.entityId}`,
            true,
          );
        });
      }
      results.push({
        recordIds: one.own.map((open) => open.recordId),
        of: { entityId: shape.partyEntityId, recordId: one.partyId },
        summary: review.summary,
        columns: review.columns,
        rows: review.rows,
        said,
        ...(review.warnings?.length && { warned: review.warnings }),
        // The yes covers them: read again at the press, and compared.
        ...(said.length && {
          read: createHash('sha256').update(JSON.stringify(said)).digest('hex'),
        }),
        money: { currency: one.currency, amount: one.amount },
        parts: Object.fromEntries(
          one.own.map((open) => [
            open.recordId,
            decimal(units(open.balance, scale), scale),
          ]),
        ),
        made: { entityId: shape.pays.entityId, recordId: one.recordId },
      });
    }
    return results;
  };

  const half: TickedHalf = {
    async operationIds(view, { on }, entityId) {
      const shape = shapeOf(view, await storageOf(pool, view), {
        on: on.filter((one) => one.entityId === entityId),
      });
      return (
        shape && [shape.create, shape.issue, ...shape.opens.map((o) => o.apply)]
      );
    },
    questions: () => [
      { name: SETTLE_DATE, label: 'Date', kind: 'date', start: 'today' },
    ],
    /** Several accounts could carry it: a person picks one. */
    async questionOf({ view, company, action }, error) {
      if (!(error instanceof Error) || error.message !== CASH_ACCOUNT_OPEN)
        return null;
      const shape = shapeOf(view, await storageOf(pool, view), action);
      if (!shape || !company) return null;
      const choices = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) => cashChoices(client, view, shape, company),
      );
      return choices.length
        ? {
            name: SETTLE_ACCOUNT,
            label:
              'This company has more than one cash account. Which one do these leave?',
            kind: 'choice',
            choices: choices.map((one) => ({
              value: one.accountId,
              label: `${one.code} ${one.label}`,
            })),
          }
        : null;
    },
    async before({ view, company, action, key, rows }, standing) {
      const target = await storageOf(pool, view);
      const shape = shapeOf(view, target, ofRows(action, rows));
      if (!shape || !company) return null;
      // Paid since, so not open any more: whose they were stays.
      const documents = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          withModuleRuntimeRole(client, () =>
            readOpenRows(client, target, shape.opens, company, rows, false),
          ),
      );
      const parts = [...new Set(documents.map(partOf))];
      const keyOf = (part: string) => openedRecordKey(key, `${part} create`);
      const found = await standing(parts.map(keyOf));
      return found.size
        ? parts
            .filter((part) => found.has(keyOf(part)))
            .map((part) => ({
              entityId: shape.pays.entityId,
              recordId: openedRecordKey(key, `${part} record`),
            }))
        : null;
    },
    run: (all) => run(all),
  };
  return {
    half,
    run,
    shapeOf: async (
      view: RequestRuntimeView,
      action: Pick<CompiledTickAction, 'on'>,
    ) => shapeOf(view, await storageOf(pool, view), action),
    mayReadAll,
  };
}
export const settleRows = (...of: Parameters<typeof settling>): StepEngine =>
  tickedOnly('settle', settling(...of).half);

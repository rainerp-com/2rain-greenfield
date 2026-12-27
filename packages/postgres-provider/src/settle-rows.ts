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

interface Shape {
  /** The new document. */
  readonly pays: OpenItemTypeBinding;
  /** What it is used on: the type of the ticked rows. */
  readonly open: OpenItemTypeBinding;
  readonly nameFieldId: string;
  readonly dateFieldId: string;
  readonly amountFieldId: string;
  readonly partyEntityId: string;
  readonly create: string;
  readonly issue: string;
  readonly apply: string;
}

/** What the released application of one document to these rows is made of. */
function shapeOf(
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  { operationId, entityId }: CompiledTickAction,
): Shape | null {
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).filter((op) => op.lifecycle === 'active');
  const apply = catalog.find((op) => op.operationId === operationId);
  const binding = apply && 'openItem' in apply ? apply.openItem : undefined;
  if (
    binding?.bindingVersion !== 'openItem.apply/v1' ||
    binding.target.entityId !== entityId
  )
    return null;
  const paying = binding.source.entityId;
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
        open: binding.target,
        nameFieldId: fieldOf(paying, 'name'),
        dateFieldId: own.posting.documentDateFieldId,
        amountFieldId: own.amountFieldId,
        partyEntityId: party.targetEntityId,
        create: create.operationId,
        issue: issue.operationId,
        apply: operationId,
      }
    : null;
}

/** An open document as it stands now. */
interface OpenRow {
  readonly recordId: string;
  readonly revision: number;
  readonly partyId: string;
  readonly currency: string;
  readonly balance: string;
}

const units = (amount: string, scale: number): bigint => {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(amount);
  const part = (match?.[3] ?? '').replace(/0+$/u, '');
  if (!match || part.length > scale) throw new RangeError('not an amount');
  const value = BigInt(match[2]! + part.padEnd(scale, '0'));
  return match[1] ? -value : value;
};
/** Without zeros at its end, as a stored amount is given to a form. */
const decimal = (value: bigint, scale: number): string => {
  const digits = value.toString().padStart(scale + 1, '0');
  const part = scale ? digits.slice(-scale).replace(/0+$/u, '') : '';
  return `${scale ? digits.slice(0, -scale) : digits}${part && `.${part}`}`;
};

export const SETTLE_DATE = 'date';
export const SETTLE_ACCOUNT = 'account';
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const isDay = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/u.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;

export function settleRows(
  pool: Pool,
  policy: CurrentPolicyGateway,
  queries: Pick<SemanticQueryGateway, 'authorizeWholeTypes'>,
  operations: Pick<
    SemanticOperationGateway,
    'invoke' | 'prepareIssueConfirmation'
  >,
  mediation: Pick<
    SemanticOperationMediationAuthority,
    'issueInvocation' | 'issueConfirmationGrant'
  >,
): StepEngine {
  type OperationView = Parameters<typeof operations.invoke>[0];
  /** Whole documents only: who sees only their own, or not one of these
   * fields, settles none rather than a part of what is owed. */
  const mayReadAll = async (
    view: RequestRuntimeView,
    company: string,
    { pays, open, amountFieldId }: Shape,
  ) => {
    const items = [pays, open];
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

  /** Exactly these documents of one company: those still open, or all. */
  const readRows = async (
    client: PoolClient,
    target: StorageTargetPayloadV1,
    { open: item }: Pick<Shape, 'open'>,
    company: string,
    only: readonly string[],
    open: boolean,
  ): Promise<readonly OpenRow[]> => {
    const storage = new LineStockStorage(target);
    const entity = storage.entity(item.entityId);
    const stored = (fieldId: string) =>
      entity.derivedStateFields?.find((d) => d.fieldId === fieldId)
        ?.physicalName;
    const column = (fieldId: string) =>
      `x.${stored(fieldId) ? `"${stored(fieldId)!}"` : storage.column(entity, fieldId)}`;
    const { rows } = await client.query<OpenRow>(
      `SELECT x.${storage.id(entity)}::text AS "recordId",
              x.${storage.revision(entity)}::int AS revision,
              x.${storage.relation(entity, item.counterpartyRelationId)}::text AS "partyId",
              ${column(item.currencyFieldId)}::text AS currency,
              ${column(item.balanceFieldId)}::text AS balance
         FROM ${storage.table(entity)} x
        WHERE x.tenant_id = north_star_internal.trusted_tenant_id()
          AND x.environment_id = north_star_internal.trusted_environment_id()
          AND x.${storage.company(entity)} = $1::uuid AND x.${storage.archived(entity)} IS NULL
          AND (NOT $4::boolean OR (${column(item.stateFieldId)}::text = ANY($3::text[])
                                   AND ${column(item.balanceFieldId)} > 0))
          AND x.${storage.id(entity)} = ANY($2::uuid[])
        ORDER BY 1`,
      [company, only, [item.states.open, item.states.partiallySettled], open],
    );
    return rows;
  };

  /** A result is known by whom and what it is for, never by its place. */
  const partOf = (one: {
    readonly partyId: string;
    readonly currency: string;
  }) => `settled ${one.partyId} ${one.currency}`;

  const run = async ({
    view,
    company,
    action,
    key,
    rows: wanted,
    answers,
  }: TickRun): Promise<readonly TickResult[]> => {
    const target = await storageOf(pool, view);
    const shape = shapeOf(view, target, action);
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
      const ids = wanted.map((row) => row.recordId);
      const read = () =>
        withModuleRuntimeRole(client, () =>
          readRows(client, target, shape, company, ids, true),
        );
      // Apply takes the party's key before its documents; so does this, for all.
      const parties = [
        ...new Set((await read()).map((row) => row.partyId)),
      ].sort();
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
          ids.map((recordId) => ({ entityId: shape.open.entityId, recordId })),
          parties.map((recordId) => ({
            entityId: shape.partyEntityId,
            recordId,
          })),
        ),
      );
      const now = await read();
      const left = wanted.filter(
        ({ recordId, revision }) =>
          !now.some(
            (one) =>
              one.recordId === recordId &&
              one.revision === revision &&
              parties.includes(one.partyId),
          ),
      );
      if (left.length) throw new TickRowsLeft(left.map((row) => row.recordId));
      return now;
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
      part: partOf(own[0]!),
      own,
      recordId: openedRecordKey(key, `${partOf(own[0]!)} record`),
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
    const results: TickResult[] = [];
    for (const one of documentsMade) {
      const review = await step(one, 'issue', async (child) => {
        const prepared = await operations.prepareIssueConfirmation(
          child as OperationView,
          shape.issue,
          one.recordId,
          company,
          undefined,
          typeof account === 'string' && UUID.test(account)
            ? account
            : undefined,
          // The one yes of this press covers it: no token of its own leaves.
          false,
        );
        await invoke(
          child,
          shape.issue,
          prepared.review.input,
          `${one.part} issue`,
          true,
        );
        return prepared.review;
      });
      await step(one, 'apply', (child) =>
        invoke(
          child,
          shape.apply,
          {
            recordId: one.recordId,
            expectedRevision:
              (review.input as { readonly expectedRevision: number })
                .expectedRevision + 1,
            arguments: {
              lines: one.own.map((open) => ({
                applicationId: openedRecordKey(key, `applied ${open.recordId}`),
                target: open.recordId,
                amount: decimal(units(open.balance, scale), scale),
              })),
            },
          },
          `${one.part} apply`,
          true,
        ),
      );
      results.push({
        recordIds: one.own.map((open) => open.recordId),
        of: { entityId: shape.partyEntityId, recordId: one.partyId },
        summary: review.summary,
        columns: review.columns,
        rows: review.rows,
        said: [],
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

  return tickedOnly('settle', {
    async operationIds(view, action) {
      const shape = shapeOf(view, await storageOf(pool, view), action);
      return shape && [shape.create, shape.issue, shape.apply];
    },
    questions: () => [
      { name: SETTLE_DATE, label: 'Date', kind: 'date', start: 'today' },
    ],
    /** Several accounts could carry it: a person picks one. */
    async questionOf({ view, company, action }, error) {
      if (
        !(error instanceof Error) ||
        error.message !== `ledger.ambiguousRole: ${LEDGER_CASH_ROLE}`
      )
        return null;
      const shape = shapeOf(view, await storageOf(pool, view), action);
      if (!shape || !company) return null;
      const { rows } = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          client.query<{ choices: CashAccountChoice[] | null }>(
            'SELECT platform.open_item_cash_choices($1,$2,$3) AS choices',
            [view.release.releaseId, shape.issue, company],
          ),
      );
      const choices = rows[0]?.choices ?? [];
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
      const shape = shapeOf(view, target, action);
      if (!shape || !company) return null;
      // Paid since, so not open any more: whose they were stays.
      const documents = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          withModuleRuntimeRole(client, () =>
            readRows(
              client,
              target,
              shape,
              company,
              rows.map((row) => row.recordId),
              false,
            ),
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
    run,
  });
}

/**
 * RETURN-CREDIT-1: the press "Draft a credit for what came back". It makes one
 * draft credit note per invoice concerned through the credit type's OWN create
 * operation (as Raise does), so every calculated value, write rule and link
 * check runs as for a person's create. No money moves and nothing is issued.
 * What it drafts is worked out twice from the same reading
 * (`planReturnCredit`): once to say and to check the person's rights, and
 * again inside the create's transaction under the locks of the record and its
 * invoices. When the two differ nothing is made.
 */
import { givesTimeBack } from '../../canonical-model/src/document-generation-schema.js';
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  DOCGEN_CAPABILITY,
  DOCGEN_CREDIT_CAP,
  DOCGEN_LINE_CAP,
  docgenLineNumberFieldId,
} from '../../canonical-model/src/document-generation.js';
import { WORKED_WORDS } from '../../canonical-model/src/worked-line.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import type { ReturnCreditOffer } from '../../canonical-model/src/return-credit.js';
import {
  readableRecordTypes,
  sayFor,
  storedPressNotes,
} from '../../runtime/src/press-notes.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  digestOperationInput,
  parentGuardsFromCatalog,
  parsePinnedOperationCatalog,
  type RegisteredCapabilityOperationExecutionRequest,
  type RegisteredRecordOperationDefinition,
  type SemanticOperationExecutionRequest,
  type SemanticOperationResultEnvelope,
  type TaskStepPreview,
  type TaskStepPreviewRequest,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import type { PostgresCapabilityOperationExecutorContext } from './capability-operation-executor-factory.js';
import { storageOf } from './charge-so-far.js';
import { oneSentenceEach } from './docgen-bill.js';
import { LineStockStorage } from './line-stock-guard.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { companyAccountHorizon } from './open-item-detail.js';
import {
  centsText,
  planReturnCredit,
  returnCreditBindings,
  type CreditDraft,
  type ReturnCreditBinding,
  type ReturnCreditPlan,
} from './return-credit-plan.js';
import {
  planUnusedTime,
  unusedTimeBindings,
  unusedTimeRows,
  type UnusedTimeBinding,
  type UnusedTimePlan,
} from './unused-time-plan.js';
import { workedCreditsLeft } from './worked-credits.js';
import { recordSuppliedLines } from './open-item-capability-executor.js';
import { withTrustedRequestTransaction } from './request-context.js';

export const CREDIT_STALE =
  'Something changed on this record, its returns or its invoices. Look at it again and press once more; nothing was drafted.';
const NO_RIGHT =
  'You need the right to read the invoice and its amounts to draft a credit.';

function refused(reason: string): never {
  throw Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
}

type View = Parameters<SemanticQueryGateway['previewEligibility']>[0];
type Queries = Pick<SemanticQueryGateway, 'previewEligibility' | 'invoke'>;

/**
 * Whether this person may read the invoices and the amounts on them. Asked
 * first without reading; then one line and the total of each invoice are read
 * as the person's own, because a field can be withheld by itself.
 */
export async function readsInvoices(
  queries: Queries,
  view: View,
  company: string,
  binding: Pick<ReturnCreditBinding, 'credit'>,
  invoices: ReturnCreditPlan['invoices'],
): Promise<boolean> {
  const { invoice } = binding.credit.credits;
  const types = [invoice.entityId, invoice.lines.entityId];
  if ((await readableRecordTypes(view, queries, company, types)).size !== 2)
    return false;
  const shown = async (entityId: string, recordId: string, field: string) => {
    const query = pinnedRecordReadQuery(view, entityId);
    const scope = query?.legalEntityScope;
    if (!query || !scope) return false;
    const read = await queries.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: { recordId, [scope.operand.parameterId]: company },
    });
    const row = read.records.find((one) => one.recordId === recordId);
    return (
      !!row &&
      !row.withheldFieldIds?.includes(field) &&
      Object.hasOwn(row.values, field)
    );
  };
  try {
    for (const { recordId, lineId } of invoices)
      if (
        !(await shown(invoice.entityId, recordId, invoice.totalFieldId)) ||
        !(await shown(
          invoice.lines.entityId,
          lineId,
          invoice.lines.amountFieldId,
        ))
      )
        return false;
    return true;
  } catch {
    // An answer that cannot be had is a no.
    return false;
  }
}

/** What two readings must agree on: every invoice, line, quantity and cent. */
const drawn = (drafts: readonly CreditDraft[]) =>
  JSON.stringify(drafts, (_, value: unknown) =>
    typeof value === 'bigint' ? value.toString() : value,
  );

/** The deterministic ID of one press's draft for one invoice. */
function draftId(operationId: string, ...parts: readonly string[]): string {
  const hex = createHash('sha256')
    .update([operationId, ...parts].join('\u0000'))
    .digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function stateProblem(
  binding: Pick<ReturnCreditBinding | UnusedTimeBinding, 'generation'>,
  plan: ReturnCreditPlan,
): string | null {
  const { generation } = binding;
  return generation.gateStateIds?.length &&
    !generation.gateStateIds.includes(plan.state ?? '')
    ? `${generation.label} is not available in this record's current state.`
    : null;
}

const NOTHING_UNUSED =
  'Nothing was billed ahead for time that this record did not use, so there is nothing to credit.';
const NOTHING_CORRECTED =
  'No invoiced time of this record was corrected to less, so there is nothing to credit.';
const isUnused = (
  binding: ReturnCreditBinding | UnusedTimeBinding,
): binding is UnusedTimeBinding => givesTimeBack(binding.generation.target);
const isCorrected = (
  binding: Pick<ReturnCreditBinding | UnusedTimeBinding, 'generation'>,
) => binding.generation.target.kind === 'correctedTime';

/** What the button would draft now: goods that came back, or time not used. */
async function planCredit(
  { ctx, storage, binding, company, recordId }: Asked,
  {
    context,
    view,
  }: Pick<RegisteredCapabilityOperationExecutionRequest, 'context' | 'view'>,
  client: PoolClient,
  lock?: readonly string[],
): Promise<ReturnCreditPlan | UnusedTimePlan> {
  const asked = {
    client,
    storage,
    context,
    company,
    recordId,
    ...(lock && { lock }),
  };
  const plan = isUnused(binding)
    ? await planUnusedTime({ ...asked, ctx, view, binding })
    : await planReturnCredit({ ...asked, binding });
  if (!plan.drafts.length) return plan;
  // TIME-PRICE-1: lines go back with what was worked out from them.
  const drafts: CreditDraft[] = [];
  for (const draft of plan.drafts) {
    const adds = new Map<string, bigint>();
    for (const { invoiceLineId, cents } of draft.lines)
      adds.set(invoiceLineId, (adds.get(invoiceLineId) ?? 0n) + cents);
    const left = await workedCreditsLeft(
      client,
      {
        storage,
        operations: (
          view.projections.operation.payload as { operations: unknown }
        ).operations,
        scope: {
          tenantId: context.tenantId,
          environmentId: context.environmentId,
          company,
        },
      },
      binding.credit.credits,
      draft.invoiceId,
      adds,
    );
    drafts.push({
      ...draft,
      lines: [
        ...draft.lines,
        ...left.map(({ invoiceLineId, name, cents }) => ({
          invoiceLineId,
          quantity: null,
          cents,
          words: WORKED_WORDS.creditBack(name),
          worked: true as const,
        })),
      ],
    });
  }
  return { ...plan, drafts };
}

const NOTHING_BACK =
  'No confirmed return of this record brought anything back, so there is nothing to credit.';

/** The sentences this person may read about the plan. */
async function saidOf(
  queries: Queries,
  view: View,
  company: string,
  plan: ReturnCreditPlan,
) {
  return sayFor(
    plan.notes,
    await readableRecordTypes(
      view,
      queries,
      company,
      plan.notes.flatMap(({ about }) => about),
    ),
  );
}

interface Asked {
  readonly ctx: PostgresCapabilityOperationExecutorContext;
  readonly storage: StorageTargetPayloadV1;
  readonly binding: ReturnCreditBinding | UnusedTimeBinding;
  readonly company: string;
  readonly recordId: string;
}

/** Read, check the rights, and refuse in words what cannot be drafted. */
async function prepared(
  asked: Asked,
  request: Pick<
    RegisteredCapabilityOperationExecutionRequest,
    'context' | 'view'
  >,
  expectedRevision: number,
) {
  const { ctx, binding, company } = asked;
  const plan = await withTrustedRequestTransaction(
    ctx.pool,
    request.context,
    (client) => planCredit(asked, request, client),
  );
  if (plan.revision !== expectedRevision) refused(CREDIT_STALE);
  const problem = stateProblem(binding, plan);
  if (problem) refused(problem);
  if (!plan.anythingBack)
    refused(
      isCorrected(binding)
        ? NOTHING_CORRECTED
        : isUnused(binding)
          ? NOTHING_UNUSED
          : NOTHING_BACK,
    );
  if (
    !(await readsInvoices(
      ctx.queryGateway,
      request.view as View,
      company,
      binding,
      plan.invoices,
    ))
  )
    refused(NO_RIGHT);
  const notes = await saidOf(
    ctx.queryGateway,
    request.view as View,
    company,
    plan,
  );
  if (!plan.drafts.length)
    refused(
      oneSentenceEach([
        ...notes.map(({ text }) => text),
        ...(plan.unstated
          ? ['Nothing is drafted.']
          : ['There is nothing left to credit.']),
      ]),
    );
  if (
    plan.drafts.length > DOCGEN_CREDIT_CAP ||
    plan.drafts.some((draft) => draft.lines.length > DOCGEN_LINE_CAP)
  )
    refused(
      `This would make more than ${String(DOCGEN_CREDIT_CAP)} credit notes, or one with more than ${String(DOCGEN_LINE_CAP)} lines. Enter these credits by hand.`,
    );
  return { plan, notes };
}

/** What Confirm would draft, line by line, with every sentence beside it. */
export async function previewCredit(
  asked: Omit<Asked, 'company' | 'recordId'>,
  request: TaskStepPreviewRequest,
): Promise<TaskStepPreview | null> {
  const { recordId, company } = request;
  if (request.retryOf !== undefined) {
    const { context } = request;
    const done = await withTrustedRequestTransaction(
      asked.ctx.pool,
      context,
      (client) =>
        pressed(client, context, creditCreate(asked.binding), request.retryOf!),
    );
    if (done) return null;
  }
  try {
    const { plan, notes } = await prepared(
      { ...asked, company, recordId },
      request,
      request.expectedRevision,
    );
    const count = plan.drafts.length;
    return {
      kind: 'preview',
      summary: [
        count === 1
          ? `Confirm makes one draft credit note, for ${plan.drafts[0]!.number}.`
          : `Confirm makes ${String(count)} draft credit notes, one for each invoice.`,
        'Nothing is issued, refunded or used.',
        ...notes.map(({ text }) => text),
      ].join(' '),
      columns: isUnused(asked.binding)
        ? ['Invoice', 'What for', 'Credit']
        : ['Invoice', 'What came back', 'Quantity', 'Credit'],
      rows: plan.drafts.flatMap((draft) =>
        draft.lines.map((line) => [
          draft.number,
          line.words,
          ...(isUnused(asked.binding) ? [] : [line.quantity ?? '']),
          `${draft.currency} ${centsText(line.cents)}`,
        ]),
      ),
    };
  } catch (error) {
    if (
      error instanceof Error &&
      (error as { code?: unknown }).code === 'SEMANTIC_OPERATION_INPUT_INVALID'
    )
      return { kind: 'refused', message: error.message };
    throw error;
  }
}

/** The credit type's own create, which every draft is made through. */
const creditCreate = (binding: Pick<ReturnCreditBinding, 'credit'>) =>
  `${binding.credit.entityId.replace(':entity.', ':operation.')}_create`;

/** Whether this press was made already: its receipt is the first create's. */
async function pressed(
  client: PoolClient,
  context: { readonly tenantId: string; readonly environmentId: string },
  createOperationId: string,
  key: string,
): Promise<boolean> {
  return (
    (
      await client.query(
        `SELECT 1 FROM platform.semantic_operation_receipts
          WHERE (tenant_id, environment_id, action_id, idempotency_key) = ($1, $2, $3, $4)`,
        [context.tenantId, context.environmentId, createOperationId, key],
      )
    ).rowCount === 1
  );
}

export async function executeCredit(
  asked: Asked,
  r: RegisteredCapabilityOperationExecutionRequest,
  expectedRevision: number,
  unbound: () => Error,
): Promise<SemanticOperationResultEnvelope> {
  const { ctx, storage, binding, company, recordId } = asked;
  const { credit } = binding;
  const { operationId } = r.definition;
  const { raisedCreate } = ctx;
  const catalog = parsePinnedOperationCatalog(
    r.view.projections.operation.payload,
  );
  const create = catalog.find(
    (op) =>
      op.operationId === creditCreate(binding) &&
      op.lifecycle === 'active' &&
      op.effect.kind === 'createRecordEffect',
  );
  const createRead =
    create && registeredQueryFromPinnedView(r.view, create.readBackQueryId);
  if (!raisedCreate || !create || !createRead) throw unbound();
  const field = (suffix: string) =>
    `${credit.entityId.replace(':entity.', ':field.')}_${suffix}`;
  const lines = storage.entities.find(
    (e) => e.entityId === credit.lines.entityId,
  );
  const header = storage.entities.find((e) => e.entityId === credit.entityId);
  if (!lines || !header) throw unbound();
  const has = (entity: typeof lines, id: string) =>
    entity.columns.some((c) => c.canonicalFieldId === id);
  const lineNumber = docgenLineNumberFieldId(lines.entityId);
  const day = credit.posting?.documentDateFieldId;

  const { replay, today } = await withTrustedRequestTransaction(
    ctx.pool,
    r.context,
    async (client) => ({
      replay: await pressed(
        client,
        r.context,
        create.operationId,
        r.idempotencyKey,
      ),
      today: (await companyAccountHorizon(client, company)).businessDate,
    }),
  );
  // A retry of a press that was made replays its receipt: what it would draft
  // now is not asked, and its input only has to parse.
  const { plan, notes } = replay
    ? {
        plan: await withTrustedRequestTransaction(
          ctx.pool,
          r.context,
          async (client) => {
            const now = await planCredit(asked, r, client);
            return {
              ...now,
              // Issued since, it names no invoice any more: any ID parses.
              drafts: [now.invoices[0] ?? { recordId }].map((one) => ({
                invoiceId: one.recordId,
                number: '',
                partyId: one.recordId,
                currency: 'CAD',
                invoiceDay: today,
                lines: [],
              })),
            };
          },
        ),
        notes: [],
      }
    : await prepared(asked, r, expectedRevision);
  const inputFor = (draft: CreditDraft) => ({
    recordId: draftId(operationId, r.idempotencyKey, draft.invoiceId),
    legalEntityId: company,
    values: {
      [field('name')]:
        `${isCorrected(binding) ? 'Corrected time of' : isUnused(binding) ? 'Time not used on' : 'Goods back on'} ${plan.recordName}`.slice(
          0,
          80,
        ),
      [credit.currencyFieldId]: draft.currency,
      // Never before its invoice: a credit dated earlier cannot be issued.
      ...(day &&
        has(header, day) && {
          [day]: draft.invoiceDay > today ? draft.invoiceDay : today,
        }),
    },
    relations: {
      [credit.counterpartyRelationId]: draft.partyId,
      [credit.credits.invoiceRelationId]: draft.invoiceId,
    },
  });
  const amount = (cents: bigint) =>
    centsText(cents).replace(/0+$/u, '').replace(/\.$/u, '');
  const { describeFieldId } = binding.generation.target;
  const quantityFieldId = isUnused(binding)
    ? undefined
    : binding.generation.target.quantityFieldId;
  const rowsFor = (draft: CreditDraft) =>
    draft.lines.map((line) => ({
      values: {
        [credit.lines.amountFieldId]: amount(line.cents),
        ...(quantityFieldId && { [quantityFieldId]: line.quantity }),
        ...(describeFieldId && { [describeFieldId]: line.words }),
      },
      relations: { [credit.credits.lineRelationId]: line.invoiceLineId },
    }));
  const requestFor = (
    draft: CreditDraft,
    idempotencyKey: string,
    inputDigest?: string,
  ): SemanticOperationExecutionRequest => {
    const input = inputFor(draft);
    return Object.freeze({
      channel: r.channel,
      context: r.context,
      definition: create as RegisteredRecordOperationDefinition,
      idempotencyKey,
      input,
      inputDigest: inputDigest ?? digestOperationInput(input),
      parentGuards: parentGuardsFromCatalog(catalog),
      policyVersion: r.policyVersion,
      readBackDefinition: createRead,
      view: r.view,
    });
  };
  const [first, ...others] = plan.drafts;
  if (!first) throw unbound();
  const planned = drawn(plan.drafts);
  let locked: ReturnCreditPlan | UnusedTimePlan | undefined;
  const result = await raisedCreate(
    // The receipt is bound to the press's own input, never to the plan of the
    // moment (as Raise's is), so a retry replays it.
    requestFor(
      first,
      r.idempotencyKey,
      digestOperationInput({
        pressOperationId: operationId,
        pressInputDigest: r.inputDigest,
      }),
    ),
    {
      tables: [
        {
          lineEntityId: lines.entityId,
          parentRelationId: credit.lines.relationId,
          lineNumberFieldId: has(lines, lineNumber) ? lineNumber : undefined,
        },
      ],
      rows: rowsFor(first),
      further: others.map((draft) => ({
        request: requestFor(
          draft,
          draftId(`${operationId}:request`, r.idempotencyKey, draft.invoiceId),
        ),
        rows: rowsFor(draft),
        label: draft.number,
      })),
      label: first.number,
      // On the create's own transaction: the record and the invoices are
      // locked, and what is to be drafted is worked out again.
      serialize: async (client) => {
        const again = await planCredit(
          asked,
          r,
          client,
          plan.drafts.map((draft) => draft.invoiceId),
        );
        if (
          again.revision !== expectedRevision ||
          stateProblem(binding, again) ||
          drawn(again.drafts) !== planned
        )
          refused(CREDIT_STALE);
        locked = again;
      },
      // CREDIT-AHEAD-1: the drafted lines are held to the record as it was
      // read, so Issue refuses them once its time has changed.
      ...(isUnused(binding) && {
        afterReceipt: async (client: PoolClient) => {
          const held = locked as UnusedTimePlan | undefined;
          if (!held) throw unbound();
          await recordSuppliedLines(client, {
            supplier: DOCGEN_CAPABILITY,
            operationId: create.operationId,
            requestKey: r.idempotencyKey,
            rows: await unusedTimeRows(
              {
                ctx,
                client,
                storage,
                context: r.context,
                view: r.view,
                binding,
                company,
                recordId,
              },
              held,
              held.drafts.map((draft) => ({
                recordId: inputFor(draft).recordId,
                draft,
              })),
              today,
            ),
            withdrawn: held.withdrawn,
            said: new Map(),
          });
        },
      }),
    },
  );
  if (result.outcome !== 'succeeded') return { ...result, operationId };
  const readBack = await ctx.queryGateway.invoke(r.view, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId: r.readBackDefinition.queryId,
    arguments: r.authorization.readBackArguments,
  });
  const made = plan.drafts.length;
  const about = [credit.credits.invoice.entityId];
  const done = replay
    ? {
        text: 'This press was made before; its draft credit notes stand.',
        plain: 'This press was made before; its draft credit notes stand.',
        about: [],
      }
    : {
        text: `Made ${made === 1 ? 'a draft credit note' : `${String(made)} draft credit notes`} for ${plan.drafts.map((d) => `${d.number} (${d.currency} ${centsText(d.lines.reduce((sum, l) => sum + l.cents, 0n))})`).join(', ')}. Read ${made === 1 ? 'it' : 'them'}, then issue ${made === 1 ? 'it' : 'them'}.`,
        plain: 'Made a draft credit note. Read it, then issue it.',
        about,
      };
  return {
    ...result,
    operationId,
    readBack:
      readBack.outcome === 'exact' ? (readBack.records[0] ?? null) : null,
    capabilityResult: {
      ...(!replay && {
        drafted: plan.drafts.map((draft) => inputFor(draft).recordId),
      }),
      ...storedPressNotes([done, ...notes]),
    },
  };
}

/**
 * What the record's page and the return's page say about crediting what came
 * back, and whether the button is offered there. Only for a person who may
 * press it and may read the invoices and their amounts; anybody else gets
 * nothing, not even that there is a bill. It decides nothing: the press works
 * everything out again.
 */
export function returnCreditRead(
  pool: Pool,
  gateway: SemanticQueryGateway,
  mayPress: (
    view: RequestRuntimeView,
    operationId: string,
    company: string,
  ) => Promise<boolean>,
  queries: Queries = gateway,
): (
  view: RequestRuntimeView,
  company: string,
  record: { readonly entityId: string; readonly recordId: string },
) => Promise<readonly ReturnCreditOffer[]> {
  return async (view, company, record) => {
    const offers: ReturnCreditOffer[] = [];
    for (const binding of unusedTimeBindings(view)) {
      const { generation } = binding;
      if (
        record.entityId !== generation.sourceEntityId ||
        !(await mayPress(view, generation.operationId, company))
      )
        continue;
      const storage = await storageOf(pool, view);
      const context = trustedContextForRequestRuntimeView(view);
      const plan = await withTrustedRequestTransaction(
        pool,
        context,
        (client) =>
          planUnusedTime({
            ctx: { pool, queryGateway: gateway },
            client,
            storage,
            context,
            view,
            binding,
            company,
            recordId: record.recordId,
          }),
      );
      if (
        !plan.anythingBack ||
        !(await readsInvoices(
          queries,
          view as View,
          company,
          binding,
          plan.invoices,
        ))
      )
        continue;
      offers.push({
        operationId: generation.operationId,
        label: generation.label,
        entityId: generation.sourceEntityId,
        recordId: record.recordId,
        recordName: plan.recordName,
        offered: plan.drafts.length > 0 && !stateProblem(binding, plan),
        notes: (await saidOf(queries, view as View, company, plan)).map(
          ({ text }) => text,
        ),
      });
    }
    for (const binding of returnCreditBindings(view.projections)) {
      const { generation, machines, stock } = binding;
      const own = record.entityId === stock.host.entity;
      if (!own && record.entityId !== machines.back.entityId) continue;
      if (
        !(await mayPress(view, generation.operationId, company)) ||
        (
          await readableRecordTypes(view, queries, company, [
            stock.host.entity,
            machines.back.entityId,
          ])
        ).size !== 2
      )
        continue;
      const storage = await storageOf(pool, view);
      const context = trustedContextForRequestRuntimeView(view);
      const found = await withTrustedRequestTransaction(
        pool,
        context,
        async (client) => {
          const recordId = own
            ? record.recordId
            : await returnedFor(
                client,
                storage,
                binding,
                company,
                record.recordId,
              );
          return recordId === null
            ? null
            : {
                recordId,
                plan: await planReturnCredit({
                  client,
                  storage,
                  context,
                  binding,
                  company,
                  recordId,
                }),
              };
        },
      );
      if (
        !found?.plan.anythingBack ||
        !(await readsInvoices(
          queries,
          view as View,
          company,
          binding,
          found.plan.invoices,
        ))
      )
        continue;
      const { plan, recordId } = found;
      offers.push({
        takeOperationId: generation.target.takeOperationId,
        operationId: generation.operationId,
        label: generation.label,
        entityId: stock.host.entity,
        recordId,
        recordName: plan.recordName,
        offered: plan.drafts.length > 0 && !stateProblem(binding, plan),
        notes: (await saidOf(queries, view as View, company, plan)).map(
          ({ text }) => text,
        ),
      });
    }
    return offers;
  };
}

/** The record a confirmed return belongs to; null while it is not confirmed. */
async function returnedFor(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  { machines, stock }: ReturnCreditBinding,
  company: string,
  returnId: string,
): Promise<string | null> {
  const s = new LineStockStorage(storage);
  const back = s.entity(machines.back.entityId);
  return withModuleRuntimeRole(
    client,
    async () =>
      (
        await client.query<{ id: string }>(
          `SELECT ${s.relation(back, stock.return.host)}::text AS id FROM ${s.table(back)}
            WHERE ${s.id(back)}=$1::uuid AND ${s.company(back)}=$2::uuid
              AND ${s.column(back, machines.back.stateFieldId)}=$3 AND ${s.archived(back)} IS NULL`,
          [returnId, company, machines.back.returned],
        )
      ).rows[0]?.id ?? null,
  );
}

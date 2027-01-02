import type { RecordCondition } from '../../canonical-model/src/record-condition.js';
import {
  dueAgainOf,
  dueRulesBehind,
} from '../../canonical-model/src/due-again.js';
import { requireAmountAsApproved } from './approved-amount.js';
import { dateTimeWriteAt } from '../../canonical-model/src/date-time-field.js';
import { dateWrite } from '../../canonical-model/src/copied-moment.js';
import { addressWrite, hasAddress } from './address-storage.js';
import { dateTimeCheck } from './date-time-storage.js';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash, randomUUID } from 'node:crypto';
import { withoutTrailing } from '../../canonical-model/src/linear-text.js';

import { givesTimeBack } from '../../canonical-model/src/document-generation-schema.js';
import type { PoolClient } from 'pg';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';

import {
  DOCGEN_CAPABILITY,
  DOCGEN_BACK_LINE_CAP,
  DOCGEN_LINE_CAP,
  DOCGEN_PER_LINE_CAP,
  docgenLineNumberFieldId,
  documentGenerationSchemas,
  type DocumentGenerationCreateTarget,
  type DocumentGenerationDeclaration,
  raisedTable,
} from '../../canonical-model/src/document-generation.js';
import { BILL_SHARES } from '../../canonical-model/src/bill-share.js';
import { CanonicalIdSchema } from '../../canonical-model/src/schemas.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import { creationNotes } from '../../runtime/src/press-notes.js';
import {
  digestOperationInput,
  parentGuardsFromCatalog,
  parsePinnedOperationCatalog,
  type RegisteredRecordOperationDefinition,
  type RegisteredCapabilityOperationExecutor,
  type SemanticOperationExecutionRequest,
  type TakeBackHost,
  type LineMoveHost,
  type LineMovePlan,
  type PressUndoPlan,
  type TaskStepPreview,
  type TaskStepPreviewRequest,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../runtime/src/semantic-query-gateway.js';
import type {
  PostgresCapabilityOperationExecutorContext,
  PostgresCapabilityOperationExecutorFactory,
} from './capability-operation-executor-factory.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { executeBill, sourceStateFieldId } from './docgen-bill.js';
import { executeBillTime } from './docgen-time.js';
import { executeCollect } from './docgen-collect.js';
import { executeCredit, previewCredit } from './docgen-credit.js';
import { returnCreditBindings } from './return-credit-plan.js';
import { unusedTimeBindings } from './unused-time-plan.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { NO_CALENDAR } from '../../canonical-model/src/calendar-words.js';
import {
  emptyForLine,
  holdLinkedRows,
  leftOutWords,
  linkedMaking,
  linkedRows,
  linkedStoreRow,
  LINKED_STALE,
  notCopiedWords,
  overStates,
  planLinked,
  raisedAgainst,
  readTooMany,
  standingOf,
  unseenWords,
  type RaisedFrom,
} from './docgen-per-linked.js';
import {
  becomes,
  copiedCell,
  copiedLines,
  type CopiedLine,
  lineOf,
  linesAsTheyStand,
  linesLeft,
  madeLists,
  NO_PARTNER,
  ownButton,
  conditionHolds,
  withCopies,
  LEFT_UNSEEN,
  seesWhatIsLeft,
  type Copies,
} from './docgen-copied-lines.js';
import {
  carryFiles,
  fileMoves,
  filesNotes,
  filesRefusal,
} from './docgen-files.js';
import { openFollowUp } from './due-again-read.js';
import {
  planTakeBack,
  previewTakeBack,
  recordTakeBack,
} from './press-taken-back.js';
import {
  isTakeBack,
  TAKE_BACK_READ,
} from '../../canonical-model/src/press-undo.js';
import { withRecordWrite } from './record-writer-transaction.js';
import { isLineMove } from '../../canonical-model/src/line-move.js';
import { whileLineMoves } from './line-moving.js';
import {
  lineMoveChoice,
  planLineMove,
  previewLineMove,
  recordLineMove,
} from './lines-moved.js';

/**
 * X5-DOCGEN slice 1, Raise (docs/design-notes/X5-DOCGEN.md §3 "Record
 * target", N1). One press on a source record creates one record of the
 * declared target type through the TARGET'S OWN create operation: the header
 * values and the back link are built here from the source's STORED values
 * (never the request), and up to 100 lines read from the source's stored line
 * table go through the interpreter's one line-insert path, so every
 * calculated value, write rule, overflow refusal and header total runs as for
 * a person's create. No money moves.
 *
 * The company is the source's STORED company (D2). The gateway has already
 * checked the dedicated generation grant (a copy of the target's create
 * grant) and the source read grant (the read-back is the source's get, D3).
 * `repeat: 'once'` is serialized by a transaction advisory key on (tenant,
 * environment, company, generation, source), taken inside the target's create
 * transaction with the "already raised" read under it, so two presses cannot
 * both create and a press never holds two pooled connections (D1, P1).
 */
const STALE =
  'Something changed on this record while you were raising it; try again.';
const UNBOUND_REASON =
  'Raise requires a declared generation and its exact record';
/** EVERY-LINKED-1: only such a button is told percents. */
const billsShares = ({ target }: DocumentGenerationDeclaration): boolean =>
  target.kind === 'bill' &&
  target.lines.kind === 'relation' &&
  target.lines.share !== undefined;

const unbound = () =>
  Object.assign(new Error(UNBOUND_REASON), { code: 'DOCGEN_TARGET_INVALID' });
/** A named refusal in a plain sentence (the press shows it to the person). */
function refused(reason: string): never {
  throw Object.assign(new Error(reason), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
}

const GenerationsSchema =
  documentGenerationSchemas(CanonicalIdSchema).documentGenerations.unwrap();

function generationsIn(
  payload: unknown,
): readonly DocumentGenerationDeclaration[] {
  if (
    !payload ||
    typeof payload !== 'object' ||
    !('documentGenerations' in payload)
  )
    return [];
  return GenerationsSchema.parse(payload.documentGenerations);
}

type Entity = StorageTargetPayloadV1['entities'][number];

/** A stored cell as a create input value (canonical strings, booleans). */
export function inputValue(
  entity: Entity,
  fieldId: string,
  value: string | null,
): ImmutableJsonValue | undefined {
  if (value === null) return undefined;
  const kind = entity.columns.find((c) => c.canonicalFieldId === fieldId)
    ?.fieldContract.fieldKind;
  if (kind === 'booleanFieldType') return value === 'true';
  if (
    (kind === 'exactDecimalFieldType' ||
      kind === 'moneyFieldType' ||
      kind === 'quantityFieldType') &&
    value.includes('.')
  ) {
    const trimmed = withoutTrailing(value, '0').replace(/\.$/u, '');
    return trimmed === '-0' ? '0' : trimmed;
  }
  return value;
}

const tooManyLines = (button: string, name: string, cap = DOCGEN_LINE_CAP) =>
  `${name} has more than ${String(cap)} lines; ${button} copies up to ${String(cap)}.`;

const leftBehindWords = (count: number) =>
  count === 1
    ? '1 line was left behind: its answer is in none of the lists.'
    : `${String(count)} lines were left behind: their answer is in none of the lists.`;

/** The deterministic target ID of one press (a retry replays its receipt, P5). */
function pressRecordId(operationId: string, idempotencyKey: string): string {
  const hex = createHash('sha256')
    .update(`${operationId}\u0000${idempotencyKey}`)
    .digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${((Number.parseInt(hex[16]!, 16) & 3) | 8).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function docgenExecutor(
  ctx: PostgresCapabilityOperationExecutorContext,
): RegisteredCapabilityOperationExecutor {
  const generations = generationsIn(
    ctx.projection(PROJECTION_FAMILY_IDS.surfaceManifest).payload,
  );
  const storage = ctx.projection(PROJECTION_FAMILY_IDS.storageTarget)
    .payload as StorageTargetPayloadV1;
  const entityOf = (entityId: string) => {
    const entity = storage.entities.find((e) => e.entityId === entityId);
    if (!entity?.legalEntity) throw unbound();
    return entity;
  };
  const column = (entity: Entity, fieldId: string) => {
    const found =
      entity.columns.find((c) => c.canonicalFieldId === fieldId)
        ?.physicalName ??
      entity.derivedStateFields.find((d) => d.fieldId === fieldId)
        ?.physicalName;
    if (!found) throw unbound();
    return identifier(found);
  };
  const relationColumn = (relationId: string) => {
    const relation = storage.relations.find((r) => r.relationId === relationId);
    if (!relation) throw unbound();
    return identifier(relation.relationColumn.physicalName);
  };
  const isRelation = (id: string) =>
    storage.relations.some((r) => r.relationId === id);
  const bind = (operationId: string, sourceEntityId: string) => {
    const generation = generations.find((g) => g.operationId === operationId);
    if (!generation || generation.sourceEntityId !== sourceEntityId)
      throw unbound();
    return generation;
  };

  /** FACTS-OF-DATES-1: what the owner asked of the record, read as it is now.
   * A change after this read raises its revision, which the writer compares. */
  const requireGate = async (
    at: Parameters<typeof withRecordWrite>[1],
    {
      gateWhen,
      sourceEntityId,
    }: { gateWhen: RecordCondition; sourceEntityId: string },
    company: string,
    recordId: string,
  ) => {
    const holds = await withRecordWrite(ctx.pool, at, (client) =>
      withModuleRuntimeRole(client, () =>
        conditionHolds(
          client,
          storage,
          entityOf(sourceEntityId),
          gateWhen,
          [at.tenantId, at.environmentId],
          company,
          [recordId],
        ),
      ),
    );
    const held = holds.get(recordId);
    if (held === undefined) refused(STALE);
    if (!held) refused(gateWhen.message);
  };

  /** RETURN-CREDIT-1: one `credit` generation with all it names resolved. */
  const creditOf = (
    view: Parameters<typeof unusedTimeBindings>[0],
    operationId: string,
  ) => {
    const found = [
      ...returnCreditBindings(view.projections),
      ...unusedTimeBindings(view),
    ].find((b) => b.generation.operationId === operationId);
    if (!found) throw unbound();
    return found;
  };

  /** START-UNDO-1: one `takeBack` generation, as the undo's reads take it. */
  const undoOf = (operationId: string) => {
    const generation = generations.find((g) => g.operationId === operationId);
    if (!generation || !isTakeBack(generation)) throw unbound();
    return { ctx, storage, generation };
  };
  /** What the gateway has done, for the receipt written under that plan. */
  const undone = new AsyncLocalStorage<PressUndoPlan>();
  /** LINES-MOVE-1: the same for one `moveLines` generation. */
  const moveOf = (operationId: string) => {
    const generation = generations.find((g) => g.operationId === operationId);
    if (!generation || !isLineMove(generation)) throw unbound();
    return { ctx, storage, generation };
  };
  const moved = new AsyncLocalStorage<{
    readonly plan: LineMovePlan;
    readonly to: string;
  }>();

  return {
    capabilityId: DOCGEN_CAPABILITY,
    takeBack: Object.freeze({
      plan: (request) =>
        planTakeBack(undoOf(request.definition.operationId), request),
      record: (plan, run) => undone.run(plan, run),
    } satisfies TakeBackHost),
    lineMove: Object.freeze({
      plan: async (request) => {
        const choice = lineMoveChoice(request.input);
        if (!choice)
          throw Object.assign(
            new Error(
              'Tick the lines and choose where they go. Nothing was moved.',
            ),
            { code: 'SEMANTIC_OPERATION_INPUT_INVALID' },
          );
        return planLineMove(
          moveOf(request.definition.operationId),
          request,
          choice,
        );
      },
      moving: (deed, all, run) =>
        whileLineMoves(
          {
            entityId: deed.entityId,
            recordId: deed.recordId,
            relationId: deed.relationId,
            from: deed.from,
            to: deed.to,
            holds: deed.holds,
            all,
          },
          run,
        ),
      revisionOf: async (request, recordId) => {
        const source = entityOf(
          moveOf(request.definition.operationId).generation.sourceEntityId,
        );
        const { rows } = await withRecordWrite(
          ctx.pool,
          request.context,
          (client) =>
            withModuleRuntimeRole(client, () =>
              client.query<{ revision: string }>(
                `SELECT revision::text AS revision FROM ${fulfillmentTable(source)}
                  WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`,
                [
                  request.context.tenantId,
                  request.context.environmentId,
                  recordId,
                ],
              ),
            ),
        );
        return Number(rows[0]?.revision);
      },
      record: (plan, to, run) => moved.run({ plan, to }, run),
    } satisfies LineMoveHost),
    // RETURN-CREDIT-1: the drafts a person confirms, read first. Other
    // buttons say nothing here, as before.
    async previewTaskStep(request) {
      const generation = bind(
        request.definition.operationId,
        request.readBackDefinition.sourceEntityId,
      );
      if (isTakeBack(generation))
        return previewTakeBack({ ctx, storage, generation }, request);
      if (isLineMove(generation))
        return previewLineMove({ ctx, storage, generation }, request);
      if (generation.target.kind === 'create' && generation.target.perLinked)
        return previewLinked(ctx, storage, generation, request, unbound);
      if (
        generation.target.kind !== 'credit' &&
        !givesTimeBack(generation.target)
      )
        return null;
      return previewCredit(
        {
          ctx,
          storage,
          binding: creditOf(request.view, generation.operationId),
        },
        request,
      );
    },
    async prepareAuthorization(r) {
      const i = r.input,
        q = r.readBackDefinition;
      if (
        !i ||
        typeof i !== 'object' ||
        !('recordId' in i) ||
        typeof i.recordId !== 'string' ||
        !('expectedRevision' in i) ||
        !Number.isSafeInteger(i.expectedRevision) ||
        Object.keys(i).some(
          (key) =>
            ![
              'recordId',
              'expectedRevision',
              BILL_SHARES,
              'arguments',
              TAKE_BACK_READ,
            ].includes(key),
        ) ||
        q.queryType !== 'get' ||
        q.legalEntityScope?.cardinality !== 'exactlyOne'
      )
        throw unbound();
      const generation = bind(r.definition.operationId, q.sourceEntityId);
      if (Object.hasOwn(i, BILL_SHARES) && !billsShares(generation))
        throw unbound();
      if (
        !isTakeBack(generation) &&
        !isLineMove(generation) &&
        ['arguments', TAKE_BACK_READ].some((key) => Object.hasOwn(i, key))
      )
        throw unbound();
      const source = entityOf(generation.sourceEntityId);
      const recordId = i.recordId;
      // D2: the company is the source's STORED company, never an input.
      const company = await withRecordWrite(
        ctx.pool,
        r.context,
        async (client) =>
          (
            await withModuleRuntimeRole(client, () =>
              client.query<{ company: string }>(
                `SELECT ${identifier(source.legalEntity!.column)}::text AS company FROM ${fulfillmentTable(source)}
                  WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND (archived_at IS NULL OR $4::boolean)`,
                [
                  r.context.tenantId,
                  r.context.environmentId,
                  recordId,
                  // LINES-MOVE-1: taken back from the page of the record that
                  // the move made, which this very press has just archived.
                  moved.getStore()?.plan.retire?.recordId === recordId,
                ],
              ),
            )
          ).rows[0]?.company,
      );
      if (!company) throw unbound();
      return {
        decisionInput: { legalEntityId: company },
        legalEntityReadScopeIds: [company],
        readBackArguments: {
          recordId,
          [q.legalEntityScope.operand.parameterId]: company,
        },
      };
    },
    async execute(r) {
      const raisedCreate = ctx.raisedCreate;
      const company = r.authorization.legalEntityReadScopeIds[0],
        i = r.input;
      if (
        !raisedCreate ||
        !company ||
        !i ||
        typeof i !== 'object' ||
        !('recordId' in i) ||
        typeof i.recordId !== 'string' ||
        !('expectedRevision' in i) ||
        typeof i.expectedRevision !== 'number'
      )
        throw unbound();
      const sourceId = i.recordId,
        expectedRevision = i.expectedRevision;
      const generation = bind(
        r.definition.operationId,
        r.readBackDefinition.sourceEntityId,
      );
      if (generation.gateWhen)
        await requireGate(
          r.context,
          generation as typeof generation & { gateWhen: RecordCondition },
          company,
          sourceId,
        );
      // X5-DOCGEN slice 2: a bill generation drafts invoice lines.
      if (generation.target.kind === 'bill') {
        const { lines } = generation.target;
        // HOURS-TO-BILL-1: the time clocked on the record, not its lines.
        if (lines.kind === 'time')
          return executeBillTime(
            ctx,
            r,
            generation,
            { ...generation.target, lines },
            storage,
            company,
            sourceId,
            expectedRevision,
            unbound,
          );
        return executeBill(
          ctx,
          r,
          generation,
          { ...generation.target, lines },
          storage,
          company,
          sourceId,
          expectedRevision,
          unbound,
        );
      }
      // BILLABLE-SOURCES-1: a collect generation fills a draft invoice.
      if (generation.target.kind === 'collect')
        return executeCollect(
          ctx,
          r,
          generation,
          generation.target,
          storage,
          company,
          sourceId,
          expectedRevision,
          unbound,
        );
      // RETURN-CREDIT-1: what came back, on draft credit notes.
      if (
        generation.target.kind === 'credit' ||
        givesTimeBack(generation.target)
      )
        return executeCredit(
          {
            ctx,
            storage,
            binding: creditOf(r.view, generation.operationId),
            company,
            recordId: sourceId,
          },
          r,
          expectedRevision,
          unbound,
        );
      if (isTakeBack(generation))
        return recordTakeBack(
          { ctx, storage, generation },
          r,
          { view: r.view, company, recordId: sourceId },
          undone.getStore(),
        );
      if (isLineMove(generation))
        return recordLineMove(
          { ctx, storage, generation },
          r,
          { view: r.view, context: r.context, company, recordId: sourceId },
          moved.getStore(),
        );
      const target = generation.target as DocumentGenerationCreateTarget;
      const source = entityOf(generation.sourceEntityId);
      const created = entityOf(target.entityId);
      const catalog = parsePinnedOperationCatalog(
        r.view.projections.operation.payload,
      );
      const createOp = catalog.find(
        (op) =>
          op.lifecycle === 'active' &&
          op.effect.kind === 'createRecordEffect' &&
          op.effect.entity.targetId === target.entityId &&
          op.operationId ===
            target.entityId.replace(':entity.', ':operation.') + '_create',
      );
      const createRead =
        createOp &&
        registeredQueryFromPinnedView(r.view, createOp.readBackQueryId);
      if (
        !createOp ||
        createOp.effect.kind !== 'createRecordEffect' ||
        !createRead
      )
        throw unbound();
      const scope = [r.context.tenantId, r.context.environmentId] as const;
      // X5-DOCGEN-3b: a built-in target (admitted by its module at apply).
      const builtIn = !/:entity\.custom_/u.test(target.entityId);
      // OUTSIDE-1-A5: every list it copies, its first one first.
      const lists = madeLists(storage, target);
      // COPY-LEFT-1: what a line has is no stored number of it.
      const goesByFigure = ({ shortfall }: (typeof lists)[number]) =>
        shortfall !== undefined &&
        !storage.entities.some((e) =>
          e.columns.some((c) => c.canonicalFieldId === shortfall.haveFieldId),
        );
      const lineCreateOps = lists.map(({ toRelationId }) =>
        catalog.find(
          (op) =>
            op.lifecycle === 'active' &&
            op.effect.kind === 'createRecordEffect' &&
            op.effect.entity.targetId ===
              storage.relations.find((x) => x.relationId === toRelationId)
                ?.sourceEntityId,
        ),
      );
      if (builtIn && lineCreateOps.some((op) => !op)) throw unbound();
      const targetGrants: (readonly [string, string])[] = [
        [createOp.permissionId, target.entityId],
        ...lineCreateOps.flatMap((op) =>
          op?.effect.kind === 'createRecordEffect'
            ? [[op.permissionId, op.effect.entity.targetId] as const]
            : [],
        ),
      ];
      // MANY-MAKERS-1: or one record per record that names the source.
      const linked = linkedMaking(storage, r.view, generation, unbound);
      // SECTIONS-ONE-BILL-1: made as the linked record's own button makes it.
      const own = linked && ownButton(r.view, generations, linked, target);
      const mapped = [...target.header, ...(own?.header ?? [])];
      const lineTables = new Map(
        [
          ...lists,
          ...(target.ownLine ? [target.ownLine] : []),
          ...(own?.buttons.map(({ lines }) => lines) ?? []),
        ].map(({ toRelationId }) => {
          const relation = storage.relations.find(
            (x) => x.relationId === toRelationId,
          );
          if (!relation) throw unbound();
          return [toRelationId, entityOf(relation.sourceEntityId)] as const;
        }),
      );
      // What is copied line by line, read again under the lock.
      const readLists = linked
        ? (own?.buttons.map(({ lines }) => lines) ?? [])
        : lists;
      // X5-DOCGEN-3a: one record per live line of `perLine` (line -> source).
      const perLineRelation =
        target.perLine &&
        storage.relations.find(
          (x) => x.relationId === target.perLine!.relationId,
        );
      if (target.perLine && !perLineRelation) throw unbound();
      const perLine =
        linked?.entity ??
        (perLineRelation && entityOf(perLineRelation.sourceEntityId));
      // A header map `from` names a field or link of the source header or,
      // per line, of the line (canonical IDs name their own record type).
      const onLine = (id: string) =>
        !!perLine &&
        (perLine.columns.some((c) => c.canonicalFieldId === id) ||
          storage.relations.some(
            (x) => x.relationId === id && x.sourceEntityId === perLine.entityId,
          ));
      // Once-store (design note §Store): what was raised from what.
      const once = target.repeat === 'once' || !!perLine;

      // The source at the reviewed revision, in its stored company, and its
      // lines, on one connection that is released before the create starts.
      const sourceTable = fulfillmentTable(source);
      const companyColumn = identifier(source.legalEntity!.column);
      const over = overStates(r.view, created);
      const liveTargets = (client: PoolClient, ids: readonly string[]) =>
        standingOf(client, created, over, scope, ids);
      // MANY-MAKERS-1: what one raised record answers for (0274): the whole
      // linked record, one line, or the line table this button copies.
      const storeRow = (
        line: { readonly id: string } | undefined,
      ): RaisedFrom =>
        linked
          ? linkedStoreRow(
              company,
              linked,
              target.entityId,
              generation,
              line!.id,
            )
          : {
              legalEntityId: company,
              sourceEntityId: source.entityId,
              sourceRecordId: sourceId,
              sourceLineId: line?.id ?? null,
              targetEntityId: target.entityId,
              operationId: generation.operationId,
              // RECORD-FOLLOWS-2: or this button, where it tells its own apart.
              sourceTable: line ? '' : raisedTable(generation),
            };
      /** The store's live rows for this source and target type. */
      const raisedRows = async (client: PoolClient) =>
        (
          await client.query<{
            source_line_id: string | null;
            target_entity_id: string;
            target_record_id: string;
            request_key: string;
          }>(
            'SELECT source_line_id::text, target_entity_id, target_record_id::text, request_key::text FROM platform.docgen_raised_for($1,$2)',
            [company, sourceId],
          )
        ).rows.filter((x) => x.target_entity_id === target.entityId);
      /**
       * What was raised already, by the store's own rule: the lines of `asked`
       * with a live record, and the raised records since archived.
       */
      const raisedAlready = async (
        client: PoolClient,
        asked: readonly ({ readonly id: string } | undefined)[],
      ) => {
        const rows = await raisedAgainst(client, asked.map(storeRow));
        const live = await liveTargets(
          client,
          rows.map((x) => x.target),
        );
        return {
          taken: new Set(
            rows.filter((x) => live.has(x.target)).map((x) => asked[x.at]?.id),
          ),
          archived: [
            ...new Set(
              rows.filter((x) => !live.has(x.target)).map((x) => x.target),
            ),
          ],
        };
      };
      // Fix round (P5): the press's receipt is the target create's, under the
      // press key. It is looked up BEFORE planning, so a retry of a made
      // press replays it: the plan neither refuses ("nothing new") nor
      // re-plans the lines a made press left.
      const read = await withRecordWrite(
        ctx.pool,
        r.context,
        async (client) => {
          const replay =
            (
              await client.query(
                `SELECT 1 FROM platform.semantic_operation_receipts
                  WHERE (tenant_id, environment_id, action_id, idempotency_key) = ($1, $2, $3, $4)`,
                [...scope, createOp.operationId, r.idempotencyKey],
              )
            ).rowCount === 1;
          // SUPPLIER-CREDIT-1: a date and time an owner built is written as a
          // person in the company's own zone would type this moment.
          const zone =
            target.stampFieldIds && /:entity\.custom_/u.test(target.entityId)
              ? (
                  await client.query<{ zone: string }>(
                    'SELECT time_zone AS zone FROM platform.business_calendar_read($1)',
                    [company],
                  )
                ).rows[0]?.zone
              : undefined;
          /** A press sent again: what its first run made, by its own key. */
          const madeByPress =
            replay && linked
              ? (
                  await client.query<{ source: string; target: string }>(
                    `SELECT source_record_id::text AS source, target_record_id::text AS target
                       FROM platform.docgen_raised_by_press($1,$2) WHERE target_entity_id=$3 ORDER BY 2`,
                    [company, r.idempotencyKey, target.entityId],
                  )
                ).rows
              : [];
          const plan = await withModuleRuntimeRole(client, async () => {
            const headerColumns = mapped.map((pair) =>
              onLine(pair.from)
                ? 'NULL'
                : copiedCell(storage, source, created, pair),
            );
            // The lifecycle state is the column its moves write (a
            // Customize lifecycle stores it as a plain field).
            const gateField = generation.gateStateIds?.length
              ? sourceStateFieldId(
                  r.view.projections.operation.payload,
                  source.entityId,
                )
              : undefined;
            const gate = gateField && column(source, gateField);
            if (generation.gateStateIds?.length && !gate) throw unbound();
            const header = await client.query<{
              revision: string;
              state: string | null;
              values: (string | null)[];
            }>(
              `SELECT revision::text AS revision,
                      ${gate ? `${gate}::text` : 'NULL::text'} AS state,
                      ARRAY[${headerColumns.map((c) => `${c}::text`).join(',') || 'NULL'}]::text[] AS values
                 FROM ${sourceTable}
                WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
                  AND ${companyColumn}=$4 AND archived_at IS NULL`,
              [...scope, sourceId, company],
            );
            const row = header.rows[0];
            // The revision is compared once, under the generation key in the
            // create's transaction (revisions only rise, so values read at a
            // later revision can never pass that check).
            if (!row) refused(STALE);
            if (
              generation.gateStateIds?.length &&
              !generation.gateStateIds.includes(row.state ?? '')
            )
              refused(
                `${generation.label} is not available in this record's current state.`,
              );
            // Before any of them is read, so that nothing slips between.
            const stood = replay
              ? undefined
              : await linesAsTheyStand(
                  client,
                  storage,
                  r.view,
                  linked ? [] : readLists,
                  scope,
                  company,
                  [sourceId],
                );
            let lines: CopiedLine[] = [];
            let copyProblem: string | undefined;
            for (const list of lists) {
              const copied = (
                await copiedLines(
                  client,
                  storage,
                  r.view,
                  list,
                  scope,
                  company,
                  [sourceId],
                  !replay,
                )
              ).get(sourceId);
              // Even a line number can tell which line still needs something.
              // Check what the person may see before giving the first reason.
              if (copied?.problem) {
                copyProblem = copied.problem;
                break;
              }
              lines.push(
                ...(copied?.cells ?? []).map((cells, at) =>
                  lineOf(list, cells, copied!.from[at]),
                ),
              );
            }
            // Not of a press that was made: today's lines say nothing of it.
            const leftBehind = replay
              ? new Map<string, number>()
              : await linesLeft(client, storage, lists, scope, company, [
                  sourceId,
                ]);
            // MAKE-STOCK-1: one line from the record itself, in its item's
            // own unit. The person changes it before anything is confirmed.
            const ownLine = target.ownLine;
            if (ownLine) {
              const cells = ownLine.map.map(({ from }) =>
                isRelation(from) ? relationColumn(from) : column(source, from),
              );
              const item =
                ownLine.unit &&
                storage.relations.find(
                  (x) => x.relationId === ownLine.unit!.itemRelationId,
                );
              // An item belongs to every company, so it has none of its own.
              const items =
                item &&
                storage.entities.find(
                  (e) => e.entityId === item.targetEntityId,
                );
              const unitCell =
                ownLine.unit && item && items
                  ? `(SELECT i.${column(items, ownLine.unit.baseUnitFieldId)} FROM ${fulfillmentTable(items)} i
                      WHERE (i.tenant_id,i.environment_id,i.record_id)=($1,$2,s.${relationColumn(ownLine.unit.itemRelationId)}))`
                  : undefined;
              if (ownLine.unit && !unitCell) throw unbound();
              lines = (
                await client.query<{ values: (string | null)[] }>(
                  `SELECT ARRAY[${[...cells.map((c) => `s.${c}`), ...(unitCell ? [unitCell] : [])].map((c) => `${c}::text`).join(',')}]::text[] AS values
                     FROM ${sourceTable} s
                    WHERE s.tenant_id=$1 AND s.environment_id=$2 AND s.record_id=$3`,
                  [...scope, sourceId],
                )
              ).rows.map((x) => ({
                toRelationId: ownLine.toRelationId,
                cells: [
                  ...ownLine.map.map(({ to }) => to),
                  ...(ownLine.unit ? [ownLine.unit.toFieldId] : []),
                ].map((to, k) => [to, x.values[k] ?? null] as const),
              }));
            }
            // X5-DOCGEN-3a: every live line of the per-line table, in line
            // order, with its revision (re-read under the key) and the
            // header map's line cells.
            let each: {
              id: string;
              revision: string;
              number: string | null;
              values: (string | null)[];
              own?: boolean;
              copies?: Copies['copies'];
              state?: string | null;
              leftOut?: string | undefined;
              problem?: string | undefined;
            }[] = [];
            if (linked)
              each = (
                await linkedRows(
                  client,
                  linked,
                  scope,
                  sourceId,
                  company,
                  mapped.map((pair) =>
                    onLine(pair.from)
                      ? copiedCell(storage, linked.entity, created, pair)
                      : 'NULL',
                  ),
                  replay ? madeByPress.map((x) => x.source) : undefined,
                )
              ).map((row) => ({ ...row, number: null }));
            else if (perLine && perLineRelation) {
              const cells = mapped.map((pair) =>
                onLine(pair.from)
                  ? copiedCell(storage, perLine, created, pair)
                  : 'NULL',
              );
              const numberField = docgenLineNumberFieldId(perLine.entityId);
              const numbered = perLine.columns.some(
                (c) => c.canonicalFieldId === numberField,
              );
              const order = numbered
                ? `${column(perLine, numberField)}, record_id`
                : 'record_id';
              each = (
                await client.query<{
                  id: string;
                  revision: string;
                  number: string | null;
                  values: (string | null)[];
                }>(
                  `SELECT record_id::text AS id, revision::text AS revision,
                          ${numbered ? `${column(perLine, numberField)}::text` : 'NULL::text'} AS number,
                          ARRAY[${cells.map((c) => `${c}::text`).join(',') || 'NULL'}]::text[] AS values
                     FROM ${fulfillmentTable(perLine)}
                    WHERE tenant_id=$1 AND environment_id=$2
                      AND ${identifier(perLineRelation.relationColumn.physicalName)}=$3
                      AND archived_at IS NULL
                    ORDER BY ${order}`,
                  [...scope, sourceId],
                )
              ).rows;
            }
            return {
              values: row.values,
              lines,
              each,
              stood,
              leftBehind,
              copyProblem,
            };
          });
          if (!perLine)
            return {
              ...plan,
              zone,
              replay,
              replayed: [],
              planned: [],
              left: 0,
            };
          const unread =
            linked && !replay && readTooMany(generation.label, plan.each);
          if (unread) refused(unread);
          // The plan: lines with no live raised record, in line order.
          const { taken } = await raisedAlready(client, plan.each);
          const open = plan.each.filter((line) => !taken.has(line.id));
          if (replay) {
            // The replayed press's records, in line order (the store keeps
            // its request key); its input only has to parse, the receipt is
            // bound to the press's own input (below).
            const at = new Map(plan.each.map((line, k) => [line.id, k]));
            const replayed = linked
              ? madeByPress.map((x) => x.target)
              : (await raisedRows(client))
                  .filter((x) => x.request_key === r.idempotencyKey)
                  .sort(
                    (a, b) =>
                      (at.get(a.source_line_id ?? '') ?? Infinity) -
                      (at.get(b.source_line_id ?? '') ?? Infinity),
                  )
                  .map((x) => x.target_record_id);
            const line = open[0] ?? plan.each[0];
            return {
              ...plan,
              zone,
              replay,
              replayed,
              planned: line ? [line] : [],
              left: linked ? 0 : open.length,
            };
          }
          // Which of them the person may see is asked after this read.
          if (linked)
            return {
              ...plan,
              // OUTSIDE-1-A5: read before the lines, as for the record itself.
              stood: await withModuleRuntimeRole(client, () =>
                linesAsTheyStand(
                  client,
                  storage,
                  r.view,
                  readLists,
                  scope,
                  company,
                  open.map(({ id }) => id),
                ),
              ),
              leftBehind: await withModuleRuntimeRole(client, () =>
                linesLeft(
                  client,
                  storage,
                  readLists,
                  scope,
                  company,
                  open.map(({ id }) => id),
                ),
              ),
              each: await withCopies(
                client,
                storage,
                r.view,
                own,
                scope,
                company,
                open,
              ),
              zone,
              replay,
              replayed: [],
              planned: [],
              left: 0,
            };
          if (open.length === 0)
            refused(
              `${generation.label}: nothing new to raise on this record.`,
            );
          const planned = open.slice(0, DOCGEN_PER_LINE_CAP);
          return {
            ...plan,
            zone,
            replay,
            replayed: [],
            planned,
            left: open.length - planned.length,
          };
        },
      );
      // COPY-LEFT-1: what is left tells what a line has, and whoever sees a
      // part of it would take too much. Asked before anything is said of it.
      if (
        !read.replay &&
        !(await seesWhatIsLeft(
          ctx.pool,
          r.context,
          ctx.queryGateway,
          r.view,
          storage,
          readLists,
          company,
          linked
            ? read.each.filter((x) => x.own === true).map(({ id }) => id)
            : [sourceId],
          linked?.entity.entityId,
        ))
      )
        refused(`${generation.label}: ${LEFT_UNSEEN}`);
      if (read.copyProblem) refused(read.copyProblem);
      // MANY-MAKERS-1: by name, only what the person may see, at most a cap.
      const chosen =
        linked && !read.replay
          ? await planLinked(
              ctx.queryGateway,
              r.view,
              generation.label,
              linked.entity.entityId,
              company,
              read.each.map((row) => ({ ...row, own: row.own === true })),
              { made: target.entityId, stateIds: linked.stateIds },
            )
          : undefined;
      if (chosen && 'refusal' in chosen) refused(chosen.refusal);
      for (const { label, problem, copies } of chosen?.planned ?? []) {
        if (problem) refused(`${label}: ${problem}`);
        if ((copies?.length ?? 0) > DOCGEN_LINE_CAP)
          refused(tooManyLines(generation.label, label));
      }
      const planned: readonly ((typeof read.each)[number] & {
        readonly label?: string;
      })[] = chosen?.planned ?? read.planned;
      if (
        !read.replay &&
        lists.some(({ shortfall }) => shortfall) &&
        read.lines.length === 0
      )
        refused(
          lists.some(goesByFigure)
            ? `${generation.label}: nothing is left. Every line has all it needs.`
            : `${generation.label}: no line of this record is short.`,
        );
      if (
        !read.replay &&
        target.ownLine &&
        read.lines.some(({ cells }) => cells.some(([, cell]) => cell === null))
      )
        refused(
          emptyForLine(
            r.view,
            generation.label,
            source.entityId,
            target.ownLine,
            read.lines,
          ),
        );
      // WORDS-PLAIN: a moment an owner built is written in the company's zone.
      if (
        !read.replay &&
        !read.zone &&
        target.stampFieldIds?.length &&
        /:entity\.custom_/u.test(target.entityId)
      )
        refused(`${generation.label}: ${NO_CALENDAR}`);
      const cap = catalog.some(
        (op) =>
          op.lifecycle === 'active' &&
          'documentPosting' in op &&
          op.documentPosting !== undefined &&
          'effect' in op.documentPosting &&
          ['return', 'sendBack'].includes(op.documentPosting.effect) &&
          op.documentPosting.header.entity === target.entityId,
      )
        ? DOCGEN_BACK_LINE_CAP
        : DOCGEN_LINE_CAP;
      if (!read.replay && read.lines.length > cap)
        refused(tooManyLines(generation.label, 'This record', cap));
      // OUTSIDE-1-A5: what stands in none of the lists, of all it is made from.
      const leftBehind = (
        linked ? planned.map(({ id }) => id) : [sourceId]
      ).reduce((sum, id) => sum + (read.leftBehind.get(id) ?? 0), 0);
      // OUTSIDE-1-A6: the files it takes along, and those of the linked
      // record's own button.
      const filesTaken = [
        ...(target.files ? [target.files] : []),
        ...(own?.files ?? []),
      ];
      const pressInstant = ctx.currentInstant();
      /** One copied value in the create input it belongs to. */
      const put = (
        entity: Entity,
        to: string,
        raw: string | null,
        values: Record<string, ImmutableJsonValue>,
        relations: Record<string, string>,
      ) => {
        if (raw === null) return;
        if (isRelation(to)) relations[to] = raw;
        else {
          const value = dateTimeCheck(entity, to)
            ? (dateWrite(raw) as unknown as ImmutableJsonValue)
            : hasAddress(entity, to)
              ? (addressWrite(raw) as unknown as ImmutableJsonValue)
              : inputValue(entity, to, raw);
          if (value !== undefined) values[to] = value;
        }
      };
      /** The create input of one target record (per line: that line's). */
      const inputFor = (
        recordId: string,
        lineValues: readonly (string | null)[] | undefined,
        /** The linked record it is made for, when not the pressed one. */
        madeFor?: string,
      ) => {
        const values: Record<string, ImmutableJsonValue> = {};
        const relations: Record<string, string> = target.backLinkRelationId
          ? { [target.backLinkRelationId]: madeFor ?? sourceId }
          : {};
        // X5-DOCGEN-3b: the fields a built-in target's module stamps with
        // the press instant (the server's, never the request's).
        for (const fieldId of target.stampFieldIds ?? [])
          values[fieldId] = read.zone
            ? (dateTimeWriteAt(pressInstant, read.zone) as ImmutableJsonValue)
            : pressInstant;
        if (target.mark) values[target.mark.fieldId] = target.mark.optionId;
        mapped.forEach((pair, k) => {
          const raw =
            (onLine(pair.from) ? lineValues?.[k] : read.values[k]) ?? null;
          const value = becomes(pair, raw, read.replay);
          if (value === undefined)
            refused(`${generation.label}: this record ${NO_PARTNER}`);
          put(created, pair.to, value, values, relations);
        });
        return { recordId, legalEntityId: company, values, relations };
      };
      // Fix round 1 (P2): a line link is copied into the line's own create
      // input, where the line create's relation checks apply as for a person.
      const lineRow = (copied: Copies['copies'][number]) => {
        const { toRelationId, cells } = copied;
        const row: Record<string, ImmutableJsonValue> = {};
        const links: Record<string, string> = {};
        for (const [to, raw] of cells)
          put(lineTables.get(toRelationId)!, to, raw, row, links);
        return {
          copied,
          // OUTSIDE-1-A6: known before it is made, for the files of its line.
          ...(filesTaken.length && { recordId: randomUUID() }),
          parentRelationId: toRelationId,
          values: row,
          relations: links,
        };
      };
      const rows = read.lines.map(lineRow);
      const requestFor = (
        input: ReturnType<typeof inputFor>,
        idempotencyKey: string,
        inputDigest: string = digestOperationInput(input),
      ): SemanticOperationExecutionRequest =>
        Object.freeze({
          channel: r.channel,
          context: r.context,
          definition: createOp as RegisteredRecordOperationDefinition,
          idempotencyKey,
          input,
          inputDigest,
          parentGuards: parentGuardsFromCatalog(catalog),
          policyVersion: r.policyVersion,
          readBackDefinition: createRead,
          view: r.view,
        });
      // Batch (design note §Batch): record IDs from (operation, request key,
      // line); the first record is the receipt's, the others ride with it.
      // I2: a refusing record names its source line (its number, else its
      // place in line order).
      const labelOf = (line: (typeof planned)[number]) =>
        line.label ??
        `Line ${line.number ?? String(read.each.findIndex((x) => x.id === line.id) + 1)}`;
      const made = perLine
        ? planned.map((line) => ({
            line,
            label: labelOf(line),
            recordId: pressRecordId(
              r.definition.operationId,
              `${r.idempotencyKey}\u0000${line.id}`,
            ),
          }))
        : [
            {
              line: undefined,
              recordId: pressRecordId(
                r.definition.operationId,
                r.idempotencyKey,
              ),
              label: undefined,
            },
          ];
      const [first, ...others] = made;
      // Fix round (P5): the receipt is bound to the PRESS's own input (its
      // operation and its digested input), never to the create input built
      // here, which carries the press instant (stamped fields) and the plan
      // of the moment; a retry with the press key therefore replays it. The
      // stamp is taken once, on the miss, and stored in the record the
      // receipt names.
      const request = requestFor(
        inputFor(
          first!.recordId,
          first!.line?.values,
          linked && first!.line?.id,
        ),
        r.idempotencyKey,
        digestOperationInput({
          pressOperationId: r.definition.operationId,
          pressInputDigest: r.inputDigest,
        }),
      );
      const further = others.map(({ line, label, recordId }) => ({
        label,
        request: requestFor(
          inputFor(recordId, line?.values, linked && line?.id),
          pressRecordId(
            `${r.definition.operationId}:request`,
            `${r.idempotencyKey}\u0000${line!.id}`,
          ),
        ),
        rows: (line?.copies ?? []).map(lineRow),
      }));
      // The generation key (tenant, environment, company, source) is a
      // TRANSACTION lock on the create's own connection, taken after its
      // write fence on a receipt miss; the revision, the planned lines and
      // the once-store are read under it (am. 2: per source record, never
      // per generation or line, so every button on one source serializes).
      // A retry of a made press replays the create's receipt before this
      // runs (P5); the key ends with the create's transaction (P4).
      const serialize = async (
        client: PoolClient,
        lockCompany: (company: string) => Promise<unknown>,
      ) => {
        // MANY-MAKERS-1: with the key of every linked record it makes one for,
        // all in one order, so the button on such a record waits here too.
        for (const key of [
          sourceId,
          ...(linked ? planned.map((x) => x.id) : []),
        ].sort())
          await client.query(
            "SELECT pg_advisory_xact_lock(hashtextextended('northstar.docgen:' || $1, 0))",
            [JSON.stringify([...scope, company, key])],
          );
        await withModuleRuntimeRole(client, async () => {
          await lockCompany(company);
          // LINK-SET-LATER S3: held, as "Bill lines" holds it, so its customer
          // and prices are those that were read until the new record stands.
          const current = await client.query<{ revision: string }>(
            `SELECT revision::text AS revision FROM ${sourceTable}
              WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
                AND ${companyColumn}=$4 AND archived_at IS NULL
                FOR SHARE`,
            [...scope, sourceId, company],
          );
          if (Number(current.rows[0]?.revision) !== expectedRevision)
            refused(STALE);
          await requireAmountAsApproved(
            client,
            { view: r.view, storage },
            source,
            sourceId,
            company,
          );
          // I2 (am. 3): each planned line still live at its planned revision.
          if (linked) {
            if (
              !(await holdLinkedRows(
                client,
                linked,
                scope,
                sourceId,
                company,
                planned,
              ))
            )
              refused(LINKED_STALE);
          } else if (perLine && perLineRelation) {
            const now = await client.query<{ id: string; revision: string }>(
              `SELECT record_id::text AS id, revision::text AS revision
                 FROM ${fulfillmentTable(perLine)}
                WHERE tenant_id=$1 AND environment_id=$2
                  AND ${identifier(perLineRelation.relationColumn.physicalName)}=$3
                  AND record_id = ANY($4::uuid[]) AND archived_at IS NULL`,
              [...scope, sourceId, planned.map((x) => x.id)],
            );
            const at = new Map(now.rows.map((x) => [x.id, x.revision]));
            if (planned.some((x) => at.get(x.id) !== x.revision))
              refused(STALE);
          }
          // OUTSIDE-1-A5: and every line the lists were read from.
          const from = linked ? planned.map(({ id }) => id) : [sourceId];
          const stand = await linesAsTheyStand(
            client,
            storage,
            r.view,
            readLists,
            scope,
            company,
            from,
          );
          if (from.some((id) => stand.get(id) !== read.stood?.get(id)))
            refused(linked ? LINKED_STALE : STALE);
        });
        // X5-DOCGEN-3b (am. 7): into a built-in record type the person must
        // also hold its own create grant (and its line create grant when
        // lines are written) in the source's company, read from the CURRENT
        // policy at the press, never from the copy minted at apply.
        if (builtIn)
          for (const [permissionId, resource] of targetGrants) {
            const allowed = await client.query<{ allowed: boolean }>(
              'SELECT platform.docgen_target_permitted($1,$2,$3) AS allowed',
              [company, permissionId, resource],
            );
            if (allowed.rows[0]?.allowed !== true)
              refused(
                `${generation.label}: you need permission to create this record in this company.`,
              );
          }
        // SERVICE-DUE-1: a button that does what is due again waits until the
        // last one it (or a person) made is finished. Under the same key.
        // More than one rule may stand behind it: each is asked.
        for (const due of dueRulesBehind(
          dueAgainOf(r.view.projections.surface.payload),
          r.definition.operationId,
        ))
          if (
            await withModuleRuntimeRole(client, () =>
              openFollowUp(client, storage, due, company, sourceId),
            )
          )
            refused(
              `${generation.label}: the last ${due.followUp.label} of this record is not finished yet. Open it from this page.`,
            );
        if (!once) return;
        // I1: the once-store. A raised record archived or cancelled for good
        // since its raise releases its row (the definer re-checks that).
        const { taken, archived } = await raisedAlready(
          client,
          perLine ? planned : [undefined],
        );
        if (archived.length > 0)
          await client.query(
            'SELECT platform.docgen_release_raised($1,$2,$3::uuid[])',
            [created.physicalTableName, target.entityId, archived],
          );
        if (linked) {
          if (taken.size) refused(LINKED_STALE);
          return;
        }
        if (perLine) {
          if (taken.size === planned.length)
            refused(
              `${generation.label}: nothing new to raise on this record.`,
            );
          if (taken.size > 0) refused(STALE);
          return;
        }
        // Q: once means once, while a live raised record stands (the store;
        // pre-tenant, no record was raised before it, so nothing else is read).
        if (taken.size)
          refused(
            target.backLinkRelationId
              ? `${generation.label}: this record already raised one; open it from the link on that record.`
              : `${generation.label}: this record already raised one.`,
          );
      };
      // The store rows, written after every record of the press is made.
      const firstRows = first!.line?.copies?.map(lineRow) ?? rows;
      const moves =
        filesTaken.length && !read.replay
          ? fileMoves(
              r.view,
              storage,
              target.entityId,
              filesTaken,
              made.map(({ line, recordId }, k) => ({
                recordId,
                from: [
                  { entityId: source.entityId, recordId: sourceId },
                  ...(line
                    ? [{ entityId: perLine!.entityId, recordId: line.id }]
                    : []),
                ],
                lines: (k ? further[k - 1]!.rows : firstRows).map((row) => ({
                  recordId: row.recordId!,
                  copied: row.copied,
                })),
              })),
            )
          : [];
      let carried: Awaited<ReturnType<typeof carryFiles>> | undefined;
      const afterCreates = once
        ? async (client: PoolClient) => {
            await client.query('SELECT platform.docgen_record_raised($1,$2)', [
              created.physicalTableName,
              JSON.stringify(
                made.map(({ line, recordId }) => ({
                  ...storeRow(line),
                  targetRecordId: recordId,
                  requestKey: r.idempotencyKey,
                })),
              ),
            ]);
          }
        : undefined;
      // In the one transaction of the press: refused here, no record, no line
      // and no file of it stays.
      const withFiles = moves.length
        ? async (client: PoolClient) => {
            await afterCreates?.(client);
            carried = await carryFiles(client, r.view, company, moves);
            const refusal = filesRefusal(generation.label, carried);
            if (refusal) refused(refusal);
          }
        : afterCreates;
      const result = await raisedCreate(request, {
        tables: [...lineTables].map(([parentRelationId, entity]) => ({
          lineEntityId: entity.entityId,
          ...(target.ownLine && { readsLinks: true as const }),
          parentRelationId,
          lineNumberFieldId: entity.columns.some(
            (c) =>
              c.canonicalFieldId === docgenLineNumberFieldId(entity.entityId),
          )
            ? docgenLineNumberFieldId(entity.entityId)
            : undefined,
        })),
        rows: firstRows,
        serialize,
        further,
        afterCreates: withFiles,
        label: first!.label,
      });
      // X5-DOCGEN-3b: "Raised PO-000123": the number the target's own
      // create assigned (its first assigned field), read from its read-back.
      const numberFieldId =
        createOp.inputContract?.assignedFields?.[0]?.fieldId;
      const raisedNumber = (record: unknown) => {
        const values = (record as { values?: Record<string, unknown> } | null)
          ?.values;
        const number = numberFieldId ? values?.[numberFieldId] : undefined;
        return typeof number === 'string' ? number : 'one';
      };
      // n3: a refused press answers as the button, not the inner create.
      if (result.outcome !== 'succeeded')
        return { ...result, operationId: r.definition.operationId };
      // A replayed press names the records its first run raised.
      const raisedIds = read.replay
        ? read.replayed
        : made.map((x) => x.recordId);
      const filesSaid =
        filesTaken.length && (read.replay || carried)
          ? filesNotes(carried)
          : [];
      // The press reads back the source, as its read-back declares.
      const readBack = await ctx.queryGateway.invoke(r.view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: r.readBackDefinition.queryId,
        arguments: r.authorization.readBackArguments,
      });
      return {
        ...result,
        operationId: r.definition.operationId,
        readBack:
          readBack.outcome === 'exact' ? (readBack.records[0] ?? null) : null,
        ...(!perLine &&
          builtIn && {
            capabilityResult: {
              raised: made.map((x) => x.recordId),
              left: 0,
              ...creationNotes(
                first!.recordId,
                `Raised ${raisedNumber(result.readBack)}.`,
                [
                  ...(leftBehind > 0 ? [leftBehindWords(leftBehind)] : []),
                  ...filesSaid,
                ],
              ),
            },
          }),
        // OUTSIDE-1-A5: a line that is in none of the lists is said.
        ...(!perLine &&
          !builtIn &&
          (leftBehind > 0 || filesSaid.length > 0) && {
            capabilityResult: {
              raised: made.map((x) => x.recordId),
              left: 0,
              notes: [
                ...(leftBehind > 0 ? [leftBehindWords(leftBehind)] : []),
                ...filesSaid,
              ],
            },
          }),
        ...(perLine && {
          capabilityResult: {
            raised: raisedIds,
            left: read.left,
            notes: linked
              ? [
                  `Made ${String(raisedIds.length)}, one for each linked record.`,
                  ...leftOutWords(chosen?.leftOut ?? []),
                  ...notCopiedWords(own?.notCopied ?? []),
                  ...unseenWords(chosen?.unseen ?? 0),
                  ...(leftBehind > 0 ? [leftBehindWords(leftBehind)] : []),
                  ...filesSaid,
                ]
              : [
                  read.left > 0
                    ? `Raised ${String(raisedIds.length)}; ${String(read.left)} ${read.left === 1 ? 'line is' : 'lines are'} left, press again.`
                    : `Raised ${String(raisedIds.length)}.`,
                  ...filesSaid,
                ],
          },
        }),
      };
    },
  };
}

/** MANY-MAKERS-1: which linked records Confirm makes one for, by name. */
async function previewLinked(
  ctx: PostgresCapabilityOperationExecutorContext,
  storage: StorageTargetPayloadV1,
  generation: DocumentGenerationDeclaration,
  request: TaskStepPreviewRequest,
  unbound: () => Error,
): Promise<TaskStepPreview | null> {
  const payload = request.view.projections.operation.payload;
  const making = linkedMaking(storage, request.view, generation, unbound)!;
  const own = ownButton(
    request.view,
    generationsIn(request.view.projections.surface.payload),
    making,
    generation.target as Extract<typeof generation.target, { kind: 'create' }>,
  );
  const source = storage.entities.find(
    (e) => e.entityId === generation.sourceEntityId,
  )!;
  const { company, recordId } = request;
  const scope = [
    request.context.tenantId,
    request.context.environmentId,
  ] as const;
  const gateField = sourceStateFieldId(payload, source.entityId);
  const gate =
    source.columns.find((c) => c.canonicalFieldId === gateField)
      ?.physicalName ??
    source.derivedStateFields.find((d) => d.fieldId === gateField)
      ?.physicalName;
  const read = await withRecordWrite(
    ctx.pool,
    request.context,
    async (client) => {
      if (
        request.retryOf !== undefined &&
        (
          await client.query(
            'SELECT 1 FROM platform.docgen_raised_by_press($1,$2) LIMIT 1',
            [company, request.retryOf],
          )
        ).rowCount === 1
      )
        return null;
      const found = await withModuleRuntimeRole(client, async () => ({
        head: (
          await client.query<{ revision: string; state: string | null }>(
            `SELECT revision::text AS revision, ${gate ? `${identifier(gate)}::text` : 'NULL::text'} AS state
               FROM ${fulfillmentTable(source)}
              WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
                AND ${identifier(source.legalEntity!.column)}=$4 AND archived_at IS NULL`,
            [...scope, recordId, company],
          )
        ).rows[0],
        rows: await linkedRows(client, making, scope, recordId, company, []),
      }));
      const created = generation.target as { readonly entityId: string };
      const raised = await raisedAgainst(
        client,
        found.rows.map(({ id }) =>
          linkedStoreRow(company, making, created.entityId, generation, id),
        ),
      );
      const stands = await standingOf(
        client,
        making.created,
        making.over,
        scope,
        raised.map((x) => x.target),
      );
      const taken = new Set(
        raised.filter((x) => stands.has(x.target)).map((x) => x.at),
      );
      return {
        head: found.head,
        unread: readTooMany(generation.label, found.rows),
        rows: await withCopies(
          client,
          storage,
          request.view,
          own,
          scope,
          company,
          found.rows.filter((_, k) => !taken.has(k)),
        ),
      };
    },
  );
  if (!read) return null;
  const { head, rows, unread } = read;
  if (!head || Number(head.revision) !== request.expectedRevision)
    return { kind: 'refused', message: STALE };
  if (
    generation.gateStateIds?.length &&
    !generation.gateStateIds.includes(head.state ?? '')
  )
    return {
      kind: 'refused',
      message: `${generation.label} is not available in this record's current state.`,
    };
  if (unread) return { kind: 'refused', message: unread };
  if (
    !(await seesWhatIsLeft(
      ctx.pool,
      request.context,
      ctx.queryGateway,
      request.view,
      storage,
      own?.buttons.map(({ lines }) => lines) ?? [],
      company,
      rows.filter((x) => x.own).map(({ id }) => id),
      making.entity.entityId,
    ))
  )
    return {
      kind: 'refused',
      message: `${generation.label}: ${LEFT_UNSEEN}`,
    };
  const plan = await planLinked(
    ctx.queryGateway,
    request.view,
    generation.label,
    making.entity.entityId,
    company,
    rows,
    { made: making.created.entityId, stateIds: making.stateIds },
  );
  if ('refusal' in plan) return { kind: 'refused', message: plan.refusal };
  const count = plan.planned.length;
  return {
    kind: 'preview',
    summary: [
      count === 1
        ? 'Confirm makes one record, for the linked record below.'
        : `Confirm makes ${String(count)} records, one for each linked record below: all of them, or none when one is refused.`,
      'A linked record that has one already is left out.',
      ...leftOutWords(plan.leftOut),
      ...notCopiedWords(own?.notCopied ?? []),
      ...unseenWords(plan.unseen),
    ].join(' '),
    columns: ['Made for', ...(own ? ['Lines copied'] : [])],
    rows: plan.planned.map(({ label, copies }) => [
      label,
      ...(own ? [String(copies.length)] : []),
    ]),
  };
}

/** Registered at product assembly (apps/api), never by import. */
export const DOCGEN_FACTORY: PostgresCapabilityOperationExecutorFactory =
  Object.freeze({
    capabilityId: DOCGEN_CAPABILITY,
    verificationRefusal: {
      code: 'DOCGEN_TARGET_INVALID',
      reason: UNBOUND_REASON,
    },
    create: docgenExecutor,
  });

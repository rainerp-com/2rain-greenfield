/**
 * RECORD-FOLLOWS-1: what the press of a followed record reads and locks. It
 * decides nothing: `record-follows.ts` does, from these answers. A follower
 * is over in the stages its design calls off (`overStates`), and started in
 * any stage in which the owner did not say that it still follows.
 */
import { billKeyOrder } from './bill-rules-read.js';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import { raisedTable } from '../../canonical-model/src/document-generation.js';
import { dueAgainOf } from '../../canonical-model/src/due-again.js';
import {
  boundFollowersOf,
  withArticle,
  type BoundFollower,
} from '../../canonical-model/src/record-follower.js';
import {
  FOLLOW_SOURCES_CAP,
  RecordFollowsRefusal,
  type Follower,
  type FollowSource,
} from '../../runtime/src/record-follows.js';
import type {
  FollowRecord,
  FoundSource,
} from '../../runtime/src/record-follows-press.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { billedLines } from './billed-stands.js';
import { copiedMoment } from './date-time-storage.js';
import { overStates, raisedAgainst } from './docgen-per-linked.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { linkableBooking } from '../../canonical-model/src/linked-step.js';
import { stepFamily } from '../../canonical-model/src/step-catalog.js';
import { counterpartyLockText } from './issue-locks.js';
import {
  billedLineRecords,
  creditedCustomers,
  generationsOf,
  type ListedStep,
  lockDiaries,
  lockStepRecords,
  sharedDrafts,
  stepKeyTexts,
  type StepLockRecord,
  stepLockRecords,
} from './step-locks.js';

type Entity = StorageTargetPayloadV1['entities'][number];
export interface FollowScope {
  readonly client: PoolClient;
  readonly storage: StorageTargetPayloadV1;
  readonly view: RequestRuntimeView;
}

const HERE = (alias: string) =>
  `${alias}.tenant_id = north_star_internal.trusted_tenant_id()
     AND ${alias}.environment_id = north_star_internal.trusted_environment_id()`;

const entityOf = ({ storage }: FollowScope, id: string): Entity => {
  const entity = storage.entities.find((e) => e.entityId === id);
  if (!entity?.legalEntity)
    throw new Error(`follows: storage is missing ${id}`);
  return entity;
};
const linkOf = ({ storage }: FollowScope, id: string): string => {
  const link = storage.relations.find((r) => r.relationId === id);
  if (!link) throw new Error(`follows: storage is missing ${id}`);
  return identifier(link.relationColumn.physicalName);
};
/** A field as text, or NULL where the design names none. */
const cell = (
  entity: Entity,
  alias: string,
  id: string | undefined,
): string => {
  if (id === undefined) return 'NULL::text';
  const name = entity.columns.find(
    (c) => c.canonicalFieldId === id,
  )?.physicalName;
  if (!name) throw new Error(`follows: storage is missing ${id}`);
  return `${alias}.${identifier(name)}::text`;
};

/** The date a rule follows, or the follower's own: its day, or its time too. */
const dayCell = (
  entity: Entity,
  alias: string,
  id: string | undefined,
  { moment }: BoundFollower,
): string =>
  (id &&
    copiedMoment(
      entity,
      id,
      moment === 'time',
      (name) => `${alias}.${identifier(name)}`,
    )) ||
  cell(entity, alias, id);

/** RENT-STOPS-1: the day of a first record: that of the stop of what it booked,
 * where the rule asks for it, else its own date. */
const sourceDay = (
  entity: Entity,
  alias: string,
  entry: BoundFollower,
): string => {
  const { date } = entry;
  const own = dayCell(entity, alias, date?.from, entry);
  if (date?.stopOf === undefined) return own;
  return `COALESCE((${stopOf(alias, entry, own)}).day, ${own})`;
};
const stopOf = (
  alias: string,
  { date, moment, sourceEntityId }: BoundFollower,
  own: string,
) =>
  `north_star_internal.booking_stop_day(${literal(sourceEntityId)}, ${alias}.record_id, ${literal(date!.stopOf!)}, ${date!.from === undefined ? 'false' : `${own} IS NOT NULL`}, ${String(moment === 'time')})`;
/** An ID of the release inside a statement: canonical IDs have no quote. */
const literal = (id: string): string => {
  if (!/^[a-z0-9._:-]+$/iu.test(id)) throw new Error(`follows: ${id}`);
  return `'${id}'`;
};

/** The column of a type's stage. A type that only engines move (an invoice) has
 * no action of its own to read it from; its state field is stored all the same. */
const stageColumn = (scope: FollowScope, entity: Entity) => {
  const { column } = overStates(scope.view, entity);
  const [only, ...others] = entity.columns.filter(({ canonicalFieldId }) =>
    canonicalFieldId.includes(':derived_state_field.'),
  );
  return (
    column ??
    (only && !others.length ? identifier(only.physicalName) : undefined)
  );
};

/** Whether what is done to a record can change the answer of the first records
 * that belong to it by this link. */
function reachesBelow(
  entry: BoundFollower,
  relationId: string,
  { change }: FollowRecord,
): boolean {
  if (!change || change.kind === 'lines') return true;
  if (entry.dateFromAbove) return true;
  if (change.kind === 'values' || entry.above?.relationId !== relationId)
    return false;
  const { stateIds } = entry.above;
  return stateIds.includes(change.from) !== stateIds.includes(change.to);
}

/** The first records under some records: themselves, their lines, and those
 * that link to them as the record above. Of those below, only the ones that
 * need a follower as far as they themselves go: in a stage of the rule and with
 * a date. Under the module role. `plan`: for the locks, which refuse nothing. */
async function sourceIds(
  scope: FollowScope,
  entry: BoundFollower,
  records: readonly FollowRecord[],
  plan = false,
): Promise<readonly string[]> {
  const found = new Set(
    records.flatMap(({ entityId, recordId }) =>
      entityId === entry.sourceEntityId ? [recordId] : [],
    ),
  );
  const source = entityOf(scope, entry.sourceEntityId);
  const uppers = [
    ...(entry.lineOf ? [entry.lineOf] : []),
    ...(entry.above && entry.aboveEntityId
      ? [{ relationId: entry.above.relationId, entityId: entry.aboveEntityId }]
      : []),
  ];
  for (const { relationId, entityId } of uppers) {
    const ids = records.flatMap((one) =>
      one.entityId === entityId && reachesBelow(entry, relationId, one)
        ? [one.recordId]
        : [],
    );
    if (!ids.length) continue;
    const column = stageColumn(scope, source);
    const matters = [
      ...(entry.date
        ? [
            `${entry.date.stopOf === undefined ? cell(source, 's', entry.date.from) : sourceDay(source, 's', entry)} IS NOT NULL`,
          ]
        : []),
      ...(entry.stateIds
        ? [column ? `s.${column}::text = ANY($2::text[])` : 'false']
        : []),
    ].map((one) => ` AND ${one}`);
    const { rows } = await scope.client.query<{ id: string }>(
      `SELECT s.record_id::text AS id FROM ${fulfillmentTable(source)} s
        WHERE ${HERE('s')} AND s.${linkOf(scope, relationId)} = ANY($1::uuid[])
          AND s.archived_at IS NULL${matters.join('')}
        ORDER BY s.record_id LIMIT ${String(FOLLOW_SOURCES_CAP + 1)}`,
      [ids, ...(entry.stateIds && column ? [entry.stateIds] : [])],
    );
    if (rows.length > FOLLOW_SOURCES_CAP && !plan)
      throw new RecordFollowsRefusal(
        `This changes what more than ${String(FOLLOW_SOURCES_CAP)} records of the type ${entry.sourceLabel} need, and each may have ${withArticle(entry.label)} that follows it. One press looks at ${String(FOLLOW_SOURCES_CAP)} at most, so nothing was saved.`,
      );
    for (const { id } of rows) found.add(id);
  }
  return [...found].sort();
}

export async function followSources(
  scope: FollowScope,
  entries: readonly BoundFollower[],
  records: readonly FollowRecord[],
): Promise<readonly FoundSource[]> {
  const out: FoundSource[] = [];
  await withModuleRuntimeRole(scope.client, async () => {
    for (const entry of entries) {
      const ids = await sourceIds(scope, entry, records);
      if (!ids.length) continue;
      const source = entityOf(scope, entry.sourceEntityId);
      const above = entry.aboveEntityId
        ? entityOf(scope, entry.aboveEntityId)
        : undefined;
      const stage = (entity: Entity, alias: string) => {
        const column = stageColumn(scope, entity);
        return column ? `${alias}.${column}::text` : 'NULL::text';
      };
      const { rows } = await scope.client.query<{
        id: string;
        revision: string;
        company: string;
        day: string | null;
        title: string | null;
        state: string | null;
        above_state: string | null;
        here: boolean;
        of_stop: boolean | null;
        fetched: boolean | null;
      }>(
        `SELECT s.record_id::text AS id, s.revision::text AS revision,
                s.${identifier(source.legalEntity!.column)}::text AS company,
                ${sourceDay(source, 's', entry)} AS day,
                ${cell(source, 's', entry.sourceTitleFieldId)} AS title,
                ${stage(source, 's')} AS state,
                ${above ? stage(above, 'a') : 'NULL::text'} AS above_state,
                s.archived_at IS NULL AS here,
                ${entry.date?.stopOf === undefined ? 'NULL::boolean AS of_stop, NULL::boolean AS fetched' : 'stop.day IS NOT NULL AS of_stop, stop.fetched AS fetched'}
           FROM ${fulfillmentTable(source)} s
           ${entry.date?.stopOf === undefined ? '' : `LEFT JOIN LATERAL ${stopOf('s', entry, dayCell(source, 's', entry.date.from, entry))} stop ON true`}
           ${
             above
               ? `LEFT JOIN ${fulfillmentTable(above)} a
                    ON (a.tenant_id, a.environment_id, a.record_id)
                     = (s.tenant_id, s.environment_id, s.${linkOf(scope, entry.above!.relationId)})
                   AND a.archived_at IS NULL`
               : ''
           }
          WHERE ${HERE('s')} AND s.record_id = ANY($1::uuid[])
          ORDER BY s.record_id`,
        [ids],
      );
      for (const row of rows)
        out.push({
          entry,
          source: {
            recordId: row.id,
            revision: Number(row.revision),
            company: row.company,
            day: row.day,
            title: row.title,
            ...(row.here ? {} : { gone: true as const }),
            ...(row.of_stop ? { dayOfStop: true as const } : {}),
            ...(row.fetched ? { fetched: true as const } : {}),
            needed:
              row.here &&
              (!entry.date || row.day !== null) &&
              (!entry.stateIds || entry.stateIds.includes(row.state ?? '')) &&
              (!entry.above ||
                entry.above.stateIds.includes(row.above_state ?? '')),
          },
        });
    }
  });
  return out;
}

/** Whether a press runs whose followers are looked at when it is done. */
const removing = new AsyncLocalStorage<true>();
export const whileRemoving = <T>(work: () => Promise<T>): Promise<T> =>
  removing.run(true, work);
/** The links by which followers name a line of a record that is removed: they
 * do not hold it, for the press calls them off with it, or is undone. */
export const followersLetGo = (
  surface: unknown,
  entityId: string,
): readonly string[] =>
  removing.getStore()
    ? boundFollowersOf(surface).flatMap((entry) =>
        entry.lineOf && entry.sourceEntityId === entityId
          ? [entry.backLinkRelationId]
          : [],
      )
    : [];

/**
 * The one place that says which record follows a first one: what the button
 * made, by the once-store (0274); only where nothing it made stands, one that
 * a person made by hand, by its link back. The link alone would take any
 * record of the type that names the first one for its follower.
 * RECORD-FOLLOWS-2: where the button tells its own apart (`apart`), another
 * rule may make the same type, so only what this very button made follows.
 */
export async function followersOf(
  scope: FollowScope,
  entry: BoundFollower,
  source: FollowSource,
): Promise<readonly Follower[]> {
  const { client, storage, view } = scope;
  const entity = entityOf(scope, entry.entityId);
  const over = {
    ...overStates(view, entity),
    column: stageColumn(scope, entity),
  };
  const made = await madeBy(scope, entry, source);
  const offs = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).flatMap(({ effect, operationId }) =>
    effect.kind === 'transitionStateEffect' &&
    entry.callOffOperationIds?.includes(operationId)
      ? [{ operationId, from: effect.fromStateId }]
      : [],
  );
  return withModuleRuntimeRole(client, async () => {
    const { rows } = await client.query<{
      id: string;
      revision: string;
      day: string | null;
      title: string | null;
      state: string | null;
    }>(
      `SELECT f.record_id::text AS id, f.revision::text AS revision,
              ${dayCell(entity, 'f', entry.date?.to, entry)} AS day,
              ${cell(entity, 'f', entry.titleFieldId)} AS title,
              ${over.column ? `f.${over.column}::text` : 'NULL::text'} AS state
         FROM ${fulfillmentTable(entity)} f
        WHERE ${HERE('f')}
          AND (($4 AND f.${linkOf(scope, entry.backLinkRelationId)} = $1) OR f.record_id = ANY($3::uuid[]))
          AND f.${identifier(entity.legalEntity!.column)} = $2
          AND f.archived_at IS NULL
        ORDER BY f.record_id`,
      [source.recordId, source.company, made, !entry.apart],
    );
    const found = rows.map((row) => ({
      ...row,
      made: made.includes(row.id),
      calledOff: row.state !== null && over.stateIds.includes(row.state),
    }));
    const standing = found.filter((row) => row.made && !row.calledOff);
    // Of those called off, the one the button made last stands at the end.
    const answer = standing.length
      ? standing
      : [...found].sort((a, b) => Number(a.made) - Number(b.made));
    const out: Follower[] = [];
    for (const { id, revision, day, title, state, calledOff } of answer) {
      const lines = calledOff
        ? []
        : await billedLines(
            { client, storage, view, company: source.company },
            [{ entityId: entry.entityId, ids: [id] }],
          );
      out.push({
        recordId: id,
        revision: Number(revision),
        day,
        title,
        calledOff,
        started:
          !calledOff &&
          entry.followStateIds !== undefined &&
          !entry.followStateIds.includes(state ?? ''),
        callOff: offs.find(({ from }) => from === state)?.operationId ?? null,
        billed: lines.some(({ stands }) => stands),
      });
    }
    return out;
  });
}

/** The records the button of a rule made from a first one and that still
 * answer for it, by the store. */
async function madeBy(
  { client, view }: FollowScope,
  entry: BoundFollower,
  { company, recordId }: FollowSource,
): Promise<readonly string[]> {
  if (!entry.apart) {
    const { rows } = await client.query<{ entity: string; record: string }>(
      `SELECT target_entity_id AS entity, target_record_id::text AS record
         FROM platform.docgen_raised_for($1, $2)`,
      [company, recordId],
    );
    return rows.flatMap(({ entity, record }) =>
      entity === entry.entityId ? [record] : [],
    );
  }
  const button = generationsOf(view).find(
    ({ operationId }) => operationId === entry.operationId,
  );
  if (!button) throw new Error(`follows: no button ${entry.operationId}`);
  const rows = await raisedAgainst(client, [
    {
      legalEntityId: company,
      sourceEntityId: entry.sourceEntityId,
      sourceRecordId: recordId,
      sourceLineId: null,
      targetEntityId: entry.entityId,
      operationId: entry.operationId,
      sourceTable: raisedTable(button),
    },
  ]);
  return rows.map(({ target }) => target);
}

/** What the buttons of these types made under these keys. */
export async function madeUnder(
  scope: FollowScope,
  entityIds: readonly string[],
  keys: readonly string[],
): Promise<readonly FollowRecord[]> {
  const { client, view } = scope;
  const creates = new Map(
    parsePinnedOperationCatalog(view.projections.operation.payload).flatMap(
      ({ effect, operationId }) =>
        effect.kind === 'createRecordEffect' &&
        entityIds.includes(effect.entity.targetId)
          ? [[operationId, effect.entity.targetId] as const]
          : [],
    ),
  );
  const receipts = await client.query<{
    action: string;
    record: string | null;
    key: string;
  }>(
    `SELECT action_id AS action, mutation_result->>'recordId' AS record, idempotency_key::text AS key
       FROM platform.semantic_operation_receipts
      WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3)
        AND idempotency_key = ANY($4::uuid[])`,
    [view.tenantId, view.environmentId, view.principalId, [...keys]],
  );
  const records: FollowRecord[] = [];
  const add = (record: FollowRecord) => {
    if (!records.some((one) => one.recordId === record.recordId))
      records.push(record);
  };
  for (const { action, record: recordId, key } of receipts.rows) {
    const entityId = creates.get(action);
    if (!entityId || !recordId) continue;
    add({ entityId, recordId });
    // One press may make several, one for each line; the store has them all.
    const entity = entityOf(scope, entityId);
    const company = (
      await withModuleRuntimeRole(client, () =>
        client.query<{ company: string }>(
          `SELECT e.${identifier(entity.legalEntity!.column)}::text AS company
             FROM ${fulfillmentTable(entity)} e WHERE ${HERE('e')} AND e.record_id = $1`,
          [recordId],
        ),
      )
    ).rows[0]?.company;
    const others = await client.query<{ entity: string; record: string }>(
      `SELECT target_entity_id AS entity, target_record_id::text AS record
         FROM platform.docgen_raised_by_press($1, $2)`,
      [company, key],
    );
    for (const other of others.rows)
      if (other.entity === entityId) add({ entityId, recordId: other.record });
  }
  return records;
}

/** Every record the press and its deeds may write, three deep, with the
 * records above that say whether a follower is needed. */
async function lockedRecords(
  scope: FollowScope,
  entries: readonly BoundFollower[],
  records: readonly FollowRecord[],
): Promise<{
  readonly rows: readonly FollowRecord[];
  readonly sources: readonly { entry: BoundFollower; recordId: string }[];
}> {
  const rows = [...records];
  const sources: { entry: BoundFollower; recordId: string }[] = [];
  const add = (record: FollowRecord, into: FollowRecord[]) => {
    if (
      rows.some(
        (one) =>
          one.entityId === record.entityId && one.recordId === record.recordId,
      )
    )
      return;
    rows.push(record);
    into.push(record);
  };
  let next: readonly FollowRecord[] = records;
  while (next.length) {
    const found: FollowRecord[] = [];
    for (const entry of entries) {
      const ids = await sourceIds(scope, entry, next, true);
      if (!ids.length) continue;
      const source = entityOf(scope, entry.sourceEntityId);
      const uppers = [
        ...(entry.above && entry.aboveEntityId
          ? [[entry.above.relationId, entry.aboveEntityId] as const]
          : []),
        ...(entry.lineOf
          ? [[entry.lineOf.relationId, entry.lineOf.entityId] as const]
          : []),
      ];
      for (const recordId of ids) {
        sources.push({ entry, recordId });
        add({ entityId: entry.sourceEntityId, recordId }, found);
      }
      for (const [relationId, entityId] of uppers) {
        const above = await scope.client.query<{ id: string | null }>(
          `SELECT DISTINCT s.${linkOf(scope, relationId)}::text AS id
             FROM ${fulfillmentTable(source)} s
            WHERE ${HERE('s')} AND s.record_id = ANY($1::uuid[])`,
          [ids],
        );
        // Held, not looked under: its other lines are not this press's.
        for (const { id } of above.rows)
          if (id) add({ entityId, recordId: id }, []);
      }
      const target = entityOf(scope, entry.entityId);
      const followers = await scope.client.query<{ id: string }>(
        `SELECT f.record_id::text AS id FROM ${fulfillmentTable(target)} f
          WHERE ${HERE('f')} AND f.${linkOf(scope, entry.backLinkRelationId)} = ANY($1::uuid[])
            AND f.archived_at IS NULL`,
        [ids],
      );
      for (const { id } of followers.rows)
        add({ entityId: entry.entityId, recordId: id }, found);
    }
    next = found;
  }
  return { rows, sources };
}

/** RECORD-FOLLOWS-2: a change of a booking's dates as the locks know a step on
 * it: its diary before the company, and its unit among the rows. The unit is
 * read by the role's Hand over; a role without one has the diary alone. */
export function bookedStep(
  view: RequestRuntimeView,
  definition: object,
  { entityId, recordId }: FollowRecord,
): ListedStep {
  const slotOf = (one: object) =>
    (one as { readonly booking?: { readonly slotId?: string } }).booking
      ?.slotId;
  const handOver = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find(
    (op) =>
      slotOf(op) === slotOf(definition) &&
      linkableBooking(op)?.operation === 'start',
  );
  return {
    compiled: {
      operationId: handOver?.operationId ?? '',
      targetEntityId: entityId,
    },
    reviewed: { targetRecordId: recordId },
  } as unknown as ListedStep;
}

/**
 * The locks of the press and its deeds, as a list of steps takes them
 * (`#lockStepList`): the buttons' keys, the company, the number series, then
 * the rows. `named`: records the press links to, which are locked as well, for
 * a stage up there decides here.
 */
export async function lockFollows(
  scope: FollowScope,
  press: {
    readonly operationId: string;
    readonly company: string | null;
    readonly records: readonly FollowRecord[];
    readonly named: readonly FollowRecord[];
    readonly entries: readonly BoundFollower[];
    /** The steps the action does itself: their keys are taken among these. */
    readonly steps: readonly ListedStep[];
    /** RECORD-FOLLOWS-2: the booking the press changes, as a step on it. */
    readonly booked?: ListedStep;
    /** START-UNDO-1: records that are called off with this press. */
    readonly made?: readonly FollowRecord[] | undefined;
    /** LOST-UNIT-2: whose turn a list that takes back a press needs. */
    readonly customers: readonly string[];
    /** LINES-MOVE-1: the type of a record the press makes for its lines. */
    readonly opens?: string | undefined;
  },
  lockCompany: (company: string) => Promise<unknown>,
  /** What the press itself takes before the company; what it returns is taken
   * after it, before the rows. */
  lockFirst?: () => Promise<() => Promise<unknown>>,
  /** LOST-UNIT-2: filled by `lockFirst`: what it found is locked with the rows. */
  also: readonly StepLockRecord[] = [],
  /** LOST-SAYS-1: the coverage of the charges a list drafts: after every key
   * and before the first diary, the one order of all lists. */
  lockCharges?: () => Promise<unknown>,
  /** What the drafts of the list only name: shared, among the same rows. */
  shared: readonly StepLockRecord[] = [],
  /** The booked units the list ends or brings back, as `lockStepKeys` has it. */
  unitsOf?: () => Promise<readonly FollowRecord[]>,
): Promise<void> {
  const { client, storage, view } = scope;
  const { company, records, entries, operationId } = press;
  const under = <T>(run: () => Promise<T>) =>
    withModuleRuntimeRole(client, run);
  const plan = () => under(() => lockedRecords(scope, entries, records));
  const first = await plan();
  const operations = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const button = (id: string, recordId: string): ListedStep =>
    ({
      compiled: { operationId: id },
      reviewed: { targetRecordId: recordId },
    }) as unknown as ListedStep;
  const listed = [
    ...press.steps.filter(({ compiled }) => !compiled.madeBy),
    ...(press.booked ? [press.booked] : []),
  ];
  let lockThen: (() => Promise<unknown>) | undefined;
  const own = records[0]?.recordId;
  if (company) {
    // The series of all that may be made, also for a record not there yet.
    const steps = [
      ...first.sources.map(({ entry, recordId }) =>
        button(entry.operationId, recordId),
      ),
      ...(own
        ? [operationId, ...entries.map((entry) => entry.operationId)].map(
            (id) => button(id, own),
          )
        : []),
      ...listed,
    ];
    const { engines, sequences } = stepKeyTexts(
      generationsOf(view),
      operations,
      storage,
      view,
      steps.map((step) => ({ ...step, company })),
      dueAgainOf(view.projections.surface.payload),
      press.opens,
    );
    const creates = operations.find((op) => op.operationId === operationId);
    const ownSeries =
      creates?.effect.kind === 'createRecordEffect'
        ? ('inputContract' in creates
            ? (creates.inputContract?.assignedFields ?? [])
            : []
          ).map(({ sequenceId }) =>
            [view.tenantId, view.environmentId, sequenceId].join(':'),
          )
        : [];
    const take = async (texts: readonly string[]) => {
      for (const text of texts)
        await client.query(
          'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
          [text],
        );
    };
    const turns = await under(async () => [
      ...[
        ...(await creditedCustomers(client, storage, view, view, press.steps)),
        ...press.customers,
      ].map((id) => counterpartyLockText(view, company, id)),
      ...(await sharedDrafts(client, storage, view, view, company, listed)),
    ]);
    // START-UNDO-1: the button key of each record that is called off, so that
    // nobody makes another record from one of them meanwhile.
    const made = press.made ?? [];
    const sources = (made.length ? [...records, ...made] : []).map(
      ({ recordId }) =>
        `northstar.docgen:${JSON.stringify([view.tenantId, view.environmentId, company, recordId])}`,
    );
    await take(
      [...new Set([...engines, ...turns, ...sources])].sort(billKeyOrder),
    );
    await lockCharges?.();
    await lockDiaries(client, [
      ...listed
        .filter(({ compiled }) => stepFamily(compiled) === 'booking')
        .map(({ compiled, reviewed }) => ({
          entityId: compiled.targetEntityId,
          recordId: reviewed.targetRecordId,
        })),
      ...made,
      ...((await unitsOf?.()) ?? []),
    ]);
    // After every key: no other press asks for one of these keys while it
    // holds a coverage row (Generate takes none), so the two never cross.
    lockThen = await lockFirst?.();
    await under(() => lockCompany(company));
    await take([...new Set([...sequences, ...ownSeries])].sort());
  } else lockThen = await lockFirst?.();
  await lockThen?.();
  // Read again under the keys: a button may have made one meanwhile.
  const { rows } = await plan();
  const acted =
    records[0] && listed.length
      ? await stepLockRecords(
          client,
          view.release.releaseId,
          operations,
          records[0],
          listed,
        )
      : [];
  await under(async () =>
    lockStepRecords(
      client,
      storage,
      view,
      [
        ...rows,
        ...press.named,
        ...acted,
        ...also,
        ...(await billedLineRecords(client, storage, view, view, listed)),
      ],
      shared,
    ),
  );
}

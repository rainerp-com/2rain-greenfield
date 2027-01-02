/**
 * GREEN-TAG-1: what a step that opens a record writes, read in the step's own
 * transaction after the step was made: the record of the step, what a Return
 * brought back, and the lines to copy. It writes nothing; the gateway makes
 * the record through its ordinary create, as the person who confirmed.
 */
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { PoolClient } from 'pg';

import { docgenLineNumberFieldId } from '../../canonical-model/src/document-generation.js';
import type { BookingOperationBinding } from '../../canonical-model/src/booking.js';
import {
  OPENED_RECORD_LINE_CAP,
  type OpenedRecordDefinition,
} from '../../canonical-model/src/opened-record-schema.js';
import {
  finishesPiece,
  exchangeRecordId,
  openedRecordRefusal,
  pieceKey,
  pieceLines,
  type ExchangeUndone,
  type ExchangeWritten,
  type OpenedRecordHost,
  type OpenedRecordPlan,
  type OpeningBefore,
} from '../../runtime/src/opened-record-run.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredCapabilityOperationDefinition,
  type RegisteredOperationDefinition,
  type RegisteredTransitionOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  documentStockBinding,
  type DocumentStockBinding,
} from './document-stock.js';
import { inputValue } from './docgen-capability-executor.js';
import { followUpKeys, openFollowUpOfNew } from './due-follow-up.js';
import { itemFollowed } from './item-followed.js';
import type { LinkedStepState } from './linked-step-runner.js';
import { dateTimeCheck } from './date-time-storage.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { mergedInto } from './record-merge-state.js';
import {
  finishedLinks,
  holdLinks,
  passedLinks,
  readHolds,
  stepOf,
  takesOver,
  unitNow,
  writeOpened,
  writePassed,
  type PassedLink,
  type RecordHolder,
} from './record-holds.js';

type Entity = StorageTargetPayloadV1['entities'][number];
/** The labels the interpreter pins beside a storage target. */
type Labelled = StorageTargetPayloadV1 & {
  readonly guardLabels?: {
    readonly entities: readonly Readonly<Record<string, unknown>>[];
  };
};
export const labelOf = (storage: StorageTargetPayloadV1, entityId: string) =>
  String(
    (storage as Labelled).guardLabels?.entities.find(
      (e) => e.entityId === entityId,
    )?.label ?? 'linked',
  );
type PlanRequest = Parameters<OpenedRecordHost['plan']>[0];

const q = (name: string) => {
  if (!/^[a-z_][a-z0-9_]{0,62}$/u.test(name))
    throw new Error('opened record storage name is not an identifier');
  return `"${name}"`;
};
const SCOPE = `tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()`;

class Tables {
  constructor(private readonly storage: StorageTargetPayloadV1) {}
  /** Any type: what is booked, and what it links to, may be one that all
   * companies share. */
  entity(entityId: string): Entity {
    const found = this.storage.entities.find((e) => e.entityId === entityId);
    if (!found) throw new Error(`opened record storage is missing ${entityId}`);
    return found;
  }
  relation(relationId: string) {
    const found = this.storage.relations.find(
      (r) => r.relationId === relationId,
    );
    if (!found)
      throw new Error(`opened record storage is missing ${relationId}`);
    return found;
  }
  isRelation(id: string): boolean {
    return this.storage.relations.some((r) => r.relationId === id);
  }
  /** The column a field or a link of `entity` is stored in. */
  column(entity: Entity, id: string): string {
    if (this.isRelation(id))
      return q(this.relation(id).relationColumn.physicalName);
    const found = entity.columns.find((c) => c.canonicalFieldId === id);
    if (!found) throw new Error(`opened record storage is missing ${id}`);
    return q(found.physicalName);
  }
  /** One live record's cells as text, and its company; null for a type that
   * all companies share. */
  async row(
    client: PoolClient,
    entity: Entity,
    recordId: string,
    ids: readonly string[],
  ): Promise<{ company: string | null; cells: (string | null)[] } | undefined> {
    const { rows } = await client.query<{
      company: string | null;
      cells: (string | null)[];
    }>(
      `SELECT ${entity.legalEntity ? q(entity.legalEntity.column) : 'NULL'}::text AS company,
              ARRAY[${ids.map((id) => `${this.column(entity, id)}::text`).join(',') || 'NULL'}]::text[] AS cells
         FROM north_star_module.${q(entity.physicalTableName)}
        WHERE ${SCOPE} AND ${q(entity.recordIdentity.column)} = $1
          AND ${q(entity.archive.archivedAtColumn)} IS NULL`,
      [recordId],
    );
    return rows[0];
  }
}

const gone = () =>
  openedRecordRefusal(
    'The record changed while this was being confirmed. Nothing was changed; open it again.',
  );

type Step = Pick<PlanRequest, 'view' | 'definition' | 'recordId'>;
type Catalog = readonly RegisteredOperationDefinition[];
const bookingOf = (operation: RegisteredOperationDefinition) =>
  (operation as { readonly booking?: BookingOperationBinding }).booking;
const catalogOf = (request: Pick<PlanRequest, 'view'>): Catalog =>
  parsePinnedOperationCatalog(request.view.projections.operation.payload);

/** The booking of the step's role, from the booking engine's own state read,
 * which answers for a Hand over or a Return; an exchange and a Confirm ask by
 * the Return of the same role. */
async function bookingState(
  client: PoolClient,
  catalog: Catalog,
  { view, definition, recordId }: Step,
): Promise<LinkedStepState | null> {
  const booking = bookingOf(definition);
  const asked =
    booking?.operation === 'swap' || booking?.operation === 'confirm'
      ? catalog.find(
          (one) =>
            one.lifecycle === 'active' &&
            bookingOf(one)?.operation === 'return' &&
            bookingOf(one)?.slotId === booking.slotId,
        )
      : definition;
  if (!asked) return null;
  const { rows } = await client.query<{ state: LinkedStepState }>(
    'SELECT north_star_internal.booking_linked_state($1,$2,$3) AS state',
    [view.release.releaseId, asked.operationId, recordId],
  );
  return rows[0]!.state;
}

/** What the booking holds, or the returned one held. */
async function bookedRecord(
  client: PoolClient,
  catalog: Catalog,
  request: PlanRequest,
): Promise<string> {
  const state = await bookingState(client, catalog, request);
  const found = [state?.live, state?.latest].find(
    (b) => b?.bookingId === request.bookingId,
  );
  if (!found?.resourceId) throw gone();
  return found.resourceId;
}

/** One link of the record a step is made on, as it stands now: the record it
 * is about (`unitNow`), that one's stage, and who has it. */
async function overNow(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  request: Step,
  catalog: Catalog,
  { from, step }: PassedLink,
): Promise<{
  readonly heldId: string;
  readonly state: string | null;
  readonly holders: readonly RecordHolder[];
} | null> {
  const tables = new Tables(storage);
  const { releaseId } = request.view.release;
  const signed = (
    await withModuleRuntimeRole(client, () =>
      tables.row(client, tables.entity(from.entityId), request.recordId, [
        from.relationId,
      ]),
    )
  )?.cells[0];
  if (!signed) return null;
  const heldId = await unitNow(
    client,
    releaseId,
    { entityId: from.entityId, recordId: request.recordId },
    from.relationId,
    from.heldEntityId,
    signed,
    // A step that takes it anew begins with the link (`takesAnew`).
    step !== undefined &&
      !from.stopped.has(step.from) &&
      from.stopped.has(step.to) &&
      (request.definition.effect as { cancels?: boolean }).cancels !== true,
  );
  return {
    heldId,
    ...(await heldNow(
      client,
      storage,
      request,
      catalog,
      from.heldEntityId,
      heldId,
    )),
  };
}

/** A record's stage and the records that have it now. */
async function heldNow(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  { view }: Step,
  catalog: Catalog,
  heldEntityId: string,
  heldId: string,
): Promise<{
  readonly state: string | null;
  readonly holders: readonly RecordHolder[];
}> {
  const links = holdLinks(catalog).filter(
    (link) => link.heldEntityId === heldEntityId,
  );
  if (!links.length) return { state: null, holders: [] };
  const tables = new Tables(storage);
  const row = await withModuleRuntimeRole(client, () =>
    tables.row(client, tables.entity(heldEntityId), heldId, [
      links[0]!.heldStateFieldId,
    ]),
  );
  const { holders } = await readHolds(
    client,
    view.release.releaseId,
    links,
    heldId,
    null,
  );
  return { state: row?.cells[0] ?? null, holders };
}

/** Each copied link of the step's record to a type it books, as the record
 * that link stands for now. */
async function standsFor(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  { view, definition, recordId }: Step,
  catalog: Catalog,
  opens: OpenedRecordDefinition | undefined = definition.opens,
): Promise<Record<string, string>> {
  const tables = new Tables(storage);
  const { effect } = definition;
  const own =
    effect.kind === 'transitionStateEffect'
      ? effect.entity.targetId
      : bookingOf(definition)?.ownerEntity;
  const stands: Record<string, string> = {};
  for (const { from: id } of opens?.header ?? []) {
    if (!tables.isRelation(id)) continue;
    const { sourceEntityId, targetEntityId } = tables.relation(id);
    if (
      sourceEntityId !== own ||
      !catalog.some(
        (one) =>
          bookingOf(one)?.ownerEntity === sourceEntityId &&
          bookingOf(one)?.resourceEntity === targetEntityId,
      )
    )
      continue;
    const signed = (
      await withModuleRuntimeRole(client, () =>
        tables.row(client, tables.entity(sourceEntityId), recordId, [id]),
      )
    )?.cells[0];
    if (signed)
      stands[id] = await unitNow(
        client,
        view.release.releaseId,
        { entityId: sourceEntityId, recordId },
        id,
        targetEntityId,
        signed,
        false,
      );
  }
  return stands;
}

/**
 * Read before the step is made, in its transaction: over which links its
 * record has another one, and what an exchange brings back. The step itself
 * then compares the record and the booking with what the person saw.
 */
export async function beforeOpening(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  request: Parameters<OpenedRecordHost['before']>[0],
): Promise<OpeningBefore> {
  const catalog = catalogOf(request);
  // Asked once more when the step is made: here only for its key, which a
  // button that makes the same record takes before any row as well.
  if (request.definition.opens)
    await openBefore(
      client,
      storage,
      request,
      request.definition.opens,
      catalog,
    );
  const had: string[] = [];
  if (bookingOf(request.definition)?.operation !== 'swap') {
    const stands = await standsFor(client, storage, request, catalog);
    for (const link of passedLinks(catalog, request.definition)) {
      const now = await overNow(client, storage, request, catalog, link);
      if (!now) continue;
      stands[link.from.relationId] = now.heldId;
      if (now.holders.some((one) => one.recordId === request.recordId))
        had.push(link.from.relationId);
    }
    return { had, stands };
  }
  const live = (await bookingState(client, catalog, request))?.live;
  const returned =
    live?.state === 'inUse' &&
    live.bookingId === request.bookingId &&
    live.revision === request.bookingRevision
      ? (live.resourceId ?? null)
      : null;
  const undo =
    returned && request.exchange
      ? await undoneBy(
          client,
          storage,
          catalog,
          request.exchange,
          returned,
          live?.exchanges ?? [],
        )
      : null;
  return {
    had,
    stands: {},
    // Before the hand-over nothing comes back: nothing is opened.
    returned,
    ...(undo ? { undo } : {}),
  };
}

/**
 * EXCHANGE-ASKS-1: the record of the exchange that this one undoes: the last
 * one that still counts took away the one that goes out now, and put the one
 * that comes back in its place. An exchange that wrote no record undid the one
 * before it. It is undone only from the stage in which the company's own action
 * calls it off; in any other it was carried out, and this is a new one.
 */
async function undoneBy(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  catalog: Catalog,
  { record, replacementId }: ExchangeWritten,
  returned: string,
  exchanges: NonNullable<NonNullable<LinkedStepState['live']>['exchanges']>,
): Promise<ExchangeUndone | null> {
  const effect = catalog.find(
    (op) =>
      op.lifecycle === 'active' && op.operationId === record.undoOperationId,
  )?.effect;
  if (effect?.kind !== 'transitionStateEffect' || !exchanges.length)
    return null;
  const tables = new Tables(storage);
  const entity = tables.entity(record.entityId);
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{
      id: string;
      revision: string;
      state: string | null;
      live: boolean;
    }>(
      `SELECT ${q(entity.recordIdentity.column)}::text AS id,
              ${q(entity.optimisticRevision.column)}::text AS revision,
              ${tables.column(entity, effect.stateFieldId)}::text AS state,
              ${q(entity.archive.archivedAtColumn)} IS NULL AS live
         FROM north_star_module.${q(entity.physicalTableName)}
        WHERE ${SCOPE} AND ${q(entity.recordIdentity.column)} = ANY($1::uuid[])`,
      [exchanges.map(({ pressed }) => exchangeRecordId(pressed))],
    ),
  );
  let undone = 0;
  for (const one of [...exchanges].reverse()) {
    const written = rows.find(({ id }) => id === exchangeRecordId(one.pressed));
    if (!written) undone += 1;
    else if (undone) undone -= 1;
    else
      return one.from === replacementId &&
        one.to === returned &&
        written.live &&
        written.state === effect.fromStateId
        ? { recordId: written.id, revision: Number(written.revision) }
        : null;
  }
  return null;
}

/** What the exchange itself fills on the record it is written down as. */
async function exchangeFills(
  client: PoolClient,
  catalog: Catalog,
  request: PlanRequest,
  { record, replacementId, effectiveAt, reason }: ExchangeWritten,
): Promise<{
  readonly values: Record<string, ImmutableJsonValue>;
  readonly relations: Record<string, string>;
}> {
  const { dayFieldId, reasonFieldId, outRelationId } = record;
  const values: Record<string, ImmutableJsonValue> = {};
  if (dayFieldId) {
    // By the clock and the calendar of the bookings themselves.
    const now = (await bookingState(client, catalog, request))?.now;
    const { rows } = await client.query<{ day: string }>(
      `SELECT to_char($1::timestamptz AT TIME ZONE time_zone, 'YYYY-MM-DD') AS day
         FROM platform.business_calendar_of($1::timestamptz) WHERE tenant_id = $2`,
      [effectiveAt ?? now, request.view.tenantId],
    );
    if (!rows[0]) throw gone();
    values[dayFieldId] = rows[0].day;
  }
  if (reasonFieldId && reason?.trim()) values[reasonFieldId] = reason;
  return {
    values,
    relations: outRelationId ? { [outRelationId]: replacementId } : {},
  };
}

/**
 * The opened record has from now on what the record of the step had, or was
 * just moved out of booking by that step: written once the new record is made
 * and before its own first move, which then finds it is its own.
 */
export async function takeOver(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  request: Parameters<OpenedRecordHost['takeOver']>[0],
): Promise<void> {
  const catalog = catalogOf(request);
  for (const link of passedLinks(catalog, request.definition)) {
    // Not asked again: the step let go of it, and the link alone names the one
    // signed for, not the one an exchange brought.
    const heldId = request.before.stands[link.from.relationId];
    if (!heldId) continue;
    const { state, holders } = await heldNow(
      client,
      storage,
      request,
      catalog,
      link.from.heldEntityId,
      heldId,
    );
    const had = request.before.had.includes(link.from.relationId);
    if (request.already) {
      const has = (id: string) => holders.some((one) => one.recordId === id);
      // One that was open already is treated as a new one, but only for what
      // it is about itself and no third record has. Where this record goes on
      // and its move has no step over the link, it keeps what it had.
      if (
        holders.some(
          ({ recordId: id }) =>
            id !== request.recordId && id !== request.openedId,
        ) ||
        (!link.step && has(request.recordId)) ||
        !(await isAbout(client, storage, request, link, heldId))
      )
        continue;
      // It has it by a step of its own: only this record lets go of it.
      if (has(request.openedId)) {
        if (takesOver(link, had, state) && has(request.recordId))
          await writePassed(
            client,
            request.view.release.releaseId,
            request.recordId,
            link,
            request.definition.operationId,
          );
        continue;
      }
    }
    if (takesOver(link, had, state))
      await writeOpened(
        client,
        request.view.release.releaseId,
        { entityId: request.opens.entityId, recordId: request.openedId },
        link,
        request.recordId,
        request.definition.operationId,
      );
  }
}

/** Whether the record that is open already names this one over the same link. */
async function isAbout(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  {
    opens,
    openedId,
  }: { readonly opens: OpenedRecordDefinition; readonly openedId: string },
  { to }: PassedLink,
  heldId: string,
): Promise<boolean> {
  const tables = new Tables(storage);
  const row = await withModuleRuntimeRole(client, () =>
    tables.row(client, tables.entity(opens.entityId), openedId, [to]),
  );
  return row?.cells[0] === heldId;
}

/**
 * SERVICE-DUE-1, before the yes: the record that is open already, so that the
 * step will open none; asked with the links the new one would have.
 */
async function openBefore(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  request: Step,
  opens: OpenedRecordDefinition,
  catalog: Catalog,
): Promise<string | null> {
  const links = await linksOfOpened(client, storage, request, opens, catalog);
  if (!links) return null;
  const open = await withModuleRuntimeRole(client, () =>
    alreadyOpen({
      client,
      storage,
      view: request.view,
      entityId: opens.entityId,
      ...links,
    }),
  );
  return open?.id ?? null;
}

/** DELIVER-UNIT-1: every follow-up key those steps ask for, taken in one
 * order. */
export async function lockOpeningKeys(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  requests: readonly Step[],
): Promise<void> {
  const keys = new Set<string>();
  for (const request of requests) {
    const { opens } = request.definition;
    const links =
      opens &&
      (await linksOfOpened(
        client,
        storage,
        request,
        opens,
        catalogOf(request),
      ));
    if (links)
      for (const key of followUpKeys(
        request.view,
        opens.entityId,
        links.relations,
        links.company,
      ))
        keys.add(key);
  }
  for (const key of [...keys].sort())
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      key,
    ]);
}

/** What the opened record would link to, and its company; null where the
 * record of the step cannot be read. */
async function linksOfOpened(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  request: Step,
  opens: OpenedRecordDefinition,
  catalog: Catalog,
) {
  const tables = new Tables(storage);
  const { definition, recordId } = request;
  const booking = bookingOf(definition);
  const own =
    definition.effect.kind === 'transitionStateEffect'
      ? definition.effect.entity.targetId
      : booking?.ownerEntity;
  if (!own) return null;
  const pairs = (opens.header ?? []).filter(
    ({ from, to }) =>
      tables.isRelation(from) &&
      tables.isRelation(to) &&
      tables.relation(from).sourceEntityId === own,
  );
  const row = await withModuleRuntimeRole(client, () =>
    tables.row(
      client,
      tables.entity(own),
      recordId,
      pairs.map(({ from }) => from),
    ),
  );
  if (!row?.company) return null;
  const stands = await standsFor(client, storage, request, catalog);
  const booked = opens.links.some(({ to }) => to === 'booked')
    ? (await bookingState(client, catalog, request))?.live?.resourceId
    : null;
  const relations: Record<string, string> = {};
  pairs.forEach(({ from, to }, index) => {
    const id = stands[from] ?? row.cells[index];
    if (id) relations[to] = id;
  });
  for (const { relationId, to } of opens.links) {
    const id = to === 'booked' ? booked : recordId;
    if (id) relations[relationId] = id;
  }
  return { relations, company: row.company };
}

/** What a person reads of the other records before a step opens one. */
export interface OpeningAhead {
  readonly heldEntityId: string;
  readonly heldId: string;
  /** The opened record takes it over from the record of the step. */
  readonly passes: boolean;
  /** Other records that have it: it is free only when all let go. */
  readonly others: readonly RecordHolder[];
  /** Where it is not passed on, the record of the step has it from then on. */
  readonly keeps?: true;
}
export async function aheadOfOpening(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  request: Step,
): Promise<{
  readonly ahead: readonly OpeningAhead[];
  /** The one that is open already: the step opens none. */
  readonly already: string | null;
}> {
  const { definition, recordId } = request;
  const { opens } = definition;
  if (!opens) return { ahead: [], already: null };
  const catalog = catalogOf(request);
  const already = await openBefore(client, storage, request, opens, catalog);
  const others = (holders: readonly RecordHolder[]) =>
    holders.filter((one) => one.recordId !== recordId);
  /** One of its first moves takes what this link of the new record names. */
  const takes = (relationId: string) =>
    catalog.some((move) => {
      if (
        !opens.moves?.includes(move.operationId) ||
        move.effect.kind !== 'transitionStateEffect'
      )
        return false;
      const source = move as RegisteredTransitionOperationDefinition;
      return source.effect.linkedSteps?.some((step) => {
        const own =
          step.relationId === relationId && step.operationKind === 'move'
            ? catalog.find((one) => one.operationId === step.operationId)
            : undefined;
        return (
          own?.effect.kind === 'transitionStateEffect' &&
          stepOf(
            catalog,
            source,
            relationId,
            (own as RegisteredTransitionOperationDefinition).effect,
          ).does === 'keeps'
        );
      });
    });
  const ahead: OpeningAhead[] = [];
  for (const link of passedLinks(catalog, definition)) {
    const now = await overNow(client, storage, request, catalog, link);
    if (!now) continue;
    const { heldId, state, holders } = now;
    if (already) {
      const had = holders.some((one) => one.recordId === recordId);
      const rest = holders.filter(
        ({ recordId: id }) => id !== recordId && id !== already,
      );
      const { effect } = definition;
      const lets = link.step
        ? stepOf(
            catalog,
            definition as RegisteredTransitionOperationDefinition,
            link.from.relationId,
            (
              catalog.find(
                (one) =>
                  one.operationId ===
                  (
                    effect as RegisteredTransitionOperationDefinition['effect']
                  ).linkedSteps?.find(
                    (step) =>
                      step.operationKind === 'move' &&
                      step.relationId === link.from.relationId,
                  )?.operationId,
              ) as RegisteredTransitionOperationDefinition
            ).effect,
          ).does === 'lets'
        : finishedLinks(catalog, effect).some(
            (one) => one.relationId === link.from.relationId,
          );
      const about = await isAbout(
        client,
        storage,
        { opens, openedId: already },
        link,
        heldId,
      );
      // As `takeOver` decides it: what this record lets go of, or what its own
      // step puts where it cannot be booked.
      const passes = takesOver(
        link,
        had,
        link.step && state === link.step.from ? link.step.to : state,
      );
      if (about && ((had && lets) || (link.step && passes)))
        ahead.push({
          heldEntityId: link.from.heldEntityId,
          heldId,
          passes: !rest.length && passes,
          others: rest,
          ...(lets ? {} : { keeps: true as const }),
        });
      continue;
    }
    const passes = takesOver(
      link,
      holders.some((one) => one.recordId === recordId),
      link.step && state === link.step.from ? link.step.to : state,
    );
    if (passes || (takes(link.to) && others(holders).length))
      ahead.push({
        heldEntityId: link.from.heldEntityId,
        heldId,
        passes,
        others: others(holders),
      });
  }
  const booked = opens.links.find((one) => one.to === 'booked');
  if (already || !booked || !bookingOf(definition) || !takes(booked.relationId))
    return { ahead, already };
  const live = (await bookingState(client, catalog, request))?.live;
  // OPENED-FILLS-1: what a Confirm books is still only held before the yes.
  const stands =
    bookingOf(definition)!.operation === 'confirm' ? 'hold' : 'inUse';
  if (live?.state !== stands || !live.resourceId) return { ahead, already };
  const heldEntityId = bookingOf(definition)!.resourceEntity;
  const now = await heldNow(
    client,
    storage,
    request,
    catalog,
    heldEntityId,
    live.resourceId,
  );
  if (others(now.holders).length)
    ahead.push({
      heldEntityId,
      heldId: live.resourceId,
      passes: false,
      others: others(now.holders),
    });
  return { ahead, already };
}

/** The lines to copy, in their own order. */
async function sourceLines(
  client: PoolClient,
  tables: Tables,
  lines: NonNullable<OpenedRecordDefinition['lines']>,
  from: { readonly record: string; readonly booked: string | null },
  entities: { readonly record: string; readonly booked: string | null },
  company: string,
): Promise<{ readonly entity: Entity; readonly rows: (string | null)[][] }> {
  const relation = tables.relation(lines.fromRelationId);
  const entity = tables.entity(relation.sourceEntityId);
  let parent: string | null = from[lines.of];
  if (lines.through && parent !== null)
    parent =
      (
        await tables.row(client, tables.entity(entities[lines.of]!), parent, [
          lines.through,
        ])
      )?.cells[0] ?? null;
  // A unit of no kind has no checklist: the record is opened without lines,
  // and what may be done with it is the owner's rule on its moves.
  if (parent === null) return { entity, rows: [] };
  const number = entity.columns.find(
    (c) => c.canonicalFieldId === docgenLineNumberFieldId(entity.entityId),
  );
  const order = [
    ...(number ? [q(number.physicalName)] : []),
    q(entity.recordIdentity.column),
  ].join(', ');
  const { rows } = await client.query<{ cells: (string | null)[] }>(
    `SELECT ARRAY[${lines.map.map(({ from: id }) => `${tables.column(entity, id)}::text`).join(',')}]::text[] AS cells
       FROM north_star_module.${q(entity.physicalTableName)}
      WHERE ${SCOPE} AND ${q(relation.relationColumn.physicalName)} = $1
        AND ${entity.legalEntity ? q(entity.legalEntity.column) : '$2::uuid'} = $2::uuid
        AND ${q(entity.archive.archivedAtColumn)} IS NULL
        ${lines.where ? `AND ${tables.column(entity, lines.where.fieldId)}::text = ANY($3::text[])` : ''}
      ORDER BY ${order} LIMIT ${String(OPENED_RECORD_LINE_CAP + 1)}`,
    [parent, company, ...(lines.where ? [lines.where.values] : [])],
  );
  if (rows.length > OPENED_RECORD_LINE_CAP)
    throw openedRecordRefusal(
      `There are more than ${String(OPENED_RECORD_LINE_CAP)} lines to copy. Nothing was changed.`,
    );
  return { entity, rows: rows.map((row) => row.cells) };
}

/**
 * SERVICE-DUE-1: while a follow-up of a due rule is open no second one is
 * made, by a button, an automation or a step that opens a record. The step
 * then names the open one; it opens none, and the step itself stands.
 */
const alreadyOpen = (given: {
  readonly client: PoolClient;
  readonly storage: StorageTargetPayloadV1;
  readonly view: PlanRequest['view'];
  readonly entityId: string;
  readonly relations: Readonly<Record<string, string>>;
  readonly company: string;
}): Promise<{ readonly id: string } | null> =>
  openFollowUpOfNew(
    given.client,
    given.storage,
    given.view.projections.surface.payload,
    given.entityId,
    given.relations,
    given.company,
  );

/** A person's create of one type, by its effect. */
function createOf(
  catalog: readonly RegisteredOperationDefinition[],
  entityId: string,
): string {
  const found = catalog.find(
    (op) =>
      op.lifecycle === 'active' &&
      op.effect.kind === 'createRecordEffect' &&
      op.effect.entity.targetId === entityId,
  );
  if (!found) throw new Error(`no create of ${entityId}`);
  return found.operationId;
}

export async function planOpenedRecord(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  request: PlanRequest,
): Promise<OpenedRecordPlan> {
  const { opens, openedId } = request;
  const tables = new Tables(storage);
  const catalog = catalogOf(request);
  const createId = createOf(catalog, opens.entityId);
  // The same request again: its record stands, so nothing is read or made.
  const done =
    (
      await client.query(
        `SELECT 1 FROM platform.semantic_operation_receipts
          WHERE (tenant_id, environment_id, action_id, idempotency_key) = ($1, $2, $3, $4)`,
        [
          request.context.tenantId,
          request.context.environmentId,
          createId,
          request.createKey,
        ],
      )
    ).rowCount === 1;
  const { effect } = request.definition;
  const piece = finishesPiece(request.definition)
    ? documentStockBinding(
        storage,
        request.definition as RegisteredCapabilityOperationDefinition,
      )
    : null;
  const { booking } = request.definition as {
    readonly booking?: {
      readonly ownerEntity: string;
      readonly resourceEntity: string;
    };
  };
  const entities =
    effect.kind === 'transitionStateEffect'
      ? { record: effect.entity.targetId, booked: null }
      : piece
        ? { record: piece.header.entityId, booked: null }
        : {
            record: booking!.ownerEntity,
            booked: booking!.resourceEntity,
          };
  const { returned: exchanged } = request.before;
  const from = {
    record: request.recordId,
    booked:
      entities.booked && !done && exchanged !== null
        ? (exchanged ?? (await bookedRecord(client, catalog, request)))
        : null,
  };
  /** A link of the step's record to what it books, or has, is copied as the
   * record it stood for before the step, or after an exchange stands for: an
   * exchange never rewrites the link. */
  const stands =
    exchanged && !done
      ? await standsFor(client, storage, request, catalog, opens)
      : request.before.stands;
  const fills =
    request.exchange && exchanged && !done
      ? await exchangeFills(client, catalog, request, request.exchange)
      : null;
  return withModuleRuntimeRole(client, async () => {
    const header = opens.header ?? [];
    const source = tables.entity(entities.record);
    const created = tables.entity(opens.entityId);
    // Each value is read from the record it belongs to: the record of the
    // step, or what the Return brought back.
    const returned = entities.booked ? tables.entity(entities.booked) : null;
    const owns = (entity: Entity, id: string) =>
      tables.isRelation(id)
        ? tables.relation(id).sourceEntityId === entity.entityId
        : entity.columns.some((c) => c.canonicalFieldId === id);
    const ofReturned = (id: string) => returned !== null && owns(returned, id);
    // MADE-UNIT-1: the finished line, and the record it was made on.
    const line =
      piece && !done
        ? ((await finishedLines(client, storage, piece, request)).find(
            ({ id }, at) =>
              request.lineId === undefined ? at === 0 : id === request.lineId,
          ) ?? null)
        : null;
    if (piece && !done && !line) throw gone();
    const ofPiece = (id: string) =>
      piece === null
        ? undefined
        : ([piece.line, piece.cost.target] as const).find((one) =>
            owns(one, id),
          );
    const row = await tables.row(
      client,
      source,
      request.recordId,
      header
        .filter((pair) => !ofReturned(pair.from) && !ofPiece(pair.from))
        .map((pair) => pair.from),
    );
    const back = header.filter((pair) => ofReturned(pair.from));
    const second =
      back.length && returned && from.booked
        ? await tables.row(
            client,
            returned,
            from.booked,
            back.map((pair) => pair.from),
          )
        : undefined;
    const base = {
      done,
      label: labelOf(storage, opens.entityId),
      company: row?.company ?? '',
      create: { operationId: createId, input: {} },
      lines: null,
    };
    // An exchange before the hand-over brings nothing back.
    if (exchanged === null && !done) return { ...base, nothing: true };
    if (done) return base;
    // Only an item followed by unit has pieces with a number of their own.
    if (piece && !line?.byUnit) return { ...base, nothing: true };
    const { undo } = request.before;
    if (undo && request.exchange?.record.undoOperationId)
      return {
        ...base,
        undo: { ...undo, operationId: request.exchange.record.undoOperationId },
      };
    // The record of the step belongs to a company, by the compiler's rule.
    if (!row?.company || (back.length && !second)) throw gone();
    const { company } = row;
    const own = [...row.cells];
    const theirs = [...(second?.cells ?? [])];
    const cells: (string | null)[] = [];
    for (const pair of header) {
      const from = ofPiece(pair.from);
      if (piece && line) {
        const at = from ?? source;
        const id =
          from === undefined
            ? request.recordId
            : from === piece.line
              ? line.id
              : line.madeOn;
        const moment = dateTimeCheck(at, pair.from);
        // The day of a date-time, as the company counts its days.
        const cell = moment
          ? await civilDay(client, at, moment, id)
          : from
            ? await tables.row(client, at, id, [pair.from])
            : { cells: [own.shift() ?? null] };
        if (!cell) throw gone();
        if (moment && !from) own.shift();
        cells.push(cell.cells[0] ?? null);
        continue;
      }
      const cell = (ofReturned(pair.from) ? theirs : own).shift() ?? null;
      cells.push(stands[pair.from] ?? cell);
    }
    const filled = (
      entity: Entity,
      map: readonly { readonly to: string }[],
      cells: readonly (string | null)[],
      links: Readonly<Record<string, string>>,
    ) => {
      const values: Record<string, ImmutableJsonValue> = {};
      const relations: Record<string, string> = { ...links };
      map.forEach(({ to }, index) => {
        const raw = cells[index] ?? null;
        if (raw === null) return;
        if (tables.isRelation(to)) relations[to] = raw;
        else {
          const value = inputValue(entity, to, raw);
          if (value !== undefined) values[to] = value;
        }
      });
      return { values, relations };
    };
    const links = Object.fromEntries(
      opens.links.map((link) => {
        const to = from[link.to];
        if (to === null) throw gone();
        return [link.relationId, to];
      }),
    );
    const made = filled(created, header, cells, links);
    if (fills) {
      Object.assign(made.values, fills.values);
      Object.assign(made.relations, fills.relations);
    }
    // Every piece has its own; one that is there already is no answer to it.
    const already = piece
      ? null
      : await alreadyOpen({
          client,
          storage,
          view: request.view,
          entityId: opens.entityId,
          relations: made.relations,
          company,
        });
    if (already) return { ...base, already: already.id };
    const copied =
      opens.lines &&
      (await sourceLines(client, tables, opens.lines, from, entities, company));
    const lineEntity =
      opens.lines &&
      tables.entity(tables.relation(opens.lines.toRelationId).sourceEntityId);
    const lineNumber = lineEntity?.columns.find(
      (c) =>
        c.canonicalFieldId === docgenLineNumberFieldId(lineEntity.entityId),
    )?.canonicalFieldId;
    return {
      ...base,
      create: {
        operationId: createId,
        input: {
          recordId: openedId,
          legalEntityId: company,
          ...made,
        },
      },
      lines:
        opens.lines && lineEntity && copied
          ? {
              operationId: createOf(catalog, lineEntity.entityId),
              inputs: copied.rows.map((cells, index) => {
                const line = filled(lineEntity, opens.lines!.map, cells, {
                  [opens.lines!.toRelationId]: openedId,
                });
                return {
                  recordId: lineId(openedId, index),
                  legalEntityId: company,
                  relations: line.relations,
                  values: {
                    ...line.values,
                    ...(lineNumber ? { [lineNumber]: String(index + 1) } : {}),
                  },
                };
              }),
            }
          : null,
    };
  });
}

/** The civil day a saved date-time falls on in the company it was typed in. */
async function civilDay(
  client: PoolClient,
  entity: Entity,
  { columns }: NonNullable<ReturnType<typeof dateTimeCheck>>,
  recordId: string,
): Promise<{ readonly cells: readonly (string | null)[] } | undefined> {
  const { rows } = await client.query<{ day: string | null }>(
    `SELECT (${q(columns.civil)} - coalesce(${q(columns.dayBoundary)}, time '00:00')::interval)::date::text AS day
       FROM north_star_module.${q(entity.physicalTableName)}
      WHERE ${SCOPE} AND ${q(entity.recordIdentity.column)} = $1`,
    [recordId],
  );
  return rows[0] && { cells: [rows[0].day] };
}

/** The lines of a finish: each its record, and whether its item is followed by
 * unit. The posting before this read and locked them. */
async function finishedLines(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  piece: DocumentStockBinding,
  request: Pick<PlanRequest, 'recordId'>,
): Promise<
  {
    id: string;
    madeOn: string;
    byUnit: boolean;
  }[]
> {
  const { rows } = await client.query<{
    id: string;
    madeOn: string;
    company: string;
    item: string;
  }>(
    `SELECT l.record_id::text AS id,
            h.${q(piece.cost.rel.relationColumn.physicalName)}::text AS "madeOn",
            h.legal_entity_id::text AS company, i.record_id::text AS item
       FROM north_star_module.${q(piece.header.physicalTableName)} h
       JOIN north_star_module.${q(piece.line.physicalTableName)} l
         ON (l.tenant_id,l.environment_id)=(h.tenant_id,h.environment_id)
        AND l.${q(piece.parent.relationColumn.physicalName)}=h.record_id
        AND l.archived_at IS NULL
       JOIN north_star_module.${q(piece.item.target.physicalTableName)} i
         ON (i.tenant_id,i.environment_id)=(h.tenant_id,h.environment_id)
        AND i.record_id=l.${q(piece.item.rel.relationColumn.physicalName)}
      WHERE h.tenant_id = north_star_internal.trusted_tenant_id()
        AND h.environment_id = north_star_internal.trusted_environment_id()
        AND h.record_id = $1
      ORDER BY l.record_id`,
    [request.recordId],
  );
  if (!rows[0]) return [];
  const followed = await itemFollowed(
    client,
    storage,
    rows[0].company,
    rows.map((line) => line.item),
  );
  return rows.map((line) => ({
    id: line.id,
    madeOn: line.madeOn,
    byUnit: followed(line.item).mode === 'unit',
  }));
}

/** What a person reads before the yes to a finish, about its piece. */
export async function pieceAhead(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  request: Parameters<OpenedRecordHost['pieceAhead']>[0],
): ReturnType<OpenedRecordHost['pieceAhead']> {
  const binding = documentStockBinding(
    storage,
    request.definition as RegisteredCapabilityOperationDefinition,
  );
  const lines = await withModuleRuntimeRole(client, () =>
    finishedLines(client, storage, binding, request),
  );
  return {
    label: labelOf(storage, request.opens.entityId),
    made: lines.length > 0 && lines.every((line) => line.byUnit),
    create: createOf(catalogOf(request), request.opens.entityId),
    lines: pieceLines(
      request.recordId,
      lines.map(({ id }) => id),
    ),
  };
}

/** What stands on a record a finish made, one of each kind. */
export interface StoodOnPiece {
  readonly entityId: string;
  readonly recordId: string;
}
export interface StoredPiece extends StoodOnPiece {
  readonly revision: number;
}

/**
 * MADE-UNIT-1: the live records the finish of this undo made. Found by the ID
 * that follows from the finish, in every type that links to it, so the answer
 * does not change when the choice was taken off since. `gone`: it made one of a
 * type this application does not have. `merged`: the live record that one was
 * merged into; it stands for the piece now, and the finish did not make it.
 */
export async function piecesOfUndo(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  request: {
    readonly definition: RegisteredOperationDefinition;
    readonly recordId: string;
    readonly company: string;
    readonly context: PlanRequest['context'];
  },
): Promise<{
  readonly pieces: readonly StoredPiece[];
  readonly gone: boolean;
  readonly merged?: {
    readonly from: StoodOnPiece;
    readonly into: StoodOnPiece;
  };
}> {
  const binding = documentStockBinding(
    storage,
    request.definition as RegisteredCapabilityOperationDefinition,
  );
  const none = { pieces: [], gone: false };
  if (binding.gathered !== 'undo' || !binding.original) return none;
  const { link } = binding.original;
  const read = await withModuleRuntimeRole(client, async () => {
    const { rows } = await client.query<{ finish: string | null }>(
      `SELECT ${q(link.rel.relationColumn.physicalName)}::text AS finish
         FROM north_star_module.${q(binding.header.physicalTableName)}
        WHERE ${SCOPE} AND record_id = $1 AND legal_entity_id = $2`,
      [request.recordId, request.company],
    );
    const finish = rows[0]?.finish;
    if (!finish) return null;
    // NUMBERS-MANY-1: the lines this undo names, or all of them.
    const keys = await undoneLines(client, binding, request.recordId, finish);
    const ids = keys.map((key) => pieceKey(key, 'record'));
    const types = new Set(
      storage.relations
        .filter(
          (r) =>
            r.targetEntityId === link.target.entityId &&
            r.ownership === 'reference',
        )
        .map((r) => r.sourceEntityId),
    );
    const pieces: StoredPiece[] = [];
    const archived: StoodOnPiece[] = [];
    for (const entity of storage.entities) {
      if (!types.has(entity.entityId) || !entity.legalEntity) continue;
      const found = await client.query<{
        id: string;
        revision: string;
        live: boolean;
      }>(
        `SELECT ${q(entity.recordIdentity.column)}::text AS id,
                ${q(entity.optimisticRevision.column)}::text AS revision,
                ${q(entity.archive.archivedAtColumn)} IS NULL AS live
           FROM north_star_module.${q(entity.physicalTableName)}
          WHERE ${SCOPE} AND ${q(entity.recordIdentity.column)} = ANY($1::uuid[])
            AND ${q(entity.legalEntity.column)} = $2 ORDER BY 1`,
        [ids, request.company],
      );
      for (const { id, live, revision } of found.rows)
        if (!live) archived.push({ entityId: entity.entityId, recordId: id });
        else
          pieces.push({
            entityId: entity.entityId,
            recordId: id,
            revision: Number(revision),
          });
    }
    // Those of no type this application has: made once, and gone now.
    const known = new Set(
      [...pieces, ...archived].map(({ recordId }) => recordId),
    );
    return {
      pieces,
      archived,
      missing: keys.filter((_, at) => !known.has(ids[at]!)),
    };
  });
  if (!read) return none;
  for (const from of read.archived) {
    const kept = (
      await mergedInto(client, storage, from.entityId, [from.recordId], (run) =>
        withModuleRuntimeRole(client, run),
      )
    ).get(from.recordId);
    const tables = new Tables(storage);
    if (
      kept &&
      (await withModuleRuntimeRole(client, () =>
        tables.row(client, tables.entity(from.entityId), kept, []),
      ))
    )
      return {
        pieces: [],
        gone: false,
        merged: { from, into: { ...from, recordId: kept } },
      };
  }
  if (!read.missing.length) return { pieces: read.pieces, gone: false };
  const { rowCount } = await client.query(
    `SELECT 1 FROM platform.semantic_operation_receipts
      WHERE (tenant_id, environment_id) = ($1, $2)
        AND idempotency_key = ANY($3::uuid[]) LIMIT 1`,
    [
      request.context.tenantId,
      request.context.environmentId,
      read.missing.map((key) => pieceKey(key, 'create')),
    ],
  );
  return rowCount
    ? { pieces: [], gone: true }
    : { pieces: read.pieces, gone: false };
}

/** What the records of the lines an undo takes out are known by. */
async function undoneLines(
  client: PoolClient,
  binding: DocumentStockBinding,
  undo: string,
  finish: string,
): Promise<readonly string[]> {
  const linesOf = async (
    entity: Entity,
    parent: string,
    of: string,
    what: string,
  ) =>
    (
      await client.query<{ id: string | null }>(
        `SELECT ${what}::text AS id FROM north_star_module.${q(entity.physicalTableName)}
          WHERE ${SCOPE} AND ${q(parent)} = $1 AND archived_at IS NULL ORDER BY 1`,
        [of],
      )
    ).rows.flatMap(({ id }) => id ?? []);
  const all = pieceLines(
    finish,
    await linesOf(
      binding.line,
      binding.parent.relationColumn.physicalName,
      finish,
      'record_id',
    ),
  );
  const { part } = binding;
  if (all.length < 2 || !part) return all.map(({ key }) => key);
  const named = await linesOf(
    part.line,
    part.parent.relationColumn.physicalName,
    undo,
    q(part.originalLine.relationColumn.physicalName),
  );
  return all
    .filter(({ lineId }) => !named.length || named.includes(lineId!))
    .map(({ key }) => key);
}

/** The first live record that names `piece`, as its archive will ask. */
export async function standsOnPiece(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  piece: StoodOnPiece,
  staysLinked: ReadonlySet<string>,
): Promise<StoodOnPiece | null> {
  const tables = new Tables(storage);
  return withModuleRuntimeRole(client, async () => {
    for (const relation of storage.relations) {
      if (
        relation.targetEntityId !== piece.entityId ||
        relation.archiveBehavior !== 'restrict' ||
        staysLinked.has(relation.relationId)
      )
        continue;
      const source = tables.entity(relation.sourceEntityId);
      const { rows } = await client.query<{ id: string }>(
        `SELECT ${q(source.recordIdentity.column)}::text AS id
           FROM north_star_module.${q(source.physicalTableName)}
          WHERE ${SCOPE} AND ${q(relation.relationColumn.physicalName)} = $1
            AND ${q(source.archive.archivedAtColumn)} IS NULL
          ORDER BY 1 LIMIT 1`,
        [piece.recordId],
      );
      if (rows[0]) return { entityId: source.entityId, recordId: rows[0].id };
    }
    return null;
  });
}

/** The line IDs of one opened record follow from its own, so a retry agrees. */
const lineId = (openedId: string, index: number) =>
  `${openedId.slice(0, 24)}${(BigInt(`0x${openedId.slice(24)}`) ^ BigInt(index + 1)).toString(16).padStart(12, '0')}`;

export async function openedRecordRevision(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  request: Parameters<OpenedRecordHost['revision']>[0],
): Promise<number> {
  const entity = new Tables(storage).entity(request.entityId);
  return withModuleRuntimeRole(client, async () => {
    const { rows } = await client.query<{ revision: string }>(
      `SELECT ${q(entity.optimisticRevision.column)}::text AS revision
         FROM north_star_module.${q(entity.physicalTableName)}
        WHERE ${SCOPE} AND ${q(entity.recordIdentity.column)} = $1`,
      [request.recordId],
    );
    if (!rows[0]) throw gone();
    return Number(rows[0].revision);
  });
}

export async function linkedBy(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  { relationId, recordIds }: Parameters<OpenedRecordHost['linked']>[0],
): ReturnType<OpenedRecordHost['linked']> {
  const tables = new Tables(storage);
  const relation = tables.relation(relationId);
  const entity = tables.entity(relation.sourceEntityId);
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{ id: string; linked: string | null }>(
      `SELECT ${q(entity.recordIdentity.column)}::text AS id,
              ${q(relation.relationColumn.physicalName)}::text AS linked
         FROM north_star_module.${q(entity.physicalTableName)}
        WHERE ${SCOPE} AND ${q(entity.recordIdentity.column)} = ANY($1::uuid[])
          AND ${q(entity.archive.archivedAtColumn)} IS NULL`,
      [recordIds],
    ),
  );
  const linked = Object.fromEntries(rows.map((one) => [one.id, one.linked]));
  return { entityId: relation.targetEntityId, linked };
}

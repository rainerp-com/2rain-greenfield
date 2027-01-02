/**
 * TIME-PRICE-1: when an amount that repeats ends, where its rule says so
 * (`bindings.serviceEnds`): on a day of the record, or when the first, or the
 * last, of what was handed over for the record and its lines is back. This is
 * the one place that says it: the quote, Generate, the charge so far and the
 * price of planned dates ask it, and Issue asks it once more.
 */
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { Pool, PoolClient } from 'pg';

import type { AuthoredBillingPlan } from '../../canonical-model/src/billing.js';
import type { BillingQuoteEvidence } from '../../canonical-model/src/billing-evidence.js';
import { CivilCalendar } from '../../canonical-model/src/civil-calendar.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { pageSetRead } from './charge-page.js';
import { quotedIdentifier as identifier, recordTable } from './record-table.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { storageOf } from './release-payload.js';
import { withTrustedRequestRead } from './request-context.js';

type ServiceEnds = NonNullable<
  NonNullable<AuthoredBillingPlan['bindings']>['serviceEnds']
>;
type EndedBy = NonNullable<BillingQuoteEvidence['endedBy']>;
type BillingScope = readonly [
  tenantId: string,
  environmentId: string,
  company: string,
];
type BackKind = Exclude<ServiceEnds['kind'], 'onDay'>;

/** What was handed over for one record, and how much of it is back. */
export interface ThingsBack {
  readonly out: number;
  readonly back: number;
  readonly first: string | null;
  readonly last: string | null;
  /** Whether the first, and the last, of them is lost and not back. */
  readonly firstLost: boolean;
  readonly lastLost: boolean;
}
const NOTHING: ThingsBack = {
  out: 0,
  back: 0,
  first: null,
  last: null,
  firstLost: false,
  lastLost: false,
};

/** Of each record, with what its lines hold. `hold`: what is told stays so
 * until the transaction ends. */
export async function thingsBack(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  scope: BillingScope,
  entityId: string,
  records: readonly string[],
  hold = false,
): Promise<ReadonlyMap<string, ThingsBack>> {
  const [tenant, environment, company] = scope;
  const type = storage.entities.find((e) => e.entityId === entityId);
  if (!type) throw new Error('The release has no such record type');
  const owners = records.map((id) => ({
    id,
    of: id,
    entityId,
    company: type.legalEntity ? company : null,
  }));
  for (const relation of storage.relations) {
    if (
      relation.targetEntityId !== entityId ||
      relation.ownership !== 'parentScopedChild'
    )
      continue;
    const lines = storage.entities.find(
      (e) => e.entityId === relation.sourceEntityId,
    );
    if (!lines) throw new Error('The release has no such line type');
    const parent = identifier(relation.relationColumn.physicalName);
    // A removed line counts too: what was handed over for it is still out.
    const { rows } = await withModuleRuntimeRole(client, () =>
      client.query<{ id: string; of: string }>(
        `SELECT record_id::text AS id, ${parent}::text AS of FROM ${recordTable(lines)}
          WHERE tenant_id=$1 AND environment_id=$2 AND ${parent} = ANY($3::uuid[])
          ${lines.legalEntity ? `AND ${identifier(lines.legalEntity.column)}=$4` : ''}`,
        [
          tenant,
          environment,
          [...records],
          ...(lines.legalEntity ? [company] : []),
        ],
      ),
    );
    owners.push(
      ...rows.map((row) => ({
        ...row,
        entityId: lines.entityId,
        company: lines.legalEntity ? company : null,
      })),
    );
  }
  const { rows } = await client.query<{
    record: string;
    things: number;
    back: number;
    first_back: Date | null;
    last_back: Date | null;
    first_lost: boolean;
    last_lost: boolean;
  }>('SELECT * FROM platform.billing_things_back($1,$2,$3,$4,$5)', [
    owners.map(({ id }) => id),
    owners.map(({ entityId }) => entityId),
    owners.map(({ company }) => company),
    owners.map(({ of }) => of),
    hold,
  ]);
  return new Map(
    rows.map((row) => [
      row.record,
      {
        out: row.things,
        back: row.back,
        first: row.first_back?.toISOString() ?? null,
        last: row.last_back?.toISOString() ?? null,
        firstLost: row.first_lost,
        lastLost: row.last_lost,
      },
    ]),
  );
}

/** The moment that ends it; null while it goes on. */
const endOf = (kind: BackKind, { out, back, first, last }: ThingsBack) =>
  kind === 'firstBack' ? first : out > 0 && out === back ? last : null;

/** What ended the service of one record, or that nothing has yet. */
export async function serviceEndOf(
  pool: Pool,
  view: RequestRuntimeView,
  ends: ServiceEnds,
  row: {
    readonly entityId: string;
    readonly recordId: string;
    readonly values: Readonly<Record<string, unknown>>;
  },
  zone: string,
  company: string,
): Promise<EndedBy> {
  if (ends.kind === 'onDay') {
    const day = row.values[ends.fieldId];
    return {
      kind: 'onDay',
      at:
        typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(day)
          ? // That day is charged, so it ends as the next one begins.
            new Date(
              new CivilCalendar(zone).resolveBoundary(
                Date.parse(day) + 86_400_000,
              ),
            ).toISOString()
          : null,
    };
  }
  const storage = await storageOf(pool, view);
  const found = await pageSetRead(
    `things-back:${company}:${row.entityId}`,
    [row.recordId],
    (records) =>
      withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          thingsBack(
            client,
            storage,
            [view.tenantId, view.environmentId, company],
            row.entityId,
            records,
          ),
      ),
  );
  return backIn(ends.kind, found.get(row.recordId) ?? NOTHING);
}
const backIn = (kind: BackKind, things: ThingsBack): EndedBy => {
  const at = endOf(kind, things);
  const lost = kind === 'firstBack' ? things.firstLost : things.lastLost;
  return {
    kind,
    at,
    ...(at !== null && lost && { lost: true as const }),
    out: things.out,
    back: things.back,
  };
};
/** The same of what nobody saved: no day is written and nothing was handed
 * over, so `asAgreed` holds of it. */
export const notEndedYet = (ends: ServiceEnds): EndedBy =>
  ends.kind === 'onDay'
    ? { kind: 'onDay', at: null }
    : backIn(ends.kind, NOTHING);

/** Whether the agreed end stands instead: no day is written down, or nothing
 * was handed over at all. */
export const asAgreed = (ended: EndedBy): boolean =>
  ended.kind === 'onDay' ? ended.at === null : ended.out === 0;

/** What a draft line keeps of it, so that Issue can ask again. */
const CELL = /^\$ends:(firstBack|allBack)$/u;
export const isEndCell = (key: string): boolean => CELL.test(key);
export const endCellOf = (
  record: { readonly entityId: string; readonly recordId: string },
  ended: EndedBy | undefined,
) =>
  ended && ended.kind !== 'onDay'
    ? { ...record, key: `$ends:${ended.kind}`, value: ended.at }
    : undefined;
type EndCell = {
  readonly entityId: string;
  readonly recordId: string;
  readonly key: string;
};
/** The value of such a cell now, held to the end of the transaction;
 * undefined for any other cell. */
export async function endCellNow(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  scope: BillingScope,
  cell: EndCell,
): Promise<{ readonly value: string | null } | undefined> {
  if (!isEndCell(cell.key)) return undefined;
  const now = await endCellsNow(client, storage, scope, [cell], true);
  return { value: now(cell) };
}
/** The same for many cells at once, for a page that only tells: nothing is
 * held. Cells that are no end cells are not looked at. */
export async function endCellsNow(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  scope: BillingScope,
  cells: readonly EndCell[],
  hold = false,
): Promise<(cell: EndCell) => string | null> {
  const records = new Map<string, Set<string>>();
  for (const { entityId, recordId, key } of cells)
    if (isEndCell(key))
      records.set(
        entityId,
        (records.get(entityId) ?? new Set<string>()).add(recordId),
      );
  const found = new Map<string, ReadonlyMap<string, ThingsBack>>();
  for (const [entityId, ids] of records)
    found.set(
      entityId,
      await thingsBack(client, storage, scope, entityId, [...ids], hold),
    );
  return ({ entityId, recordId, key }) =>
    endOf(
      CELL.exec(key)![1] as BackKind,
      found.get(entityId)?.get(recordId) ?? NOTHING,
    );
}

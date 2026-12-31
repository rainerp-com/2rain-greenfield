/**
 * RECORD-TREE-4: which records stood in this one and when, and where this one
 * has stood, for every type a tree of the design names. It reads only.
 *
 * The past comes from the change documents, what stands there now from the
 * records themselves; where the two do not meet, the stay says so. Every other
 * record is read as the person who asks, now, through its type's own read: one
 * that read does not answer with is never named, and what stood in this record
 * leaves it out. A document counts for the company its record belongs to.
 */
import type { Pool, PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  pinnedRecordTrees,
  type BoundRecordTree,
} from '../../canonical-model/src/record-tree.js';
import {
  newestStayFirst,
  staysOf,
  type LinkStep,
  type RecordStays,
  type ToldStay,
} from '../../canonical-model/src/record-tree-stays.js';
import {
  isCompanyEntity,
  sharedRecordRelationIds,
} from '../../canonical-model/src/role-choices.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { inBatches } from './line-stock-position-read.js';
import {
  auditFieldId,
  MODULE_RUNTIME_READ_ROLE,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { companyAccountHorizon } from './open-item-detail.js';
import { recordLabel, recordLabelFields } from './record-labels.js';
import { treeTypes, type TreeType } from './record-tree-walk.js';
import { withManyReads, withTrustedRequestRead } from './request-context.js';

/** How many records, and stays, one page tells, and when asked for older ones. */
export const STAYS_ON_PAGE = 25;
export const STAYS_AT_MOST = 200;
/** So many records are looked at for one answer, seen by this person or not. */
export const STAYS_LOOKED_AT = 400;
/** What moved last is asked for so far back, of all companies together: which of
 * them a person may read is known only of the records themselves. */
const MOVED_ASKED = 2_000;

export interface StaysAsk {
  readonly entityId: string;
  readonly recordId: string;
  /** The company its page is open for. A record that all companies share is of
   * none, whatever stands here; it then says the time zone alone. */
  readonly company: string | null;
  /** `here`: what stood in this record. `there`: where this record stood. */
  readonly which: 'here' | 'there';
  readonly all?: boolean;
}
export type RecordStaysGateway = (
  view: RequestRuntimeView,
  ask: StaysAsk,
) => Promise<RecordStays | 'withheld' | null>;

/** One record as it is stored, with what its links lead to now. */
interface StoredPlace {
  readonly type: TreeType;
  readonly recordId: string;
  readonly company: string | null;
  readonly above: readonly (string | null)[];
  /** Another company holds a record of the type under the same ID. */
  readonly twice: boolean;
}
interface StoredStep extends LinkStep {
  readonly recordType: string;
  readonly recordId: string;
  readonly company: string | null;
  readonly link: string;
}

const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;
const HERE = `c.tenant_id = north_star_internal.trusted_tenant_id()
   AND c.environment_id = north_star_internal.trusted_environment_id()`;

async function storedPlaces(
  client: PoolClient,
  type: TreeType,
  ids: readonly string[],
): Promise<readonly StoredPlace[]> {
  const { rows } = await client.query<{
    id: string;
    company: string | null;
    above: (string | null)[];
  }>(
    `SELECT c.${quoted(type.id)}::text AS id,
            ${type.company === null ? 'NULL' : `c.${quoted(type.company)}::text`} AS company,
            ARRAY[${type.links.map(({ column }) => `c.${quoted(column)}::text`).join(', ')}]::text[] AS above
       FROM north_star_module.${quoted(type.table)} c
      WHERE ${HERE} AND c.${quoted(type.id)} = ANY($1::uuid[])`,
    [ids],
  );
  const times = new Map<string, number>();
  for (const { id } of rows) times.set(id, (times.get(id) ?? 0) + 1);
  return rows.map(({ id, company, above }) => ({
    type,
    recordId: id,
    company,
    above,
    twice: times.get(id)! > 1,
  }));
}

/** Every company there is, for a record that all of them share. */
async function everyCompany(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
): Promise<readonly string[]> {
  const entity = storage.entities.find((one) => isCompanyEntity(one.entityId));
  if (!entity) return [];
  const id = quoted(entity.recordIdentity.column);
  const { rows } = await client.query<{ id: string }>(
    `SELECT c.${id}::text AS id
       FROM north_star_module.${quoted(entity.physicalTableName)} c
      WHERE ${HERE} ORDER BY c.${id}`,
  );
  return rows.map(({ id: one }) => one);
}

/** The records of a type that stand in this one now. */
async function standingNow(
  client: PoolClient,
  type: TreeType,
  columns: readonly string[],
  recordId: string,
  companies: readonly string[],
): Promise<readonly string[]> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT c.${quoted(type.id)}::text AS id
       FROM north_star_module.${quoted(type.table)} c
      WHERE ${HERE} AND (${columns.map((column) => `c.${quoted(column)} = $1::uuid`).join(' OR ')})
        AND ${type.company === null ? '$2::uuid[] IS NOT NULL' : `c.${quoted(type.company)} = ANY($2::uuid[])`}
      ORDER BY c.${quoted(type.id)} LIMIT ${String(STAYS_LOOKED_AT + 1)}`,
    [recordId, companies],
  );
  return rows.map(({ id }) => id);
}

/** Every change of these links on these records, in the order it was stored. */
async function linkSteps(
  client: PoolClient,
  records: readonly StoredPlace[],
  links: readonly string[],
  scope: readonly [tenantId: string, environmentId: string],
): Promise<readonly StoredStep[]> {
  const { rows } = await client.query<
    Omit<StoredStep, 'at'> & { readonly at: Date }
  >(
    `SELECT d.record_type AS "recordType", d.record_id AS "recordId",
            coalesce(i.policy_inputs#>>'{legalEntityId,value}',
              (SELECT made#>>'{newState,value}' FROM jsonb_array_elements(d.changes) made
                WHERE made->>'fieldId' = 'legalEntityId')) AS company,
            c->>'fieldId' AS link, d.recorded_at AS at,
            lower(c#>>'{oldState,value}') AS "from", lower(c#>>'{newState,value}') AS "to"
       FROM unnest($1::text[], $2::text[]) asked(record_type, record_id)
       JOIN platform.trust_business_change_documents d USING (record_type, record_id)
       JOIN platform.trust_action_invocations i
         ON (i.tenant_id, i.environment_id, i.invocation_id)
          = (d.tenant_id, d.environment_id, d.invocation_id),
            jsonb_array_elements(d.changes) c
      WHERE d.tenant_id = $3 AND d.environment_id = $4
        AND d.invocation_outcome = 'SUCCEEDED'
        AND c->>'fieldId' = ANY($5::text[])
      ORDER BY d.stored_order`,
    [
      records.map(({ type }) => type.entityId),
      records.map(({ recordId }) => recordId),
      ...scope,
      links,
    ],
  );
  return rows.map((row) => ({ ...row, at: row.at.toISOString() }));
}

/** Whether a stored change is one of this very record. Two companies can hold
 * records under one ID: then a change that names no company is nobody's. */
export const stepIsOf = (
  step: Pick<StoredStep, 'recordType' | 'recordId' | 'company'>,
  one: {
    readonly type: Pick<TreeType, 'entityId'>;
    readonly recordId: string;
    readonly company: string | null;
    readonly twice: boolean;
  },
): boolean =>
  step.recordType === one.type.entityId &&
  step.recordId === one.recordId &&
  (one.company === null ||
    (step.company === null ? !one.twice : step.company === one.company));

export function recordStaysRead(options: {
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
  readonly storage: (
    releaseId: string,
  ) => Promise<StorageTargetPayloadV1 | null>;
}): RecordStaysGateway {
  const { pool, queryGateway } = options;
  return async (view, ask) => {
    const trees = pinnedRecordTrees(view.projections.surface.payload);
    const here = ask.which === 'here';
    const links = new Map(
      trees
        .flatMap((tree) => tree.links)
        .filter((one) => (here ? one.to : one.from) === ask.entityId)
        .map((one) => [one.relationId, one]),
    );
    if (!links.size) return null;
    const storage = await options.storage(view.release.releaseId);
    if (!storage) return 'withheld';
    const union: BoundRecordTree = {
      treeId: '',
      label: '',
      links: [...links.values()],
    };
    const types = new Map(
      treeTypes(storage, union).map((type) => [type.entityId, type]),
    );
    // The record says whose it is, not its page: that of a shared record can
    // hand on the company somebody works in.
    const company =
      types.get(ask.entityId)!.company === null ? null : ask.company;
    const treesOf = (relationId: string) =>
      trees
        .filter((tree) =>
          tree.links.some((one) => one.relationId === relationId),
        )
        .map(({ label }) => label);

    const reads = new Map<string, Promise<boolean>>();
    /** The type's own read, and whether this person has it in that company. */
    const readOf = async (entityId: string, of: string | null) => {
      const queryId = pinnedRecordReadQuery(view, entityId)?.queryId;
      if (!queryId) return undefined;
      const scope = registeredSemanticQueryFromPinnedView(
        view,
        queryId,
      )?.legalEntityScope;
      if (scope && of === null) return undefined;
      const key = `${entityId} ${scope ? of! : ''}`;
      if (!reads.has(key))
        reads.set(
          key,
          queryGateway
            .previewEligibility(view, queryId, scope ? of : null)
            .then((answer) => answer === 'eligible'),
        );
      return (await reads.get(key)!) ? { queryId, scope } : undefined;
    };
    const readAs = async (
      entityId: string,
      recordId: string,
      of: string | null,
    ): Promise<SemanticRecordDto | undefined> => {
      const read = await readOf(entityId, of);
      if (!read) return undefined;
      const { queryId, scope } = read;
      const result = await queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: {
          recordId,
          includeArchived: true,
          ...(scope && {
            [scope.operand.parameterId]:
              scope.cardinality === 'exactlyOne' ? of! : [of!],
          }),
        },
      });
      const row = result.records[0];
      return result.outcome === 'exact' && row?.recordId === recordId
        ? row
        : undefined;
    };
    /** The links of a type this person is shown: somebody who reads it by a
     * tick alone is not shown those the company added. */
    const shownLinks = new Map<string, Promise<ReadonlySet<string> | null>>();
    const linkShown = async (entityId: string, relationId: string) => {
      if (!shownLinks.has(entityId)) {
        const queryId = pinnedRecordReadQuery(view, entityId)?.queryId;
        shownLinks.set(
          entityId,
          queryId === undefined
            ? Promise.resolve(new Set<string>())
            : queryGateway
                .previewSharedRecord(view, queryId)
                .then((shared) =>
                  shared ? sharedRecordRelationIds(entityId) : null,
                ),
        );
      }
      const shown = await shownLinks.get(entityId)!;
      return shown === null || shown.has(relationId);
    };
    const nameOf = (entityId: string, row: SemanticRecordDto) =>
      recordLabel(row, recordLabelFields(view, entityId));

    if (!(await readAs(ask.entityId, ask.recordId, company))) return 'withheld';
    const told: (typeof union.links)[number][] = [];
    for (const link of links.values())
      if (await linkShown(link.from, link.relationId)) told.push(link);
    const passed = told.length < links.size;

    const context = trustedContextForRequestRuntimeView(view);
    const scope = [context.tenantId, context.environmentId] as const;
    const module = <T>(run: (client: PoolClient) => Promise<T>) =>
      withTrustedRequestRead(
        pool,
        context,
        (client, snapshot) =>
          snapshot
            ? run(client)
            : withModuleRuntimeRole(client, () => run(client)),
        MODULE_RUNTIME_READ_ROLE,
      );
    const platform = <T>(run: (client: PoolClient) => Promise<T>) =>
      withTrustedRequestRead(pool, context, run);
    const limit = ask.all ? STAYS_AT_MOST : STAYS_ON_PAGE;

    // Whose stays are told, and as what: this record's own, or those of the
    // records that stood in it: those there now, then the last moved.
    let records: readonly StoredPlace[] = [];
    let more = false;
    let stopped = false;
    const names = new Map<StoredPlace, string>();
    if (!here) {
      const own = await module((client) =>
        storedPlaces(client, types.get(ask.entityId)!, [ask.recordId]),
      );
      records = own.filter((one) => one.company === company);
    } else if (told.length) {
      const kinds = [...new Set(told.map(({ from }) => from))];
      // Under a record that all companies share, those of each company in which
      // this person may read the type.
      const companies =
        company === null
          ? await module((client) => everyCompany(client, storage))
          : [company];
      const allowed = new Map<string, readonly string[]>();
      // Asked together: there can be many companies.
      await withManyReads(pool, async () => {
        for (const type of kinds) {
          const scoped = types.get(type)!.company !== null;
          const may = await Promise.all(
            (scoped ? companies : []).map(async (one) =>
              (await readOf(type, one)) ? one : null,
            ),
          );
          allowed.set(
            type,
            may.flatMap((one) => one ?? []),
          );
        }
      });
      const once = await platform(async (client) => {
        const { rows } = await client.query<{ type: string; id: string }>(
          `SELECT record_type AS type, record_id AS id
             FROM north_star_internal.records_once_linked($1, $2, $3, $4)`,
          [
            ask.recordId,
            kinds,
            told.map(({ relationId }) => auditFieldId(relationId)),
            MOVED_ASKED,
          ],
        );
        return rows;
      });
      const candidates = await module(async (client) => {
        // What stands there now comes first, however long ago it came, also
        // where no document says so; then what moved last.
        const standing = new Map<string, { type: string; id: string }>();
        for (const type of kinds) {
          const of = types.get(type)!;
          for (const id of await standingNow(
            client,
            of,
            of.links
              .filter(({ relationId }) =>
                told.some((one) => one.relationId === relationId),
              )
              .map(({ column }) => column),
            ask.recordId,
            allowed.get(type)!,
          ))
            standing.set(`${type} ${id}`, { type, id });
        }
        const key = (one: { type: string; id: string }) =>
          `${one.type} ${one.id}`;
        const asked = [
          ...new Map(
            [
              ...once.filter((one) => standing.has(key(one))),
              ...standing.values(),
              ...once,
            ].map((one) => [key(one), one]),
          ).values(),
        ];
        const stored = new Map<string, StoredPlace[]>();
        for (const type of kinds)
          for (const one of await storedPlaces(
            client,
            types.get(type)!,
            asked.filter((asks) => asks.type === type).map(({ id }) => id),
          )) {
            const at = `${type} ${one.recordId}`;
            stored.set(at, [...(stored.get(at) ?? []), one]);
          }
        const theirs = asked
          .flatMap((one) => stored.get(key(one)) ?? [])
          .filter(
            ({ type, company }) =>
              company === null || allowed.get(type.entityId)!.includes(company),
          );
        stopped = theirs.length > STAYS_LOOKED_AT || once.length >= MOVED_ASKED;
        return theirs.slice(0, STAYS_LOOKED_AT);
      });
      const seen: StoredPlace[] = [];
      for (let at = 0; at < candidates.length && seen.length <= limit; at += 24)
        for (const [one, row] of await inBatches(
          candidates.slice(at, at + 24),
          async (one) =>
            [
              one,
              await readAs(one.type.entityId, one.recordId, one.company),
            ] as const,
        ))
          if (row) {
            seen.push(one);
            names.set(one, nameOf(one.type.entityId, row));
          }
      more = seen.length > limit;
      // Whoever has read enough is not told that the looking ended.
      stopped &&= !more;
      records = seen.slice(0, limit);
    }

    const { steps, zone } = await platform(async (client) => ({
      steps: records.length
        ? await linkSteps(
            client,
            records,
            told.map(({ relationId }) => auditFieldId(relationId)),
            scope,
          )
        : [],
      zone:
        ask.company === null
          ? 'UTC'
          : (await companyAccountHorizon(client, ask.company)).zone,
    }));
    const stays = records
      .flatMap((one) => {
        const own = steps.filter((step) => stepIsOf(step, one));
        return told
          .filter(({ from }) => from === one.type.entityId)
          .flatMap((link) => {
            const at = one.type.links.findIndex(
              ({ relationId }) => relationId === link.relationId,
            );
            return staysOf(
              own.filter((step) => step.link === auditFieldId(link.relationId)),
              one.above[at] ?? null,
            )
              .filter(({ place }) => !here || place === ask.recordId)
              .map((stay) => ({ ...stay, one, link }));
          });
      })
      .sort(newestStayFirst);
    const shown = stays.slice(0, limit);
    if (!here) {
      // Where it stood, by the names this person may read now.
      const places = new Map(
        shown.map(({ place, link }) => [
          `${link.to} ${place}`,
          { place, link },
        ]),
      );
      const found = new Map(
        await inBatches([...places], async ([key, { place, link }]) => {
          const row = await readAs(link.to, place, company);
          return [key, row ? nameOf(link.to, row) : null] as const;
        }),
      );
      return {
        stays: shown.map(({ place, from, until, link }): ToldStay => ({
          place,
          from,
          until,
          entityId: link.to,
          trees: treesOf(link.relationId),
          name: found.get(`${link.to} ${place}`) ?? null,
        })),
        older: stays.length > limit,
        stopped,
        passed,
        zone,
      };
    }
    return {
      stays: shown.map(({ from, until, one, link }): ToldStay => ({
        place: one.recordId,
        from,
        until,
        entityId: link.from,
        trees: treesOf(link.relationId),
        name: names.get(one)!,
      })),
      older: more || stays.length > limit,
      stopped,
      passed,
      zone,
    };
  };
}

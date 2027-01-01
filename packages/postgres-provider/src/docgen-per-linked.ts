import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  DOCGEN_PER_LINKED_CAP,
  DOCGEN_PER_LINKED_READ_CAP,
  type DocumentGenerationDeclaration,
} from '../../canonical-model/src/document-generation.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { cancelledStagesOf } from '../../runtime/src/bill-stages.js';
import { sourceStateFieldId } from './docgen-bill.js';
import { stateLabelFromId } from '../../runtime/src/approval-card.js';
import { firstStageOf } from './first-stage.js';
import { fieldLabel, linkLabel, optionLabel } from './page-labels.js';
import { typeLabel } from './pick-list-read.js';
import {
  fulfillmentTable,
  quoteFulfillmentIdentifier as identifier,
} from './fulfillment.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';

/**
 * MANY-MAKERS-1: one press makes one record for every record that names the
 * pressed one, is in a chosen stage and has none yet (`perLinked`). This file
 * says which those are; the Raise engine (docgen-capability-executor.ts) makes
 * them through the new type's own create, all in one transaction.
 *
 * A linked record has one when a live record of the new type links back to it,
 * whoever made that, or when the once-store says so. One the person may not
 * read, or of another company, is counted and never named, and nothing is
 * made for it.
 */
type Entity = StorageTargetPayloadV1['entities'][number];
export const LINKED_STALE =
  'Something changed on one of the linked records. Look at them again and press once more; nothing was made.';

export interface LinkedMaking {
  readonly entity: Entity;
  readonly created: Entity;
  readonly link: string;
  readonly backLink: string;
  readonly state: string;
  readonly stateIds: readonly string[];
  /** SECTIONS-ONE-BILL-1: the new type's cancelled ends (`overStates`). */
  readonly over: OverStates;
}

const stateColumn = (
  view: Pick<RequestRuntimeView, 'projections'>,
  entity: Entity,
): string | undefined => {
  const field = sourceStateFieldId(
    view.projections.operation.payload,
    entity.entityId,
  );
  const name =
    entity.columns.find((c) => c.canonicalFieldId === field)?.physicalName ??
    entity.derivedStateFields.find((d) => d.fieldId === field)?.physicalName;
  return name && identifier(name);
};

/**
 * SECTIONS-ONE-BILL-1: a raised record that was cancelled no longer stands for
 * what it was raised from: another one can be made. The stages are the ones the
 * owner marked as cancelled (`isCalledOff`), never the one it starts in;
 * the database asks the same of the live release before it lets a row go
 * (0308), so a stage that is only called "Cancelled" frees nothing.
 */
export interface OverStates {
  readonly column: string | undefined;
  readonly stateIds: readonly string[];
}
export const overStates = (
  view: Pick<RequestRuntimeView, 'projections'>,
  entity: Entity,
): OverStates => ({
  column: stateColumn(view, entity),
  stateIds: cancelledStagesOf(
    view,
    entity.entityId,
    firstStageOf(
      entity,
      sourceStateFieldId(view.projections.operation.payload, entity.entityId),
    ),
  ),
});
/** SQL: the record of `alias` still stands. `stateIds` go in as `param`. */
export const standsSql = (over: OverStates, alias: string, param: string) =>
  `${alias}.archived_at IS NULL AND ${over.column ? `coalesce(${alias}.${over.column}::text, '')` : `''`} <> ALL(${param}::text[])`;

/** LINES-MOVE-1: lines that left it stand on another live record. What it was
 * made from has them still, so it makes no room for a second one. */
const leftLinesSql = (alias: string, entity: string) =>
  `EXISTS (SELECT FROM north_star_internal.lines_stand_elsewhere(${entity}::text, ARRAY[${alias}.record_id]))`;

/** The tables and columns one such button reads; undefined for any other. */
export function linkedMaking(
  storage: StorageTargetPayloadV1,
  view: Pick<RequestRuntimeView, 'projections'>,
  { target }: DocumentGenerationDeclaration,
  unbound: () => Error,
): LinkedMaking | undefined {
  if (target.kind !== 'create' || !target.perLinked) return undefined;
  const { relationId, stateIds } = target.perLinked;
  const relation = (id: string | undefined) => {
    const found = storage.relations.find((r) => r.relationId === id);
    if (!found) throw unbound();
    return found;
  };
  const entityOf = (entityId: string) => {
    const found = storage.entities.find((e) => e.entityId === entityId);
    if (!found?.legalEntity) throw unbound();
    return found;
  };
  const link = relation(relationId);
  const entity = entityOf(link.sourceEntityId);
  const state = stateColumn(view, entity);
  if (!state) throw unbound();
  const created = entityOf(target.entityId);
  return {
    entity,
    created,
    over: overStates(view, created),
    link: identifier(link.relationColumn.physicalName),
    backLink: identifier(
      relation(target.backLinkRelationId).relationColumn.physicalName,
    ),
    state,
    stateIds,
  };
}

/** Those of these raised records that still stand. */
export async function standingOf(
  client: PoolClient,
  created: Entity,
  over: OverStates,
  at: readonly [tenant: string, environment: string],
  ids: readonly string[],
): Promise<ReadonlySet<string>> {
  if (!ids.length) return new Set();
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{ id: string }>(
      `SELECT c.record_id::text AS id FROM ${fulfillmentTable(created)} c
        WHERE c.tenant_id=$1 AND c.environment_id=$2
          AND c.record_id = ANY($3::uuid[])
          AND (${standsSql(over, 'c', '$4')} OR ${leftLinesSql('c', '$5')})`,
      [...at, [...ids], [...over.stateIds], created.entityId],
    ),
  );
  return new Set(rows.map(({ id }) => id));
}

/** One row of the once-store (0274): what a raised record answers for. */
export interface RaisedFrom {
  readonly legalEntityId: string;
  readonly sourceEntityId: string;
  readonly sourceRecordId: string;
  readonly sourceLineId: string | null;
  readonly targetEntityId: string;
  readonly operationId: string;
  /** A copied line table, '' for none, '*' for the whole record. */
  readonly sourceTable: string;
}

/** Kept under the linked record, for every button that makes this type. */
export const linkedStoreRow = (
  company: string,
  { entity }: LinkedMaking,
  targetEntityId: string,
  { operationId }: DocumentGenerationDeclaration,
  recordId: string,
): RaisedFrom => ({
  legalEntityId: company,
  sourceEntityId: entity.entityId,
  sourceRecordId: recordId,
  sourceLineId: null,
  targetEntityId,
  operationId,
  sourceTable: '*',
});

/** Stands for the record a press is about to make. */
const NOT_MADE_YET = '00000000-0000-0000-0000-000000000000';

/**
 * The raised records that would be repeated by raising from each of `asked`
 * (`at`, its place there), by the store's own rule; archived ones too.
 */
export async function raisedAgainst(
  client: PoolClient,
  asked: readonly RaisedFrom[],
): Promise<readonly { readonly at: number; readonly target: string }[]> {
  return (
    await client.query<{ at: number; target: string }>(
      `SELECT (a.at - 1)::int AS at, s.target_record_id::text AS target
         FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY a(raised, at)
        CROSS JOIN LATERAL platform.docgen_raised_against(a.raised) s`,
      [
        JSON.stringify(
          asked.map((row) => ({ ...row, targetRecordId: NOT_MADE_YET })),
        ),
      ],
    )
  ).rows;
}

export interface LinkedRow {
  readonly id: string;
  readonly revision: string;
  /** Of the pressed record's company. */
  readonly own: boolean;
  /** The stage it is in. */
  readonly state?: string | null;
  readonly values: (string | null)[];
}

/**
 * The linked records in a chosen stage that no live record links back to, at
 * most one more than a press looks through; `only`, these ones whatever their
 * stage (a press sent again). Runs under the module role.
 */
export async function linkedRows(
  client: PoolClient,
  making: LinkedMaking,
  at: readonly [tenant: string, environment: string],
  sourceId: string,
  company: string,
  cells: readonly string[],
  only?: readonly string[],
): Promise<readonly LinkedRow[]> {
  const { entity, created, link, backLink, state, stateIds, over } = making;
  return (
    await client.query<LinkedRow>(
      `SELECT l.record_id::text AS id, l.revision::text AS revision,
              l.${identifier(entity.legalEntity!.column)} = $4::uuid AS own,
              l.${state}::text AS state,
              ARRAY[${cells.map((c) => `${c}::text`).join(',') || 'NULL'}]::text[] AS values
         FROM ${fulfillmentTable(entity)} l
        WHERE l.tenant_id=$1 AND l.environment_id=$2
          AND ${
            only
              ? '$3::uuid IS NOT NULL AND l.record_id = ANY($5::uuid[]) AND $6::text[] IS NOT NULL AND $7::text IS NOT NULL'
              : `l.${link}=$3::uuid AND l.archived_at IS NULL AND l.${state}::text = ANY($5::text[])
          AND NOT EXISTS (SELECT FROM ${fulfillmentTable(created)} c
            WHERE (c.tenant_id, c.environment_id) = (l.tenant_id, l.environment_id)
              AND c.${backLink} = l.record_id
              AND (${standsSql(over, 'c', '$6')} OR ${leftLinesSql('c', '$7')}))`
          }
        ORDER BY l.record_id LIMIT ${String(DOCGEN_PER_LINKED_READ_CAP + 1)}`,
      [
        ...at,
        sourceId,
        company,
        [...(only ?? stateIds)],
        [...over.stateIds],
        created.entityId,
      ],
    )
  ).rows;
}

/** Holds the planned records as they were read; false when one moved on. */
export async function holdLinkedRows(
  client: PoolClient,
  making: LinkedMaking,
  at: readonly [tenant: string, environment: string],
  sourceId: string,
  company: string,
  planned: readonly Pick<LinkedRow, 'id' | 'revision'>[],
): Promise<boolean> {
  await client.query(
    `SELECT 1 FROM ${fulfillmentTable(making.entity)}
      WHERE tenant_id=$1 AND environment_id=$2 AND record_id = ANY($3::uuid[])
      ORDER BY record_id FOR SHARE`,
    [...at, planned.map(({ id }) => id)],
  );
  // Read again under the locks: one that left its stage, was changed or was
  // given its record by hand meanwhile is not there as it was.
  const now = new Map(
    (await linkedRows(client, making, at, sourceId, company, [])).map(
      (row) => [row.id, row] as const,
    ),
  );
  return planned.every(({ id, revision }) => {
    const row = now.get(id);
    return row?.own === true && row.revision === revision;
  });
}

export interface LeftOut {
  readonly label: string;
  readonly why: string;
}
export interface LinkedPlan<Row> {
  readonly planned: readonly (Row & { readonly label: string })[];
  /** How many more this person may not see; nothing is made for them. */
  readonly unseen: number;
  /** By name, with the reason (SECTIONS-ONE-BILL-1, `withCopies`). */
  readonly leftOut: readonly LeftOut[];
}

/** What the person may see of them, by name; or why nothing is made. */
export async function planLinked<
  Row extends LinkedRow & { readonly leftOut?: string | undefined },
>(
  queries: SemanticQueryGateway,
  view: RequestRuntimeView,
  button: string,
  entityId: string,
  company: string,
  rows: readonly Row[],
  /** What was looked for, for whoever finds nothing. */
  sought: { readonly made: string; readonly stateIds: readonly string[] },
): Promise<LinkedPlan<Row> | { readonly refusal: string }> {
  const looked = () => {
    const stages = sought.stateIds.map(
      (id) => optionLabel(view, id) ?? stateLabelFromId(id, entityId),
    );
    return `It looks for each “${typeLabel(view, entityId)}” linked to this record that is ${stages.length > 1 ? `${stages.slice(0, -1).join(', ')} or ` : ''}${stages.at(-1) ?? 'in a chosen stage'} and has no “${typeLabel(view, sought.made)}” yet.`;
  };
  if (!rows.length)
    return {
      refusal: `${button}: there is nothing to make. ${looked()} There is none here.`,
    };
  const own = rows.filter((row) => row.own);
  // A name the person may not read is the same answer as no record at all.
  const labels = await readRecordLabels(
    queries,
    view,
    entityId,
    own.map(({ id }) => id),
    company,
  );
  const seen = own
    .map((row) => ({ ...row, label: labels.get(row.id) ?? UNOPENABLE_RECORD }))
    .filter(({ label }) => label !== UNOPENABLE_RECORD)
    .sort((a, b) => a.label.localeCompare(b.label) || (a.id < b.id ? -1 : 1));
  const planned = seen.filter((row) => row.leftOut === undefined);
  const leftOut = seen.flatMap(({ label, leftOut: why }) =>
    why === undefined ? [] : [{ label, why }],
  );
  // Nothing would be made for an empty one, so nobody else sees more of it.
  const ids = new Set(seen.map(({ id }) => id));
  const unseen = rows.filter(
    (row) => !ids.has(row.id) && !(row.own && row.leftOut !== undefined),
  ).length;
  // Left out like the others, and not by name: that some are is all that is told.
  const hidden = rows.some(
    (row) => row.own && row.leftOut !== undefined && !ids.has(row.id),
  );
  if (!planned.length && !unseen)
    return {
      refusal: [
        `${button}: there is nothing to make.`,
        ...(leftOut.length ? leftOutWords(leftOut) : [looked()]),
        ...(hidden
          ? [
              `${leftOut.length ? 'There are also some' : 'There are some'} that you may not see, and nothing can be made for those now. Ask somebody who may see them.`,
            ]
          : []),
      ].join(' '),
    };
  if (!planned.length)
    return {
      refusal: `${button}: nothing was made. ${unseen === 1 ? 'There is 1 linked record' : `There are ${String(unseen)} linked records`} without one that you may not see. Ask somebody who may.${leftOut.length ? ` ${leftOutWords(leftOut).join(' ')}` : ''}`,
    };
  return planned.length > DOCGEN_PER_LINKED_CAP
    ? tooMany(button, String(planned.length))
    : { planned, unseen, leftOut };
}

/** Asked of what was READ: a longer list would leave some out unsaid. */
export const readTooMany = (
  button: string,
  rows: readonly unknown[],
): string | undefined =>
  rows.length > DOCGEN_PER_LINKED_READ_CAP
    ? tooMany(button, `More than ${String(DOCGEN_PER_LINKED_READ_CAP)}`).refusal
    : undefined;

const tooMany = (button: string, count: string) => ({
  refusal: `${button}: ${count} linked records have none yet, and one press makes at most ${String(DOCGEN_PER_LINKED_CAP)}. Nothing was made. Make some of them one by one first, or move some to another stage.`,
});

/** Beside the review and the result, whenever somebody else would see more. */
export const unseenWords = (unseen: number): readonly string[] =>
  unseen
    ? [
        `${String(unseen)} more you may not see: nothing is made for ${unseen === 1 ? 'it' : 'them'}.`,
      ]
    : [];

/** WORDS-PLAIN: which box of the record is empty that its new line needs. */
export function emptyForLine(
  view: Pick<RequestRuntimeView, 'projections'>,
  button: string,
  entityId: string,
  ownLine: {
    readonly map: readonly { readonly from: string }[];
    readonly unit?: { readonly itemRelationId: string } | undefined;
  },
  lines: readonly {
    readonly cells: readonly (readonly [string, string | null])[];
  }[],
): string {
  const nameOf = (id: string) =>
    `“${/:relation\./u.test(id) ? linkLabel(view, entityId, id) : (fieldLabel(view, id) ?? stateLabelFromId(id.replace(/:field\./u, ':state.'), entityId))}”`;
  const from = [
    ...ownLine.map.map((pair) => nameOf(pair.from)),
    // The unit is the item's own: with an item there, the item lacks it.
    ...(ownLine.unit
      ? [`the unit of ${nameOf(ownLine.unit.itemRelationId)}`]
      : []),
  ];
  const empty = new Set(
    lines.flatMap(({ cells }) =>
      cells.flatMap(([, cell], at) => (cell === null ? [from[at]!] : [])),
    ),
  );
  // An item that is missing has no unit either: the item is what to fill in.
  if (
    ownLine.unit &&
    empty.has(nameOf(ownLine.unit.itemRelationId)) &&
    empty.size > 1
  )
    empty.delete(from.at(-1)!);
  const names = [...empty];
  const all =
    names.length > 1
      ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)!} are`
      : `${names[0]!} is`;
  return `${button}: ${all} empty on this record, and the line that it makes is filled from ${names.length > 1 ? 'them' : 'it'}. Nothing was made. Fill ${names.length > 1 ? 'them' : 'it'} in first, then press again.`;
}

const NAMED = 10;
/** SECTIONS-ONE-BILL-1: beside the review and the result, by reason. */
export const leftOutWords = (all: readonly LeftOut[]): readonly string[] =>
  [...new Set(all.map(({ why }) => why))].map((why) => {
    const names = all.filter((one) => one.why === why).map((x) => x.label);
    return `Nothing is made for ${names.slice(0, NAMED).join(', ')}${names.length > NAMED ? ` and ${String(names.length - NAMED)} more` : ''}: ${why}.`;
  });
/** Own buttons whose lines go into another table than the first one's. */
export const notCopiedWords = (
  buttons: readonly string[],
): readonly string[] =>
  buttons.length
    ? [
        `This press does not copy what ${buttons.map((one) => `“${one}”`).join(' and ')} would.`,
      ]
    : [];

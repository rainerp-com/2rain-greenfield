/**
 * PAY-FILE-1: who changed a field of a record in the last so many days, and
 * when, from the change documents every accepted change has left. The value is
 * never read out: whoever may not read the field is told the same.
 *
 * One reader for all: a move that waits or warns, the Issue of a document of the
 * books, and whatever else has to know (`changedLately`). It takes no lock.
 */
import type { PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  MOVE_CONDITION_SENTENCES,
  type CompiledMoveCondition,
  type IssueConditions,
} from '../../canonical-model/src/move-condition.js';
import { zoned } from '../../runtime/src/refusal-sentences.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { auditFieldId } from './module-runtime-interpreter.js';
import {
  hidden,
  q,
  tells,
  type Asked,
  type FactAnswer,
  type Storage,
} from './record-facts.js';
import { asRuntime } from './record-holds.js';
import { doneByPrograms } from './standing-yes-told.js';

type Unchanged = Extract<CompiledMoveCondition, { kind: 'unchangedFor' }>;

export interface LateChange {
  /** The moment, in the company's own zone. */
  readonly at: string;
  /** In words: a name only where the person may be told one. */
  readonly by: string;
}
export interface LateChanges {
  /** The newest first, at most three. */
  readonly changes: readonly LateChange[];
  readonly more: number;
}
const NAMED = 3;

/** Null when nobody changed it in these days. A record that was made with the
 * value has not been changed; a first value on one that was there has. */
export async function changedLately(
  client: PoolClient,
  asked: {
    readonly entityId: string;
    readonly recordId: string;
    readonly fieldId: string;
    readonly days: number;
    /** The right to read that record type, in which names are told. */
    readonly permissionId: string;
    readonly company: string | null;
  },
): Promise<LateChanges | null> {
  return asRuntime(client, async () => {
    const { rows } = await client.query<{
      id: string;
      at: Date;
      person: string | null;
      agent: boolean;
      many: number;
    }>(
      `SELECT d.change_document_id::text AS id, d.recorded_at AS at,
              coalesce(d.initiating_human_id, CASE WHEN d.execution_principal_kind = 'HUMAN'
                THEN d.execution_principal_id END)::text AS person,
              d.execution_principal_kind = 'AGENT' AS agent, count(*) OVER ()::int AS many
         FROM platform.trust_business_change_documents d
        WHERE d.tenant_id = current_setting('north_star.tenant_id')::uuid
          AND d.environment_id = current_setting('north_star.environment_id')::uuid
          AND d.record_type = $1 AND d.record_id = $2
          AND d.recorded_at > clock_timestamp() - make_interval(days => $4)
          AND EXISTS (SELECT FROM jsonb_array_elements(d.changes) c
                       WHERE c->>'fieldId' = $3
                         AND (c->'oldState' IS DISTINCT FROM c->'newState'
                              OR c->'newState'->>'representation' = 'REDACTED'))
          AND NOT EXISTS (SELECT FROM jsonb_array_elements(d.changes) c
                           WHERE c->>'fieldId' = 'recordLifecycle')
        ORDER BY d.stored_order DESC LIMIT ${String(NAMED)}`,
      [asked.entityId, asked.recordId, auditFieldId(asked.fieldId), asked.days],
    );
    if (!rows.length) return null;
    const { rows: people } = await client.query<{
      document: string;
      person: string | null;
      name: string | null;
      works_for: string | null;
    }>(
      `SELECT document_id::text AS document, principal_id::text AS person, name, works_for::text
         FROM platform.record_change_people($1,$2,$3,$4)`,
      [
        asked.permissionId,
        asked.entityId,
        asked.company,
        rows.map(({ id }) => id),
      ],
    );
    // Before the person whose rights a program used: they did not do it.
    const programs = await doneByPrograms(
      client,
      rows.map(({ id }) => id),
    );
    const zone =
      asked.company === null
        ? null
        : ((
            await client.query<{ zone: string }>(
              'SELECT time_zone AS zone FROM platform.business_calendar_read($1)',
              [asked.company],
            )
          ).rows[0]?.zone ?? null);
    const who = ({ id, person, agent }: (typeof rows)[number]) => {
      const program = programs.get(id);
      if (program) return program;
      if (person === null) return 'an automatic step';
      const told = people.find(
        (one) => one.document === id && one.person === person,
      );
      if (told?.name)
        return `${told.name}${agent ? ' with the assistant' : ''}`;
      return told?.works_for
        ? 'somebody of another company'
        : 'somebody whose name you may not see';
    };
    return {
      changes: rows.map((one) => ({
        at: `${zoned(one.at.toISOString(), zone)}${zone === null ? ' UTC' : ''}`,
        by: who(one),
      })),
      more: rows[0]!.many - rows.length,
    };
  });
}

/** The record the field stands on, or null where the link names none. */
async function standsOn(
  client: PoolClient,
  storage: Storage,
  entityId: string,
  recordId: string,
  { relationId }: Pick<Unchanged, 'relationId'>,
): Promise<string | null> {
  if (relationId === undefined) return recordId;
  const own = storage.entities.find((one) => one.entityId === entityId);
  const link = storage.relations.find(
    (one) => one.relationId === relationId && one.sourceEntityId === entityId,
  );
  if (!own || !link)
    throw new Error(`move condition ${relationId} has no storage`);
  const { rows } = await client.query<{ linked: string | null }>(
    `SELECT ${q(link.relationColumn.physicalName)}::text AS linked
       FROM north_star_module.${q(own.physicalTableName)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND ${q(own.recordIdentity.column)} = $1`,
    [recordId],
  );
  return rows[0]?.linked ?? null;
}

const said = (
  condition: Unchanged,
  { changes, more }: LateChanges,
  name: string | null,
) =>
  MOVE_CONDITION_SENTENCES.changed(
    condition.fieldLabel,
    condition.words,
    name,
    changes,
    more,
  );

export async function fieldChangedFact({
  client,
  storage,
  given,
  condition,
  names,
}: Asked<Unchanged>): Promise<FactAnswer | null> {
  const on = await standsOn(
    client,
    storage,
    given.entityId,
    given.recordId,
    condition,
  );
  const found =
    on &&
    (await changedLately(client, {
      ...condition,
      recordId: on,
      company: given.company,
    }));
  if (!on || !found) return null;
  const may =
    names.mayRead(condition.readQueryId) &&
    (await names.isTheirs(condition.entityId, on));
  const title = may ? await names.title(condition.entityId, on) : null;
  return title === null
    ? hidden(said(condition, found, null))
    : tells(
        said(condition, found, title),
        condition.entityId,
        found.changes.length + found.more,
        [{ recordId: on, title, stateId: null }],
      );
}

/** What stands on the act that issues a document of this type, whichever act
 * does it: some issue it together with its use. */
export const issueConditionsIn = (
  view: Pick<RequestRuntimeView, 'projections'>,
  entityId: string,
): IssueConditions | undefined =>
  parsePinnedOperationCatalog(view.projections.operation.payload).flatMap(
    (operation) =>
      'issueConditions' in operation &&
      operation.issueConditions?.entityId === entityId
        ? [operation.issueConditions]
        : [],
  )[0];

/** One unmet condition of an Issue; the caller names the record, on a
 * connection of its own and with the person's own read. */
export interface UnmetOnIssue {
  readonly stops: boolean;
  readonly entityId: string;
  readonly recordId: string;
  readonly say: (name: string | null) => string;
}
/** Read as the module's own role. */
export async function unmetOnIssue(
  client: PoolClient,
  storage: Storage | StorageTargetPayloadV1,
  { entityId, conditions }: IssueConditions,
  recordId: string,
  company: string,
): Promise<readonly UnmetOnIssue[]> {
  const unmet: UnmetOnIssue[] = [];
  for (const condition of conditions) {
    // The catalogue lets nothing else stand here (`STANDS_ON_ISSUE`).
    if (condition.kind !== 'unchangedFor')
      throw new Error(
        `${condition.kind} cannot be asked when a document is issued`,
      );
    const on = await standsOn(
      client,
      storage as Storage,
      entityId,
      recordId,
      condition,
    );
    const found =
      on &&
      (await changedLately(client, { ...condition, recordId: on, company }));
    if (on && found)
      unmet.push({
        stops: condition.otherwise === 'refuse',
        entityId: condition.entityId,
        recordId: on,
        say: (name) => said(condition, found, name),
      });
  }
  return unmet;
}

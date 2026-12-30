/**
 * DOOR-2: what apps did by themselves, as rows for the owner, and the ordinary
 * Undo beside each. It is the person who undoes: with their own right, through
 * the actions of the type, so it stands in the history as theirs. A change that
 * somebody worked on since is left as it is.
 */
import type { Pool } from 'pg';

import { DID, MOST_DID } from '../../canonical-model/src/program-source.js';
import { uncheckedWords } from '../../canonical-model/src/program-source-ids.js';
import { personFacingRefusal } from '../../runtime/src/refusal-sentences.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { designWords } from './design-words.js';
import type { EngineReadAt, EngineRelation } from './engine-source-reads.js';
import {
  auditFieldId,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { readRecordLabels } from './record-labels.js';
import { withTrustedRequestRead } from './request-context.js';
import type {
  FormReceipts,
  StepDone,
  StepEngine,
  StepPart,
  StepRefused,
  StepThing,
} from './step-engines.js';
import { stepRecord } from './step-record.js';

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;

interface Did {
  readonly act_id: string;
  readonly name: string;
  readonly done_at: Date;
  readonly operation: string;
  readonly makes: boolean;
  readonly record_type: string;
  readonly record_id: string;
  readonly changes: readonly {
    readonly fieldId: string;
    readonly oldState: { readonly value?: ImmutableJsonValue };
    readonly newState: { readonly value?: ImmutableJsonValue };
  }[];
}
interface Named {
  readonly entities: readonly {
    readonly entityId: string;
    readonly label: string;
  }[];
  readonly fields: readonly {
    readonly fieldId: string;
    readonly label: string;
    readonly fieldType?: {
      readonly options?: readonly {
        readonly optionId: string;
        readonly label: string;
      }[];
    };
  }[];
  readonly operations: readonly {
    readonly operationId: string;
    readonly permission: { readonly targetId: string };
  }[];
  readonly permissions: readonly {
    readonly permissionId: string;
    readonly label: string;
  }[];
}
const DID_SQL =
  'SELECT act_id::text, name, done_at, operation, makes, record_type, record_id, changes FROM north_star_internal.program_did_read($1, $2::uuid[], NULL, 1)';

/** The lines of a change that name a field of the record. */
const fieldsOf = <F extends { readonly fieldId: string }>(
  { changes }: Did,
  fields: readonly F[],
) => {
  const byName = new Map(fields.map((one) => [auditFieldId(one.fieldId), one]));
  return changes.flatMap((change) => {
    const field = byName.get(change.fieldId);
    return field ? [{ field, change }] : [];
  });
};

/** One row for each change, in the words of the company as they are now: the
 * newest of the days that the list asks for. The database cuts, so the list opens
 * however many there are, and says how many it leaves out. */
export async function didRelation(
  at: EngineReadAt,
  rowIds: readonly string[] | null,
): Promise<EngineRelation> {
  const company = at.companies[0]!.company;
  const since = rowIds ? null : (at.period?.from ?? null);
  const { rows: found } = await at.client.query<{
    design: Named;
    every: string;
  }>(
    'SELECT north_star_internal.program_kit_design($1) AS design, north_star_internal.program_did_count($1, $2::date)::text AS every',
    [company, since],
  );
  const { design, every } = found[0]!;
  const labels = new Map(
    design.permissions.map((one) => [one.permissionId, one.label]),
  );
  const words = {
    types: Object.fromEntries(
      design.entities.map((one) => [one.entityId, one.label]),
    ),
    acts: Object.fromEntries(
      design.operations.map(({ operationId, permission }) => [
        operationId,
        labels.get(permission.targetId),
      ]),
    ),
    fields: Object.fromEntries(
      design.fields.map(({ fieldId, label, fieldType }) => [
        auditFieldId(fieldId),
        {
          label,
          options: Object.fromEntries(
            (fieldType?.options ?? []).map((one) => [one.optionId, one.label]),
          ),
        },
      ]),
    ),
  };
  const older = rowIds ? 0 : Number(every) - MOST_DID;
  return {
    kind: 'statement',
    text: `SELECT d.act_id::text AS row_id, d.name AS app, d.done_at, d.record_type || ' ' || d.record_id AS record,
        coalesce($5::jsonb #>> ARRAY['acts', d.operation], CASE WHEN d.makes THEN 'Make ' ELSE 'Change ' END || t.type) AS act,
        t.type || coalesce(' (' || left(w.first, 80) || ')', '') AS title, coalesce(w.said, 'Nothing in words.') AS what
      FROM north_star_internal.program_did_read($1::uuid, $2::uuid[], $3::date, $4::int) d
      CROSS JOIN LATERAL (SELECT coalesce($5::jsonb #>> ARRAY['types', d.record_type], d.record_type) AS type) t
      CROSS JOIN LATERAL (SELECT string_agg(one.said, '; ' ORDER BY one.n) AS said, (array_agg(one.said ORDER BY one.n))[1] AS first
        FROM (SELECT c.n, f.field->>'label' || ': ' || CASE WHEN v.value = '' THEN 'empty' WHEN v.kind = 'boolean' THEN CASE v.value WHEN 'true' THEN 'Yes' ELSE 'No' END
              ELSE coalesce(f.field #>> ARRAY['options', v.value], v.value) END AS said
            FROM jsonb_array_elements(d.changes) WITH ORDINALITY c(change, n)
            CROSS JOIN LATERAL (SELECT $5::jsonb #> ARRAY['fields', c.change->>'fieldId'] AS field) f
            CROSS JOIN LATERAL (SELECT coalesce(c.change #>> '{newState,value}', '') AS value, jsonb_typeof(c.change #> '{newState,value}') AS kind) v
           WHERE f.field IS NOT NULL AND NOT (d.makes AND v.value = '')) one) w`,
    values: [
      company,
      rowIds?.filter((id) => UUID.test(id)) ?? null,
      since,
      MOST_DID,
      JSON.stringify(words),
    ],
    columns: {
      done_at: DID.when,
      app: DID.app,
      act: DID.act,
      record: DID.record,
      title: DID.title,
      what: DID.what,
    },
    ...(older > 0 && {
      leaves: `The newest ${MOST_DID.toLocaleString('en-US')} changes stand here. ${older.toLocaleString('en-US')} older ${older === 1 ? 'one' : 'ones'} of these days ${older === 1 ? 'does' : 'do'} not.`,
    }),
  };
}

const SINCE =
  'Somebody worked on this record since. It is left as it is: change it or put it away on its own page.';
const SAME_FIELD =
  'Somebody changed the same field since. It is left as it is: change it on the page of the record.';

export function appUndoEngine({
  pool,
  operationGateway,
  mediation,
  queryGateway,
  receipts,
}: {
  readonly pool: Pool;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility'
  >;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: Pick<SemanticQueryGateway, 'invoke'>;
  readonly receipts: FormReceipts;
}): StepEngine {
  const reading = <T extends object>(
    view: RequestRuntimeView,
    text: string,
    values: readonly unknown[],
  ) =>
    withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        withModuleRuntimeRole(
          client,
          async () => (await client.query<T>(text, [...values])).rows,
        ),
    );
  /** The change, and the action that undoes it. The database answers the owner. */
  const undoing = async (
    view: RequestRuntimeView,
    { company, rowId }: StepThing,
  ) => {
    if (!company || !rowId || !UUID.test(rowId)) return null;
    const [did] = await reading<Did>(view, DID_SQL, [company, [rowId]]);
    if (!did) return null;
    const could = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).filter(
      ({ effect, lifecycle }) =>
        lifecycle === 'active' &&
        effect.kind ===
          (did.makes ? 'archiveRecordEffect' : 'updateRecordEffect') &&
        effect.entity.targetId === did.record_type,
    );
    // A change by the very act the app used: a type may have several, each with
    // fields of its own.
    const operation =
      could.find(({ operationId }) => operationId === did.operation) ??
      could[0];
    return operation ? { did, operation } : null;
  };
  const DONE = 'It is undone.';

  return Object.freeze({
    kind: 'undoAppAct' as const,
    may: async (view: RequestRuntimeView, thing: StepThing) => {
      if (thing.rowId === null) {
        const [right] = thing.company
          ? await reading<{ owner: boolean }>(
              view,
              'SELECT owner FROM north_star_internal.program_app_rights($1)',
              [thing.company],
            )
          : [];
        return right?.owner ?? false;
      }
      const found = await undoing(view, thing);
      return (
        !!found &&
        (await operationGateway.previewTaskEligibility(
          view,
          [found.operation.operationId],
          thing.company,
        )) === 'eligible'
      );
    },
    read: async (view: RequestRuntimeView, thing: StepThing) => {
      const found = await undoing(view, thing);
      if (!found) return { kind: 'refused' as const, reason: 'notFound' };
      const { did, operation } = found;
      const company = thing.company!;
      const { record_type: entityId, record_id: recordId } = did;
      const record = await stepRecord(queryGateway, view, {
        entityId,
        recordId,
        company,
        rowId: null,
      });
      if (!record)
        return {
          kind: 'nothing' as const,
          says: 'This record is put away already, or you cannot open it.',
        };
      const words = designWords(view, entityId);
      const label = (
        await readRecordLabels(
          queryGateway,
          view as never,
          entityId,
          [recordId],
          company,
        )
      ).get(recordId)!;
      const about: StepPart = {
        kind: 'facts',
        rows: [
          { label: words.own, value: { entityId, recordId, label } },
          { label: 'App', value: did.name },
          {
            label: 'When',
            value: `${did.done_at.toISOString().slice(0, 16).replace('T', ' ')} (UTC)`,
          },
        ],
      };
      const refused = (sentence: string): StepRefused => ({
        kind: 'refused',
        reason: 'changed',
        sentence,
      });
      let input: Record<string, ImmutableJsonValue>;
      let becomes: StepPart;
      if (did.makes) {
        const [unchecked] = await reading<{ made: boolean }>(
          view,
          'SELECT made FROM north_star_internal.program_unchecked($1, $2)',
          [entityId, recordId],
        );
        if (!unchecked?.made) return refused(SINCE);
        input = { recordId, expectedRevision: record.revision };
        becomes = {
          kind: 'follows',
          sentences: [
            'The record is put away. It can be restored on its page.',
          ],
        };
      } else {
        const fields = (
          'inputContract' in operation
            ? (operation.inputContract?.fields ?? [])
            : []
        ) as readonly { readonly fieldId: string }[];
        const wrote = fieldsOf(did, fields).map(({ field, change }) => ({
          fieldId: field.fieldId,
          before: change.oldState.value ?? null,
          after: change.newState.value ?? null,
          now: record.values[field.fieldId] ?? null,
        }));
        if (!wrote.length || wrote.length !== did.changes.length)
          return refused(
            'What it wrote has no field any more in your design, so it cannot be put back.',
          );
        if (wrote.every(({ before, now }) => now === before))
          return {
            kind: 'nothing' as const,
            says: 'The values from before stand there already.',
          };
        if (wrote.some(({ after, now }) => now !== after))
          return refused(SAME_FIELD);
        input = {
          recordId,
          expectedRevision: record.revision,
          patch: Object.fromEntries(
            wrote.map(({ fieldId, before }) => [fieldId, before]),
          ),
        };
        const label = (fieldId: string) =>
          fieldLabel(view, fieldId) ?? words.link(fieldId);
        becomes = {
          kind: 'changes',
          rows: wrote.map(({ fieldId, before, now }) => ({
            label: label(fieldId),
            now: words.value(fieldId, now),
            becomes: words.value(fieldId, before),
          })),
        };
      }
      const { operationId, confirmation } = operation;
      return {
        kind: 'review' as const,
        parts: [about, becomes],
        agreed: { act: did.act_id, operationId, input },
        locks: null,
        ...(confirmation === 'humanRequired' && {
          proof: () => mediation.issueOrdinaryGrant(view, operationId, input),
        }),
        run: async ({
          proof,
          requestKey,
        }: {
          readonly proof: string | null;
          readonly requestKey: string;
        }): Promise<StepDone | StepRefused> => {
          try {
            const done = await operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                confirmationGrant: proof,
                idempotencyKey: requestKey,
              },
              mediation.issueInvocation(view, 'UI', company),
            );
            return done.outcome === 'succeeded'
              ? { kind: 'done', says: [DONE] }
              : { kind: 'refused', reason: 'unavailable' };
          } catch (error) {
            const refusal = personFacingRefusal(error);
            if (!refusal) throw error;
            return refused(refusal.sentence);
          }
        },
      };
    },
    did: async (
      view: RequestRuntimeView,
      thing: StepThing,
      requestKey: string,
    ): Promise<StepDone | null> => {
      const found = await undoing(view, thing);
      return found &&
        (await receipts(view, [found.operation.operationId], requestKey))
        ? { kind: 'done', says: [DONE] }
        : null;
    },
  });
}

const fieldLabel = (view: RequestRuntimeView, fieldId: string) =>
  (
    view.projections.surface.payload as {
      readonly surfaces?: readonly {
        readonly fields?: readonly {
          readonly fieldId: string;
          readonly label?: string;
        }[];
      }[];
    }
  ).surfaces
    ?.flatMap(({ fields }) => fields ?? [])
    .find((one) => one.fieldId === fieldId)?.label;

/** DOOR-2: the sentence for the page of a record that an app made or wrote in
 * last; null for any other, and for a type of which no app can do anything. */
export const appUncheckedRead =
  (pool: Pool) =>
  async (
    view: RequestRuntimeView,
    entityId: string,
    recordId: string,
  ): Promise<string | null> => {
    if (
      !parsePinnedOperationCatalog(view.projections.operation.payload).some(
        (one) => 'alone' in one && one.alone?.entityId === entityId,
      )
    )
      return null;
    const { rows } = await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        withModuleRuntimeRole(client, () =>
          client.query<{ name: string; made: boolean }>(
            'SELECT name, made FROM north_star_internal.program_unchecked($1, $2)',
            [entityId, recordId],
          ),
        ),
    );
    return rows[0] ? uncheckedWords(rows[0]) : null;
  };

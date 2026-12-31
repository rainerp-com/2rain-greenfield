/**
 * DOOR-2: what apps did by themselves, as rows for the owner, and the ordinary
 * Undo beside each. It is the person who undoes: with their own right, through
 * the actions of the type, so it stands in the history as theirs. A change that
 * somebody worked on since is left as it is.
 */
import type { Pool } from 'pg';

import {
  A_LIST_OF_CHANGES,
  DID,
} from '../../canonical-model/src/program-source.js';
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
import { calendarOfDay } from './day-spans.js';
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
const didSql = (zone: string) =>
  `SELECT act_id::text, name, done_at, operation, makes, record_type, record_id, changes FROM north_star_internal.program_did_read($1, $2::uuid[], $3::date::timestamp AT TIME ZONE ${zone}, $5)`;

/** The lines of a change that name a field of the record. The fields are taken once,
 * however many changes there are. */
const readerOf = <F extends { readonly fieldId: string }>(
  fields: readonly F[],
) => {
  const byName = new Map(fields.map((one) => [auditFieldId(one.fieldId), one]));
  return ({ changes }: Did) =>
    changes.flatMap((change) => {
      const field = byName.get(change.fieldId);
      return field ? [{ field, change }] : [];
    });
};

/** One row for each change, in the words of the company as they are now. Of more than
 * a list holds, the newest: whoever has to take something back finds it there. */
export async function didRelation(
  at: EngineReadAt,
  rowIds: readonly string[] | null,
): Promise<EngineRelation> {
  const { company, zone, spans } = at.companies[0]!;
  // From the start of a day in the zone that held on it.
  const its = calendarOfDay('$3::date', spans, '$4::text', "'00:00'::time");
  const { rows: found } = await at.client.query<Did>(didSql(its.zone), [
    company,
    rowIds?.filter((id) => UUID.test(id)) ?? null,
    at.period?.from ?? null,
    zone,
    A_LIST_OF_CHANGES + 1,
  ]);
  const rows = found.slice(0, A_LIST_OF_CHANGES);
  if (!rows.length) return { kind: 'rows', rows: [] };
  const design = (
    await at.client.query<{ design: Named }>(
      'SELECT north_star_internal.program_kit_design($1) AS design',
      [company],
    )
  ).rows[0]!.design;
  const types = new Map(
    design.entities.map((one) => [one.entityId, one.label]),
  );
  const acts = new Map(
    design.operations.map(({ operationId, permission }) => [
      operationId,
      design.permissions.find(
        ({ permissionId }) => permissionId === permission.targetId,
      )?.label,
    ]),
  );
  const fieldsOf = readerOf(design.fields);
  return {
    kind: 'rows',
    ...(found.length > rows.length && { onlyNewest: true as const }),
    rows: rows.map((did) => {
      const wrote = fieldsOf(did).flatMap(({ field, change }) => {
        const { value } = change.newState;
        if (value === undefined || value === null || value === '')
          return did.makes ? [] : [`${field.label}: empty`];
        const said =
          field.fieldType?.options?.find(({ optionId }) => optionId === value)
            ?.label ??
          (value === true ? 'Yes' : value === false ? 'No' : String(value));
        return [`${field.label}: ${said}`];
      });
      const type = types.get(did.record_type) ?? did.record_type;
      const [first] = wrote;
      return {
        rowId: did.act_id,
        values: {
          [DID.when]: did.done_at.toISOString(),
          [DID.app]: did.name,
          [DID.act]:
            acts.get(did.operation) ??
            (did.makes ? `Make ${type}` : `Change ${type}`),
          [DID.record]: `${did.record_type} ${did.record_id}`,
          [DID.title]: `${type}${first ? ` (${first.slice(0, 80)})` : ''}`,
          [DID.what]: wrote.join('; ') || 'Nothing in words.',
        },
      };
    }),
  };
}

/** STANDING-YES-1: an owner may have signed for a button of the design. What it did
 * is no field that could be put back: how that is undone is told for each kind, by
 * the shape of the act. `on`: the record it stands on, as this person reads it. */
export const actedByButton = (
  view: RequestRuntimeView,
  did: Pick<Did, 'operation'>,
): ((on: string) => string) | null => {
  const operation = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find(({ operationId }) => operationId === did.operation) as
    | {
        readonly effect: { readonly kind: string };
        readonly documentPosting?: unknown;
        readonly lineStock?: unknown;
        readonly openItem?: { readonly bindingVersion: string };
      }
    | undefined;
  const kind = operation?.effect.kind;
  if (kind === 'transitionStateEffect')
    return () =>
      'It moved the record to another stage. Look at the page of the record for a button that moves it back.';
  if (kind !== 'registeredCapabilityEffect') return null;
  if (operation!.documentPosting)
    return (on) =>
      `It moved the goods of ${on}. Undo does not reverse this. Where your design has a return for it, that does, on the page of ${on}; otherwise correct the stock.`;
  if (operation!.lineStock)
    return (on) =>
      `It made a slip for ${on}. Nothing has left the stock by that. Throw the slip away on its own page; ${on} stays as it is.`;
  if (operation!.openItem)
    return (on) =>
      `It issued ${on}: it stands in the books and is owed. Undo does not take that back. On its own page somebody voids it or gives a credit for it.`;
  const { documentGenerations = [] } = view.projections.surface.payload as {
    readonly documentGenerations?: readonly {
      readonly operationId: string;
      readonly target: { readonly kind: string };
    }[];
  };
  return documentGenerations.find(
    ({ operationId }) => operationId === did.operation,
  )?.target.kind === 'bill'
    ? (on) =>
        `It put lines of ${on} on the draft of a bill. Undo does not take them off: remove them on the page of that draft. ${on} stays as it is.`
    : () =>
        'A button of your design made this record. Put it away on its own page.';
};
const SINCE =
  'Somebody worked on this record since. It is left as it is: change it or put it away on its own page.';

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
    const [did] = await reading<Did>(view, didSql('$4::text'), [
      company,
      [rowId],
      null,
      'UTC',
      1,
    ]);
    const operation =
      did &&
      parsePinnedOperationCatalog(view.projections.operation.payload).find(
        ({ effect, lifecycle }) =>
          lifecycle === 'active' &&
          effect.kind ===
            (did.makes ? 'archiveRecordEffect' : 'updateRecordEffect') &&
          effect.entity.targetId === did.record_type,
      );
    const byButton = did && actedByButton(view, did);
    return did && (operation || byButton)
      ? { byButton: byButton ?? null, did, operation }
      : null;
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
        // Of what a button did the owner is told how it is undone.
        (!!found.byButton ||
          (await operationGateway.previewTaskEligibility(
            view,
            [found.operation!.operationId],
            thing.company,
          )) === 'eligible')
      );
    },
    read: async (view: RequestRuntimeView, thing: StepThing) => {
      const found = await undoing(view, thing);
      if (!found) return { kind: 'refused' as const, reason: 'notFound' };
      const { byButton, did } = found;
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
      if (byButton) return refused(byButton(`“${label}”`));
      const operation = found.operation!;
      let input: Record<string, ImmutableJsonValue>;
      let becomes: StepPart;
      if (did.makes) {
        const [unchecked] = await reading<{
          made: boolean;
          untouched: boolean;
        }>(
          view,
          'SELECT made, untouched FROM north_star_internal.program_unchecked($1, $2)',
          [entityId, recordId],
        );
        if (!unchecked?.made || !unchecked.untouched) return refused(SINCE);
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
        const wrote = readerOf(fields)(did).map(({ field, change }) => ({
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
          return refused(SINCE);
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
      return found?.operation &&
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

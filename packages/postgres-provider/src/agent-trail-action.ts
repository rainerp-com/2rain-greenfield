/**
 * BOOKS-PROOF-1: an act of the assistant taken back from its row, behind the
 * step catalogue. Who presses needs the right to the step that does it, asked of
 * the ordinary gateway, which also compares the version of the record. It is a
 * press of a person like any other.
 */
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import type { AgentTrail, TrailRow } from './agent-trail.js';
import { actOf, takenBackBy, typeOfAct } from './agent-trail-words.js';
import { fieldLabel, optionLabel } from './page-labels.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import type { StepEngine, StepRefused, StepThing } from './step-engines.js';

const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});
/** The row of an act is its proof. */
const PROOF = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;
const isBag = (
  value: unknown,
): value is Readonly<Record<string, ImmutableJsonValue>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function takeActBackEngine(options: {
  readonly trail: AgentTrail;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility'
  >;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: Pick<SemanticQueryGateway, 'invoke'>;
  /** The engine of another entry, where that entry takes it back. */
  readonly engineOf: (kind: string) => StepEngine | null;
}): StepEngine {
  /** The act of the row, on a record this person may open today. */
  const actAt = async (
    view: RequestRuntimeView,
    { rowId, company }: StepThing,
  ): Promise<(TrailRow & { recordTypeId: string }) | null> => {
    if (!rowId || !company || !PROOF.test(rowId)) return null;
    const types = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).flatMap(({ operationId }) => typeOfAct(view, operationId) ?? []);
    const [row] = await options.trail.rows(view, company, {
      types: [...new Set(types)],
      proofIds: [rowId],
      most: 1,
    });
    const recordTypeId =
      row?.kind === 'act'
        ? (row.recordTypeId ?? typeOfAct(view, row.operationId!))
        : null;
    return row && recordTypeId ? { ...row, recordTypeId } : null;
  };
  const labelOf = async (
    view: RequestRuntimeView,
    row: TrailRow & { recordTypeId: string },
    company: string,
  ) =>
    row.recordId === null
      ? null
      : ((
          await readRecordLabels(
            options.queryGateway,
            view as never,
            row.recordTypeId,
            [row.recordId],
            company,
            true,
          )
        ).get(row.recordId) ?? null);
  const stepFor = (view: RequestRuntimeView, row: TrailRow) => {
    const by = row.many ? null : takenBackBy(view, row.operationId!);
    return by?.by === 'values'
      ? row.operationId!
      : by?.by === 'step'
        ? by.operationId
        : null;
  };
  /** The journal, or whatever another entry takes back, as that entry has it. */
  const other = (view: RequestRuntimeView, row: TrailRow, thing: StepThing) => {
    const by = row.many ? null : takenBackBy(view, row.operationId!);
    const engine = by?.by === 'entry' ? options.engineOf(by.entry) : null;
    return engine
      ? {
          engine,
          thing: {
            entityId: row.recordTypeId,
            recordId: row.recordId,
            company: thing.company,
            rowId: null,
          } satisfies StepThing,
        }
      : null;
  };
  const may = async (view: RequestRuntimeView, thing: StepThing) => {
    if (!thing.rowId) return true;
    const row = await actAt(view, thing);
    if (!row) return false;
    const there = other(view, row, thing);
    if (there) return there.engine.may(view, there.thing, {});
    const step = stepFor(view, row);
    return (
      step === null ||
      (await options.operationGateway.previewTaskEligibility(
        view as never,
        [step],
        thing.company!,
      )) === 'eligible'
    );
  };
  return {
    kind: 'takeActBack',
    may,
    there: async (view, thing) => {
      const row = await actAt(view, thing);
      return row &&
        (stepFor(view, row) !== null || other(view, row, thing) !== null)
        ? {}
        : null;
    },
    called: async (view, thing) => {
      const row = await actAt(view, thing);
      return row && thing.company ? labelOf(view, row, thing.company) : null;
    },
    async read(view, thing, answers, given) {
      const row = await actAt(view, thing);
      if (!row || !thing.company) return refused('notFound');
      const label = await labelOf(view, row, thing.company);
      if (label === UNOPENABLE_RECORD) return refused('notFound');
      if (!(await may(view, thing))) return refused('notAllowed');
      const there = other(view, row, thing);
      if (there) return there.engine.read(view, there.thing, answers, given);
      const by = row.many ? null : takenBackBy(view, row.operationId!);
      if (row.many)
        return refused(
          'elsewhere',
          'This changed many records in one go. Whoever asked for it says “undo that” in the same chat; then all of them are put back together.',
        );
      if (by?.by === 'onItsPage')
        return refused(
          'elsewhere',
          `This is taken back on the page of ${label ?? 'its record'}, by “${actOf(view, by.operationId)}”: there its own review is read first.`,
        );
      const step = stepFor(view, row);
      if (step === null || row.recordId === null) return refused('nowhere');
      const query = pinnedRecordReadQuery(view, row.recordTypeId);
      const scope = query?.legalEntityScope?.operand.parameterId;
      const now = query
        ? await options.queryGateway
            .invoke(view as never, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: query.queryId,
              arguments: {
                recordId: row.recordId,
                ...(scope && { [scope]: thing.company }),
              },
            })
            .then(({ records }) => records[0] ?? null)
        : null;
      if (now && row.revision !== null && now.revision !== row.revision)
        return refused('changed');
      const operation = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).find(({ operationId }) => operationId === step);
      if (!operation) return refused('nowhere');
      const keys = new Set(operation.inputContract?.closedArgumentKeys ?? []);
      let before: Readonly<Record<string, ImmutableJsonValue>> | null = null;
      if (by?.by === 'values') {
        const [part] = await options.trail.contents(view, thing.company, [
          row.proofId,
        ]);
        const body = part?.body;
        before = isBag(body) && isBag(body.before) ? body.before : null;
        // A value that is kept nowhere cannot be written again.
        if (!before || Object.values(before).includes('Not kept'))
          return refused('nowhere');
      }
      const input = {
        recordId: row.recordId,
        ...(keys.has('legalEntityId') && { legalEntityId: thing.company }),
        ...(keys.has('expectedRevision') &&
          row.revision !== null && { expectedRevision: row.revision }),
        ...(before && {
          patch: Object.fromEntries(
            Object.entries(before).map(([fieldId, value]) => [
              fieldId,
              // As it is typed: a number has no zeros behind it that say nothing.
              typeof value === 'string' &&
              /^-?\d+\.\d+$/u.test(value) &&
              operation.inputContract?.fields.find(
                (one) => one.fieldId === fieldId,
              )?.fieldKind !== 'textFieldType'
                ? value.replace(/\.?0+$/u, '')
                : value,
            ]),
          ),
        }),
      };
      const shown = (value: ImmutableJsonValue | undefined) =>
        value === null || value === undefined
          ? 'empty'
          : typeof value === 'string'
            ? value.includes(':option.')
              ? (optionLabel(view, value) ??
                value.split(':option.')[1]!.replaceAll('_', ' '))
              : value
            : JSON.stringify(value);
      return {
        kind: 'review',
        parts: [
          {
            kind: 'facts',
            rows: [
              {
                label: 'The assistant did',
                value: actOf(view, row.operationId!),
              },
              { label: 'On', value: label ?? 'a record' },
              ...(before
                ? []
                : [{ label: 'Taken back by', value: actOf(view, step) }]),
            ],
          },
          ...(before
            ? [
                {
                  kind: 'table' as const,
                  title: 'What is written again',
                  columns: [
                    { label: 'Field' },
                    { label: 'Now' },
                    { label: 'Then' },
                  ],
                  rows: Object.entries(before).map(([fieldId, value]) => [
                    fieldLabel(view, fieldId) ?? 'A field',
                    now && fieldId in now.values
                      ? shown(now.values[fieldId])
                      : 'Not shown to you',
                    now && fieldId in now.values
                      ? shown(value)
                      : 'Not shown to you',
                  ]),
                },
              ]
            : []),
        ],
        agreed: { step, input, act: row.proofId },
        locks: null,
        run: async ({ requestKey }) => {
          try {
            const done = await options.operationGateway.invoke(
              view as never,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: step,
                input,
                idempotencyKey: requestKey,
                confirmationGrant:
                  operation.confirmation === 'humanRequired'
                    ? options.mediation.issueOrdinaryGrant(
                        view as never,
                        step,
                        input,
                      )
                    : null,
              },
              options.mediation.issueInvocation(view as never, 'UI'),
            );
            return done.outcome === 'succeeded'
              ? { kind: 'done' as const, says: ['Taken back.'] }
              : refused('unavailable');
          } catch (error) {
            if (/revision|stale|conflict/iu.test(String(error)))
              return refused('changed');
            throw error;
          }
        },
      };
    },
  };
}

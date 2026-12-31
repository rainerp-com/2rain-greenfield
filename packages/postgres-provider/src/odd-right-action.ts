/**
 * EXPLAIN-1: "It is right", behind the step catalogue. It reads the row again
 * as this person may read it, and makes one record of the type its rule names,
 * by that type's own create step and right. The mark is the ID of the row; the
 * database keeps one live record for each mark in a company, so two people who
 * press at once say it once. It writes nothing else.
 */
import {
  ODD,
  ODD_SOURCE,
  type OddDetail,
} from '../../canonical-model/src/odd-source.js';
import type { OddRule } from '../../canonical-model/src/odd-rules.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SourceRowsOfRecord } from './engine-source-list.js';
import type { EngineRow } from './engine-source-reads.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import type { StepEngine, StepRefused, StepThing } from './step-engines.js';

const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});
const MARK = /^[0-9a-f]{64}$/u;

export function sayRightEngine(options: {
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility'
  >;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly rowsOfSource: SourceRowsOfRecord;
}): StepEngine {
  const source = (view: RequestRuntimeView) =>
    (view.engines?.sources ?? []).find((s) => s.sourceId === ODD_SOURCE);
  /** The row as it stands now: first within the days a list opens with, then as
   * far back as any list goes. */
  const rowAt = async (
    view: RequestRuntimeView,
    { rowId, company }: StepThing,
  ): Promise<{ rule: OddRule; values: EngineRow } | null> => {
    const declared = source(view);
    if (!rowId || !company || !MARK.test(rowId) || !declared?.reaches)
      return null;
    for (const days of [declared.reaches.days, declared.reaches.most]) {
      const found = await options.rowsOfSource(view, {
        sourceId: ODD_SOURCE,
        company,
        rowIds: [rowId],
        days,
        most: 1,
      });
      const values = found?.rows.find((row) => row.rowId === rowId)?.values;
      if (!values) continue;
      const { rules } = declared.detail as unknown as OddDetail;
      const rule = rules.find(({ id }) => id === values[ODD.rule]);
      return rule ? { rule, values } : null;
    }
    return null;
  };
  const createOf = (view: RequestRuntimeView, { right }: OddRule) =>
    parsePinnedOperationCatalog(view.projections.operation.payload).find(
      (op) =>
        op.lifecycle === 'active' &&
        op.effect.kind === 'createRecordEffect' &&
        op.effect.entity.targetId === right?.entityId &&
        op.operationId ===
          `${right.entityId.replace(':entity.', ':operation.')}_create`,
    );
  const may = async (view: RequestRuntimeView, thing: StepThing) => {
    const { company } = thing;
    if (!thing.rowId || !company) return true;
    const row = await rowAt(view, thing);
    const create = row && createOf(view, row.rule);
    return (
      !!create &&
      (await options.operationGateway.previewTaskEligibility(
        view as never,
        [create.operationId],
        company,
      )) === 'eligible'
    );
  };
  const already = (values: EngineRow | undefined) =>
    refused(
      'already',
      values?.[ODD.saidBy]
        ? `Said already by ${values[ODD.saidBy]!}.`
        : undefined,
    );
  return {
    kind: 'sayRight',
    may,
    there: async (view, thing) => {
      // A list asks once for all its rows; each row is read when it is pressed.
      if (!thing.rowId) return {};
      const row = await rowAt(view, thing);
      return row && createOf(view, row.rule) && !isYes(row.values[ODD.right])
        ? {}
        : null;
    },
    called: async (view, thing) =>
      (await rowAt(view, thing))?.values[ODD.title] ?? null,
    async read(view, thing, answers) {
      const row = await rowAt(view, thing);
      if (!row || !thing.company || !thing.rowId) return refused('notFound');
      const { rule, values } = row;
      const operation = createOf(view, rule);
      if (!rule.right || !operation) return refused('nowhere');
      if (!(await may(view, thing))) return refused('notAllowed');
      if (isYes(values[ODD.right])) return already(values);
      const why = answers.why?.trim() ?? '';
      const { right } = rule;
      const agreed = { mark: thing.rowId, why, step: operation.operationId };
      const told = [
        ['Entry', values[ODD.title]],
        ['Rule', rule.label],
        ['Day', values[ODD.day]],
        [
          'Figure',
          [
            values[ODD.amount] ?? values[ODD.quantity],
            values[ODD.currency] ?? values[ODD.unit],
          ]
            .filter(Boolean)
            .join(' '),
        ],
        ['What it is', values[ODD.about]],
        ['All its lines that are odd', values[ODD.lines]],
        ['Compared with', values[ODD.beside]],
        ['Why it is right', why || null],
      ] as const;
      return {
        kind: 'review',
        parts: [
          {
            kind: 'facts',
            rows: told.flatMap(([label, value]) =>
              value ? [{ label, value }] : [],
            ),
          },
          {
            kind: 'follows',
            sentences: [
              'It is written down with your name and the time. The entry itself is not changed. If its figure, its currency or what it was compared by changes, it is worth a look again.',
            ],
          },
        ],
        agreed,
        locks: null,
        run: async ({ requestKey }) => {
          const input = {
            recordId: openedRecordKey(requestKey, 'right-record'),
            legalEntityId: thing.company!,
            values: {
              [right.markFieldId]: thing.rowId!,
              ...(why &&
                right.whyFieldId !== undefined && { [right.whyFieldId]: why }),
            },
            relations: {},
          };
          try {
            const done = await options.operationGateway.invoke(
              view as never,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: operation.operationId,
                input,
                idempotencyKey: requestKey,
                confirmationGrant:
                  operation.confirmation === 'humanRequired'
                    ? options.mediation.issueOrdinaryGrant(
                        view as never,
                        operation.operationId,
                        input,
                      )
                    : null,
              },
              options.mediation.issueInvocation(view as never, 'UI'),
            );
            return done.outcome === 'succeeded'
              ? {
                  kind: 'done' as const,
                  says: ['Written down: this entry is right.'],
                }
              : refused('unavailable');
          } catch (error) {
            if (
              /UNIQUE_VIOLATION|already has this value/u.test(
                `${String((error as { code?: unknown }).code)} ${String(error)}`,
              )
            )
              return already((await rowAt(view, thing))?.values);
            throw error;
          }
        },
      };
    },
  };
}
const isYes = (value: string | null | undefined) =>
  value === 'yes' || value === 'true';

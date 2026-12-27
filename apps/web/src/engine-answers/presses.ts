import {
  LINKED_STEPS_SOURCE,
  SAID_COLUMNS,
  UNDO_SOURCE,
} from '../../../../packages/canonical-model/src/pressed-facts-source.js';
import type { RecordPartAnswer } from '../../../../packages/canonical-model/src/record-parts.js';
import {
  registerEngineSourceReader,
  type EngineRecordAt,
} from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { readCompiledSurfaceManifest } from '../surface-contract.js';
import { companyMomentWords } from '../../../../packages/runtime/src/company-time.js';
import { parsePinnedOperationCatalog } from '../../../../packages/runtime/src/semantic-operation-gateway.js';
import { linkedStepRunLine } from '../linked-step-review.js';
import { recordDisplayName, recordTypeLabel } from '../surface-composition.js';
import {
  issuedNumber,
  type SurfaceRuntimeGateways,
} from '../surface-runtime.js';
import { composed } from './composed.js';
import { named, row, toldOr } from './rows.js';

type At = Pick<EngineRecordAt, 'view' | 'names'> & {
  readonly record: { readonly entityId: string; readonly recordId: string };
  readonly company: string;
  readonly gateways: Pick<
    SurfaceRuntimeGateways,
    'queryGateway' | 'operationGateway' | 'pressTold'
  >;
};
const said = (
  source: string,
  rows: readonly (readonly [first: string, ...more: string[]])[],
  notes: readonly string[] = [],
): RecordPartAnswer | null =>
  rows.length || notes.length
    ? {
        source,
        columns: named(SAID_COLUMNS),
        rows: rows.map(([first, ...more], k) =>
          row(SAID_COLUMNS, String(k), [first], more),
        ),
        say: notes,
      }
    : null;

/**
 * STEPS-2: a finished record says how what its action posted is undone: each
 * step by its own button, the last one first, which is the order the engines
 * allow. Only an action of the owner’s own takes a whole list back at once
 * (LOST-UNIT-1B), and it is named first. It goes by what the press really
 * posted and what of it still stands (`readStepPostings`), never by the stage.
 */
export const undoAnswer = (
  postings: readonly {
    readonly action: string;
    /** The action that takes all of it back. */
    readonly takenBackBy?: string | undefined;
    /** In the order they were posted, each named as this person may see it. */
    readonly posted: readonly {
      readonly kind: 'taken' | 'issued' | 'handedOver' | 'returned';
      readonly type: string;
      readonly name: string | null;
    }[];
  }[],
): RecordPartAnswer | null =>
  said(
    UNDO_SOURCE,
    postings.map(({ action, posted, takenBackBy }) => {
      const undo = posted.toReversed().map(({ kind, type, name }, k) => {
        const what = name
          ? `${type} ${name}`
          : `${type.toLowerCase()} you cannot see`;
        const words = {
          // DELIVER-UNIT-1: a booking is undone on the booking, and its stock
          // with it.
          handedOver: `Press Return on the ${what}: the unit comes back into stock where it left from, and its use ends there, which may be charged and may open a record. This record stays as it is.`,
          returned: `Book it again on the ${what}, or on a new one, and hand it over: a return is not taken back.`,
          issued: `Void the ${what}, on its own page, or credit it.`,
          taken: `Put the parts back that are still out, from the ${what}.`,
        }[kind];
        return `${String(k + 1)}. ${words}`;
      });
      return [
        `“${action}” also posted. ${takenBackBy ? `“${takenBackBy}” takes all of it back at once. By hand it goes` : 'No button undoes all of it at once. Undo it'} step by step, in this order:`,
        ...undo,
      ] as const;
    }),
  );

/** STEPS-2: how to undo what this record's own presses posted. */
async function howToUndo({
  view,
  record,
  company,
  gateways,
}: At): Promise<RecordPartAnswer | null> {
  const postings = await gateways.operationGateway.readStepPostings(
    view,
    record.entityId,
    record.recordId,
  );
  if (!postings.length) return null;
  const { surfaces } = readCompiledSurfaceManifest(view);
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const told = [];
  for (const { operationId, posted } of postings) {
    const records = [];
    for (const { kind, entityId, recordId } of posted)
      records.push({
        kind,
        type: recordTypeLabel(view, entityId),
        // An invoice is known by its number; a drafted one often has no name.
        name:
          (kind === 'issued'
            ? await issuedNumber(view, gateways, entityId, recordId, company)
            : null) ??
          (await recordDisplayName(
            view,
            surfaces,
            gateways,
            entityId,
            recordId,
            company,
          )),
      });
    told.push({
      action:
        catalog.find((op) => op.operationId === operationId)?.label ??
        'This action',
      takenBackBy: catalog.find(
        ({ effect, lifecycle }) =>
          lifecycle === 'active' &&
          effect.kind === 'transitionStateEffect' &&
          effect.linkedSteps?.some(
            (step) =>
              step.acts === 'takeBack' && step.operationId === operationId,
          ),
      )?.label,
      posted: records,
    });
  }
  return undoAnswer(told);
}

/**
 * LINKED-STEP S1 (note §7, owner ruling "recorded and shown on both records"):
 * which record's action handed over or returned something here, who and when.
 * Each linkable operation's runs are read through `linked_step_runs_for`, which
 * the definer authorises by this record's own read; a refused read tells
 * nothing. HIRE-CORRECT-1: the record whose own move did it is told when that
 * was taken back afterwards, because its stage does not go back by itself.
 */
export async function linkedStepsAnswer({
  view,
  record: { entityId, recordId },
  company,
  gateways,
  names,
}: At): Promise<RecordPartAnswer | null> {
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const { surfaces } = readCompiledSurfaceManifest(view);
  // Read only where a run is told: most pages have none (SPEED-1 page budget).
  let read: Promise<string | null> | undefined;
  const zoneOf = () =>
    (read ??= Promise.resolve(
      gateways.pressTold?.zoneOf(view, company) ?? null,
    ));
  const runsOf = (operationId: string, relationId?: string) =>
    gateways.operationGateway
      .readLinkedStepRuns(view, operationId, recordId, relationId)
      .catch(() => []);
  const here = new Set<string>();
  const own = new Map<string, readonly [string, string]>();
  for (const { effect } of catalog) {
    if (effect.kind !== 'transitionStateEffect') continue;
    // LINKED-STEP-MOVE: a move step's run is B's own move in B's history (its
    // child invocation), not a line here.
    for (const step of effect.linkedSteps ?? []) {
      if (step.operationKind !== undefined) continue;
      if (step.targetEntityId === entityId) here.add(step.operationId);
      if (effect.entity.targetId === entityId && step.relationId)
        own.set(`${step.operationId} ${step.relationId}`, [
          step.operationId,
          step.relationId,
        ]);
    }
  }
  const lines: string[] = [];
  for (const operationId of here)
    for (const run of await runsOf(operationId)) {
      const move = catalog.find((op) => op.operationId === run.aOperation);
      const source =
        move?.effect.kind === 'transitionStateEffect'
          ? move.effect.entity.targetId
          : null;
      const name = source
        ? await recordDisplayName(
            view,
            surfaces,
            gateways,
            source,
            run.aRecord,
            company,
          )
        : null;
      const type = (source && names.type(source)) ?? 'Record';
      lines.push(
        linkedStepRunLine(
          run,
          name ? `${type} ${name}` : `a ${type.toLowerCase()} you cannot see`,
          move && 'label' in move && typeof move.label === 'string'
            ? move.label
            : 'moved',
          await zoneOf(),
        ),
      );
    }
  const undone: string[] = [];
  for (const [operationId, relationId] of own.values())
    for (const run of await runsOf(operationId, relationId))
      if (run.takenBackAt)
        undone.push(
          `The ${run.outcome === 'returned' ? 'return' : 'hand-over'} this recorded was taken back at ${companyMomentWords(run.takenBackAt, await zoneOf())}: it never happened. The stage of this record did not go back with it; move it yourself where that no longer fits.`,
        );
  return said(
    LINKED_STEPS_SOURCE,
    lines.map((line) => [line]),
    undone,
  );
}

registerEngineSourceReader({
  provider: 'northstar.presses',
  recordSources: [LINKED_STEPS_SOURCE, UNDO_SOURCE],
  record: async (at, wants) => {
    const company = at.company ?? at.companies[0] ?? at.working;
    const { operationGateway, queryGateway, pressTold } = composed(at);
    if (!company || !operationGateway || !queryGateway || at.record.archived)
      return [];
    const from: At = {
      ...at,
      company,
      gateways: {
        operationGateway,
        queryGateway,
        ...(pressTold && { pressTold }),
      },
    };
    const answers = await Promise.all([
      wants(LINKED_STEPS_SOURCE)
        ? toldOr(LINKED_STEPS_SOURCE, () => linkedStepsAnswer(from))
        : null,
      // A read that fails tells nothing: it is advice, not a figure.
      wants(UNDO_SOURCE) ? howToUndo(from).catch(() => null) : null,
    ]);
    return answers.flatMap((one) => one ?? []);
  },
});

/**
 * PARTS-BY-SECTION-1: a saved line goes to another record its parts are for,
 * from the page of its record and nowhere else. The write is the one action
 * the design names (`lineStock.host.costFor.setBy`), through the operation
 * gateway, so its right, its confirmation and its audit are the ordinary ones.
 * A person says yes to what this reads: from which record to which one, the
 * day it counts from and the cost that goes along. The writer reads the same
 * again once it holds the line and its record (`line-cost-for.ts`), and any
 * difference, the revision of either with it, writes nothing.
 */
import type { Pool, PoolClient } from 'pg';

import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import type {
  FormReceipts,
  StepAsking,
  StepEngine,
  StepReading,
  StepRecord,
  StepRefused,
  StepThing,
} from './step-engines.js';
import { LINE_COST_OTHER_RECORD, runLineCostMove } from './line-cost-for.js';
import {
  frozenLineStockBindings,
  LINE_STOCK_SLIP_WAITING,
} from './line-stock-guard.js';
import {
  ModuleRuntimeInterpreterError,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { WHOLE_ID } from '../../canonical-model/src/record-id.js';

interface Money {
  readonly currency: string;
  readonly amount: string;
}
/** `north_star_internal.line_cost_move`. */
interface Standing {
  readonly company: string;
  readonly number: string | null;
  readonly revision: string;
  readonly archived: boolean;
  readonly hostEntity: string;
  readonly host: string;
  readonly hostRevision: string;
  readonly partEntity: string;
  readonly from: string | null;
  readonly near: readonly string[];
  readonly names: Readonly<Record<string, string>>;
  readonly day: string;
  /** Null: this person may not see what items cost. */
  readonly cost: readonly Money[] | null;
  readonly waiting: number | null;
}

type Refusal =
  | 'unavailable'
  | 'notFound'
  | 'notAllowed'
  | 'archived'
  | 'otherRecord'
  | 'already'
  | 'state'
  | 'changed';
const refused = (reason: Refusal, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence !== undefined && { sentence }),
});

interface Ask {
  readonly entityId: string;
  readonly lineId: string;
}

/** Everything a yes is given to; names are only how it is told. */
const agreedTo = (standing: Standing, ask: Ask) => ({
  entityId: ask.entityId,
  line: [ask.lineId, standing.revision],
  record: [standing.host, standing.hostRevision],
  from: standing.from,
  day: standing.day,
  cost: standing.cost && standing.cost.map((c) => [c.currency, c.amount]),
  waiting: standing.waiting,
});

const longDay = (day: string) =>
  new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));

/** What a yes does, every effect in one sentence. */
export function lineMoveEffects(of: {
  readonly record: string;
  readonly from: string | null;
  readonly to: string;
  readonly day: string;
  readonly cost: readonly Money[] | null;
  readonly waiting: number;
}): readonly string[] {
  const { record, from, to, cost, waiting } = of;
  const money = cost?.map((c) => `${c.currency} ${c.amount}`).join(' and ');
  const goes =
    from !== null ? `leaves ${from} and comes to ${to}` : `comes to ${to}`;
  return [
    cost === null
      ? `What its parts have cost ${goes}. The amount is not shown to you.`
      : money
        ? `${money}, what its parts have cost so far, ${goes}.`
        : `Its parts have cost nothing yet. What they cost from now on counts for ${to}.`,
    ...(waiting
      ? [
          `${waiting === 1 ? '1 movement of it is' : `${String(waiting)} movements of it are`} not posted yet. ${waiting === 1 ? 'Its' : 'Their'} cost follows the line.`,
        ]
      : []),
    `It counts from ${longDay(of.day)}. The months before stay as they are.`,
    `What comes back or costs more later counts for ${to}.`,
    `Nothing is posted: the cost stays on ${record} in the books. Bills that were made do not change.`,
  ];
}

/** Refusals of the write whose own words a person can act on. */
const SAID: ReadonlySet<string> = new Set([
  LINE_COST_OTHER_RECORD,
  LINE_STOCK_SLIP_WAITING,
  'DOCGEN_LINE_INVOICED',
  'MODULE_LINK_SET_APPROVAL',
  'MODULE_LINK_SET_STATE',
  'MODULE_LINK_SET_NO_EDIT',
  'MODULE_RECORD_KEPT',
  'MODULE_TRANSITION_GUARD_REFUSED',
]);

/** A refusal of the write in this page's words; null raises it. */
function refusalOf(error: unknown): StepRefused | null {
  for (let e: unknown = error, depth = 0; e && depth < 4; depth++) {
    if (e instanceof ModuleRuntimeInterpreterError) {
      if (
        e.code === 'MODULE_LINK_SET_CHANGED' ||
        e.code === 'MODULE_REVISION_CONFLICT'
      )
        return refused('changed');
      if (e.code === 'MODULE_OPERATION_PRECONDITION_REFUSED')
        return refused('state');
      return SAID.has(e.code) ? refused('state', e.message) : null;
    }
    e = (e as { cause?: unknown }).cause;
  }
  return null;
}

export function lineCostMoveEngine(options: {
  readonly pool: Pool;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility'
  >;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: SemanticQueryGateway;
  readonly receipts: FormReceipts;
}): StepEngine {
  const { operationGateway, mediation, queryGateway } = options;

  /** The action of these lines, and the edit whose right it asks for. */
  const actionOf = (view: RequestRuntimeView, entityId: string) => {
    const catalog = view.projections.operation.payload;
    const setBy = frozenLineStockBindings(catalog).find(
      ({ binding }) =>
        binding.host.lineEntity === entityId && binding.host.costFor?.setBy,
    )?.binding.host.costFor?.setBy;
    const edits = (
      catalog as unknown as {
        readonly operations: readonly {
          readonly operationId: string;
          readonly lifecycle: string;
          readonly effect: {
            readonly kind: string;
            readonly entity?: { readonly targetId: string };
          };
        }[];
      }
    ).operations
      .filter(
        (op) =>
          op.lifecycle === 'active' &&
          op.effect.kind === 'updateRecordEffect' &&
          op.effect.entity?.targetId === entityId,
      )
      .map((op) => op.operationId);
    return setBy && edits.length ? { setBy, edits } : null;
  };

  const standingIn = async (
    client: PoolClient,
    view: RequestRuntimeView,
    ask: Ask,
  ) =>
    (
      await client.query<{ standing: Standing | null }>(
        'SELECT north_star_internal.line_cost_move($1::uuid,$2::text,$3::uuid) AS standing',
        [view.release.releaseId, ask.entityId, ask.lineId],
      )
    ).rows[0]?.standing ?? null;

  const read = async (
    view: RequestRuntimeView,
    ask: Ask,
    to: string,
    filled: boolean,
  ): Promise<StepRefused | StepAsking | StepReading> => {
    const action = actionOf(view, ask.entityId);
    if (!action || (to !== '' && !WHOLE_ID.test(to)))
      return refused('unavailable');
    const standing = await withTrustedRequestTransaction(
      options.pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        withModuleRuntimeRole(client, () => standingIn(client, view, ask)),
      'read committed',
    );
    if (!standing) return refused('notFound');
    // A line of a company the person does not work in is not described. Whoever
    // may not edit the line may not move it either.
    if (
      (await operationGateway.previewTaskEligibility(
        view,
        [action.setBy, ...action.edits],
        standing.company,
      )) !== 'eligible'
    )
      return refused('notAllowed');
    const host = (
      await readRecordLabels(
        queryGateway,
        view,
        standing.hostEntity,
        [standing.host],
        standing.company,
      )
    ).get(standing.host)!;
    if (host === UNOPENABLE_RECORD) return refused('notFound');
    if (standing.archived) return refused('archived');
    const side = (recordId: string): StepRecord => ({
      entityId: standing.partEntity,
      recordId,
      label: standing.names[recordId] ?? UNOPENABLE_RECORD,
    });
    const { from } = standing;
    const now = from === null ? 'none yet' : side(from);
    const about = [
      { label: 'Line', value: standing.number ?? 'without a number' },
      {
        label: 'Of',
        value: {
          entityId: standing.hostEntity,
          recordId: standing.host,
          label: host,
        },
      },
    ];
    // Only the ones of the same job that this person may read by name.
    const may = standing.near.filter((id) => standing.names[id] !== undefined);
    if (to === '' || !filled) {
      const choices = may
        .filter((id) => id !== from)
        .map((id) => ({ id, label: side(id).label }))
        .sort((a, b) => a.label.localeCompare(b.label, 'en'));
      return {
        kind: 'ask',
        parts: [
          {
            kind: 'facts',
            rows: [...about, { label: 'Counts for', value: now }],
          },
        ],
        starts: {},
        choices: { to: choices },
        hints: choices.length
          ? []
          : [
              {
                ask: 'to',
                says: 'There is no other one that belongs to the same record and that you can open.',
              },
            ],
        problem: null,
      };
    }
    if (to === from) return refused('already');
    if (!may.includes(to)) return refused('otherRecord');
    const input = {
      recordId: ask.lineId,
      expectedRevision: Number(standing.revision),
      target: to,
    };
    return {
      kind: 'review',
      parts: [
        { kind: 'facts', rows: about },
        {
          kind: 'changes',
          rows: [{ label: 'Counts for', now, becomes: side(to) }],
        },
        {
          kind: 'follows',
          sentences: lineMoveEffects({
            record: host,
            from: from === null ? null : side(from).label,
            to: side(to).label,
            day: standing.day,
            cost: standing.cost,
            waiting: standing.waiting ?? 0,
          }),
        },
      ],
      // The line, then its record (ADR-0094 point 9).
      locks: [
        { kind: 'record', entityId: ask.entityId, recordId: ask.lineId },
        {
          kind: 'record',
          entityId: standing.hostEntity,
          recordId: standing.host,
        },
      ],
      agreed: agreedTo(standing, ask),
      proof: () => mediation.issueOrdinaryGrant(view, action.setBy, input),
      run: async ({ proof, requestKey, stillAgreed }) => {
        if (proof === null) return refused('unavailable');
        await mediation.resolveConfirmationGrant(view, proof);
        try {
          await runLineCostMove(
            {
              entityId: ask.entityId,
              recordId: ask.lineId,
              operationId: action.setBy,
              target: to,
              agreed: async (client) => {
                const again = await standingIn(client, view, ask);
                return again !== null && stillAgreed(agreedTo(again, ask));
              },
            },
            () =>
              operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId: action.setBy,
                  input,
                  confirmationGrant: proof,
                  idempotencyKey: requestKey,
                },
                mediation.issueInvocation(view, 'UI', standing.company),
              ),
          );
        } catch (error) {
          const why = refusalOf(error);
          if (why) return why;
          throw error;
        }
        return {
          kind: 'done',
          says: [
            `${standing.number === null ? 'The line' : `Line ${standing.number}`} of ${host} counts for ${side(to).label} now.`,
          ],
        };
      },
    };
  };

  return Object.freeze({
    kind: 'moveLine',
    /** The action and the edit whose right it asks for; `read` asks the same
     * again in the company of the line itself. */
    may: async (view: RequestRuntimeView, thing: StepThing) => {
      const action = actionOf(view, thing.entityId!);
      return (
        action !== null &&
        (await operationGateway.previewTaskEligibility(
          view,
          [action.setBy, ...action.edits],
          thing.company,
        )) === 'eligible'
      );
    },
    read: (
      view: RequestRuntimeView,
      thing: StepThing,
      answers: Readonly<Record<string, string>>,
      { filled }: { readonly filled: boolean },
    ) =>
      read(
        view,
        { entityId: thing.entityId!, lineId: thing.recordId! },
        answers.to ?? '',
        filled,
      ),
    did: async (
      view: RequestRuntimeView,
      thing: StepThing,
      requestKey: string,
    ) => {
      const { setBy } = actionOf(view, thing.entityId!)!;
      if (!(await options.receipts(view, [setBy], requestKey))) return null;
      const now = await read(
        view,
        { entityId: thing.entityId!, lineId: thing.recordId! },
        '',
        false,
      );
      const facts = now.kind === 'ask' ? now.parts[0] : undefined;
      const counts = facts?.kind === 'facts' ? facts.rows.at(-1)!.value : null;
      return {
        kind: 'done' as const,
        says:
          counts && typeof counts !== 'string'
            ? [`The line counts for ${counts.label} now.`]
            : [],
      };
    },
  });
}

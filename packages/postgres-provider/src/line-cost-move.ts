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

import { canonicalizeAndHash } from '@north-star/canonical-model';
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

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;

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

interface Side {
  readonly recordId: string;
  readonly label: string;
}
interface LineOf {
  readonly line: string | null;
  readonly company: string;
  readonly record: Side & { readonly entityId: string };
  readonly partEntity: string;
  /** Null: the line names none yet. */
  readonly from: Side | null;
}
export type LineCostMoveRefusal =
  | 'unavailable'
  | 'notFound'
  | 'notAllowed'
  | 'archived'
  | 'otherRecord'
  | 'already'
  | 'state'
  | 'changed';
export type LineCostMoveAnswer =
  | {
      readonly kind: 'refused';
      readonly reason: LineCostMoveRefusal;
      /** The write's own sentence, where it has one. */
      readonly sentence?: string;
    }
  | (LineOf & { readonly kind: 'choose'; readonly choices: readonly Side[] })
  | (LineOf & {
      readonly kind: 'preview';
      readonly to: Side;
      readonly day: string;
      readonly cost: readonly Money[] | null;
      readonly waiting: number;
      readonly confirmation: {
        readonly token: string;
        readonly digest: string;
      };
    })
  | (LineOf & { readonly kind: 'moved'; readonly to: Side });

interface Ask {
  readonly entityId: string;
  readonly lineId: string;
  readonly to: string | null;
}
export interface LineCostMoveGateway {
  preview(view: never, ask: Ask): Promise<LineCostMoveAnswer>;
  confirm(
    view: never,
    ask: Ask & {
      readonly token: string;
      readonly digest: string;
      readonly requestKey: string;
    },
  ): Promise<LineCostMoveAnswer>;
}

/** Everything a yes is given to; names are only how it is told. */
const agreedDigest = (standing: Standing, ask: Ask) =>
  canonicalizeAndHash({
    schema: 'northstar.line-cost-move/v1',
    entityId: ask.entityId,
    line: [ask.lineId, standing.revision],
    record: [standing.host, standing.hostRevision],
    from: standing.from,
    to: ask.to,
    day: standing.day,
    cost: standing.cost && standing.cost.map((c) => [c.currency, c.amount]),
    waiting: standing.waiting,
  }).contentHash;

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
function refusalOf(error: unknown): LineCostMoveAnswer | null {
  for (let e: unknown = error, depth = 0; e && depth < 4; depth++) {
    if (e instanceof ModuleRuntimeInterpreterError) {
      if (
        e.code === 'MODULE_LINK_SET_CHANGED' ||
        e.code === 'MODULE_REVISION_CONFLICT'
      )
        return { kind: 'refused', reason: 'changed' };
      if (e.code === 'MODULE_OPERATION_PRECONDITION_REFUSED')
        return { kind: 'refused', reason: 'state' };
      return SAID.has(e.code)
        ? { kind: 'refused', reason: 'state', sentence: e.message }
        : null;
    }
    e = (e as { cause?: unknown }).cause;
  }
  return null;
}

export function createLineCostMoveGateway(options: {
  readonly pool: Pool;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility'
  >;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: SemanticQueryGateway;
}): LineCostMoveGateway {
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

  const look = async (view: RequestRuntimeView, ask: Ask) => {
    const refused = (reason: LineCostMoveRefusal) => ({
      answer: { kind: 'refused', reason } as LineCostMoveAnswer,
    });
    const action = actionOf(view, ask.entityId);
    if (
      !action ||
      !UUID.test(ask.lineId) ||
      (ask.to !== null && !UUID.test(ask.to))
    )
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
    const record = (
      await readRecordLabels(
        queryGateway,
        view,
        standing.hostEntity,
        [standing.host],
        standing.company,
      )
    ).get(standing.host)!;
    if (record === UNOPENABLE_RECORD) return refused('notFound');
    if (standing.archived) return refused('archived');
    const side = (recordId: string): Side => ({
      recordId,
      label: standing.names[recordId] ?? UNOPENABLE_RECORD,
    });
    const line: LineOf = {
      line: standing.number,
      company: standing.company,
      record: {
        entityId: standing.hostEntity,
        recordId: standing.host,
        label: record,
      },
      partEntity: standing.partEntity,
      from: standing.from === null ? null : side(standing.from),
    };
    return { action, standing, line, side };
  };

  const preview = async (
    view: RequestRuntimeView,
    ask: Ask,
  ): Promise<LineCostMoveAnswer> => {
    const seen = await look(view, ask);
    if ('answer' in seen) return seen.answer;
    const { action, standing, line, side } = seen;
    // Only the ones of the same job that this person may read by name.
    const may = standing.near.filter((id) => standing.names[id] !== undefined);
    if (ask.to === null)
      return {
        kind: 'choose',
        ...line,
        choices: may
          .filter((id) => id !== standing.from)
          .map(side)
          .sort((a, b) => a.label.localeCompare(b.label, 'en')),
      };
    if (ask.to === standing.from) return { kind: 'refused', reason: 'already' };
    if (!may.includes(ask.to))
      return { kind: 'refused', reason: 'otherRecord' };
    return {
      kind: 'preview',
      ...line,
      to: side(ask.to),
      day: standing.day,
      cost: standing.cost,
      waiting: standing.waiting ?? 0,
      confirmation: {
        token: mediation.issueOrdinaryGrant(view, action.setBy, {
          recordId: ask.lineId,
          expectedRevision: Number(standing.revision),
          target: ask.to,
        }),
        digest: agreedDigest(standing, ask),
      },
    };
  };

  return Object.freeze({
    preview,
    async confirm(
      view: RequestRuntimeView,
      ask: Parameters<LineCostMoveGateway['confirm']>[1],
    ): Promise<LineCostMoveAnswer> {
      const seen = await look(view, ask);
      if ('answer' in seen) return seen.answer;
      const { action, standing, line, side } = seen;
      const { to } = ask;
      if (to === null || !UUID.test(ask.requestKey))
        return { kind: 'refused', reason: 'unavailable' };
      // A second press finds it done.
      if (to === standing.from) return { kind: 'refused', reason: 'already' };
      if (agreedDigest(standing, ask) !== ask.digest)
        return { kind: 'refused', reason: 'changed' };
      await mediation.resolveConfirmationGrant(view, ask.token);
      try {
        await runLineCostMove(
          {
            entityId: ask.entityId,
            recordId: ask.lineId,
            operationId: action.setBy,
            target: to,
            agreed: async (client) => {
              const now = await standingIn(client, view, ask);
              return now !== null && agreedDigest(now, ask) === ask.digest;
            },
          },
          () =>
            operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: action.setBy,
                input: {
                  recordId: ask.lineId,
                  expectedRevision: Number(standing.revision),
                  target: to,
                },
                confirmationGrant: ask.token,
                idempotencyKey: ask.requestKey,
              },
              mediation.issueInvocation(view, 'UI', standing.company),
            ),
        );
      } catch (error) {
        const refused = refusalOf(error);
        if (refused) return refused;
        throw error;
      }
      return { kind: 'moved', ...line, to: side(to) };
    },
  });
}

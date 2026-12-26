/**
 * LINK-SET-LATER slice 3: "Change customer" on the page of a saved record.
 *
 * The review runs the write itself and takes it back (`link-change.ts`), so it
 * tells what the write does and not what another piece of code thinks it does.
 * It tells a person only what their own reads answer with; the yes is bound to
 * all of it. Confirmed, the write does exactly that again or nothing.
 */
import type { Pool } from 'pg';

import type { RecordChanges } from '../../canonical-model/src/change-history.js';
import { startingValues } from '../../canonical-model/src/starting-value-schema.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  evaluateRegisteredOperationPrecondition,
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type RegisteredRecordOperationDefinition,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  linkChangeDigest,
  runLinkChange,
  type LinkChange,
} from './link-change.js';
import type { FoundRest } from './link-rests.js';
import {
  auditFieldId,
  LINK_SET_REFUSALS,
  ModuleRuntimeInterpreterError,
} from './module-runtime-interpreter.js';
import { proposedChangesRead } from './record-changes-read.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;

export interface LinkChangeAsk {
  readonly entityId: string;
  readonly recordId: string;
  readonly relationId: string;
  readonly company: string | null;
  /** Undefined: nothing chosen yet. Null: leave it empty. */
  readonly to?: string | null;
}
interface Side {
  readonly recordId: string;
  readonly label: string;
}
export interface StandingRest {
  readonly how: FoundRest['how'];
  readonly entityId?: string;
  /** Null: this person may not open it, or it has no page. */
  readonly record: Side | null;
}
export type LinkChangeRefusal =
  | 'unavailable'
  | 'notFound'
  | 'notAllowed'
  | 'stage'
  | 'said'
  | 'rests'
  | 'moved'
  | 'already';
interface About {
  readonly record: Side & { readonly entityId: string };
  readonly relationId: string;
  readonly targetEntityId: string;
  readonly required: boolean;
  /** Null: it is empty. */
  readonly from: Side | null;
}
export type LinkChangeAnswer =
  | {
      readonly kind: 'refused';
      readonly reason: LinkChangeRefusal;
      readonly about?: About;
      readonly to?: Side | null;
      /** The write's own words. */
      readonly sentence?: string;
      readonly rests?: readonly StandingRest[];
    }
  | { readonly kind: 'choose'; readonly about: About }
  | {
      readonly kind: 'preview';
      readonly about: About;
      readonly to: Side | null;
      /** What this person may read of it; null where nothing can be told. */
      readonly changes: RecordChanges | null;
      /** Something changes that is not told. */
      readonly more: boolean;
      readonly waits: number;
      readonly stops: number;
      /** Bills go by this link: what they are worked out with follows then. */
      readonly billed: boolean;
      readonly confirmation: {
        readonly token: string;
        readonly digest: string;
        readonly revision: number;
      };
    }
  | {
      readonly kind: 'changed';
      readonly about: About;
      readonly to: Side | null;
    };

export interface LinkChangeGateway {
  preview(view: never, ask: LinkChangeAsk): Promise<LinkChangeAnswer>;
  confirm(
    view: never,
    ask: LinkChangeAsk & {
      readonly token: string;
      readonly digest: string;
      readonly revision: number;
      readonly requestKey: string;
    },
  ): Promise<LinkChangeAnswer>;
  /** The links of one record this person may change now. */
  offered(
    view: never,
    record: SemanticRecordDto,
    company: string | null,
  ): Promise<readonly string[]>;
}

/** Codes of the writer whose own sentence a person can act on. */
const SAID = new Set<string>(
  Object.values(LINK_SET_REFUSALS).map(({ code }) => code),
);

/** The write's refusal, whatever it was wrapped in. */
const refusalOf = (error: unknown): ModuleRuntimeInterpreterError | null => {
  for (let e: unknown = error, depth = 0; e && depth < 5; depth++) {
    if (e instanceof ModuleRuntimeInterpreterError) return e;
    e = (e as { cause?: unknown }).cause;
  }
  return null;
};
const words = (error: ModuleRuntimeInterpreterError) =>
  error.message.replace(`${error.code}: `, '');

export function createLinkChangeGateway(options: {
  readonly pool: Pool;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility'
  >;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: SemanticQueryGateway;
  readonly storage: (
    releaseId: string,
  ) => Promise<StorageTargetPayloadV1 | null>;
}): LinkChangeGateway {
  const { operationGateway, mediation, queryGateway } = options;
  const tell = proposedChangesRead(options);

  const actions = (view: RequestRuntimeView, entityId: string) =>
    parsePinnedOperationCatalog(view.projections.operation.payload).filter(
      (op): op is RegisteredRecordOperationDefinition =>
        op.lifecycle === 'active' &&
        op.effect.kind === 'setRelationEffect' &&
        op.effect.later === true &&
        op.effect.entity.targetId === entityId,
    );
  const label = async (
    view: RequestRuntimeView,
    entityId: string,
    recordId: string,
    company: string | null,
  ): Promise<Side> => ({
    recordId,
    label: (
      await readRecordLabels(
        queryGateway,
        view,
        entityId,
        [recordId],
        company ?? '',
        true,
      )
    ).get(recordId)!,
  });
  const mayPress = async (
    view: RequestRuntimeView,
    operationId: string,
    company: string | null,
  ) =>
    (await operationGateway.previewTaskEligibility(
      view,
      [operationId],
      company,
    )) === 'eligible';
  /** The stages of the record type's edit, and the owner's own beside them. */
  const open = (
    view: RequestRuntimeView,
    action: RegisteredRecordOperationDefinition,
    record: SemanticRecordDto,
  ) =>
    [
      action,
      ...parsePinnedOperationCatalog(view.projections.operation.payload).filter(
        (op) =>
          op.lifecycle === 'active' &&
          op.effect.kind === 'updateRecordEffect' &&
          op.effect.entity.targetId === record.entityId,
      ),
    ].every(
      ({ precondition }) =>
        evaluateRegisteredOperationPrecondition(precondition, record.values, {
          absentUnknown: true,
        }).outcome !== 'refused',
    );

  /** The record as this person reads it, and the link as it stands. */
  const look = async (view: RequestRuntimeView, ask: LinkChangeAsk) => {
    const refused = (reason: LinkChangeRefusal) => ({
      answer: { kind: 'refused', reason } as LinkChangeAnswer,
    });
    const action = actions(view, ask.entityId).find(
      ({ effect }) => effect.relationId === ask.relationId,
    );
    const read =
      action &&
      registeredSemanticQueryFromPinnedView(view, action.readBackQueryId);
    if (
      !action ||
      !read ||
      !UUID.test(ask.recordId) ||
      (ask.company !== null && !UUID.test(ask.company)) ||
      (typeof ask.to === 'string' && !UUID.test(ask.to))
    )
      return refused('unavailable');
    const scope = read.legalEntityScope;
    if (scope && ask.company === null) return refused('notFound');
    const found = await queryGateway
      .invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: read.queryId,
        arguments: {
          recordId: ask.recordId,
          relationTargets: [ask.relationId],
          ...(scope && {
            [scope.operand.parameterId]:
              scope.cardinality === 'exactlyOne' ? ask.company : [ask.company],
          }),
        },
      })
      .catch(() => null);
    const record = found?.records.find((r) => r.recordId === ask.recordId);
    if (!record || record.archived) return refused('notFound');
    if (!(await mayPress(view, action.operationId, ask.company)))
      return refused('notAllowed');
    const storage = await options.storage(view.release.releaseId);
    const relation = storage?.relations.find(
      (r) => r.relationId === ask.relationId,
    );
    if (!relation) return refused('unavailable');
    const now = record.relationLabels?.[ask.relationId]?.recordId ?? null;
    const about: About = {
      record: {
        entityId: ask.entityId,
        ...(await label(view, ask.entityId, ask.recordId, ask.company)),
      },
      relationId: ask.relationId,
      targetEntityId: relation.targetEntityId,
      required: !relation.relationColumn.nullable,
      from:
        now === null
          ? null
          : await label(view, relation.targetEntityId, now, ask.company),
    };
    if (!open(view, action, record))
      return {
        answer: { kind: 'refused', reason: 'stage', about } as LinkChangeAnswer,
      };
    return { action, record, about, now };
  };

  const asRefusal = async (
    view: RequestRuntimeView,
    ask: LinkChangeAsk,
    about: About,
    to: Side | null,
    change: LinkChange,
    error: unknown,
  ): Promise<LinkChangeAnswer> => {
    const refusal = refusalOf(error);
    if (!refusal) throw error;
    const base = { kind: 'refused', about, to } as const;
    const { code } = refusal;
    if (code === LINK_SET_REFUSALS.rests.code) {
      const rests: StandingRest[] = [];
      for (const one of change.found.rests ?? []) {
        const named =
          one.entityId && one.recordId
            ? await label(view, one.entityId, one.recordId, ask.company)
            : null;
        rests.push({
          how: one.how,
          ...(one.entityId && { entityId: one.entityId }),
          record: named && named.label !== UNOPENABLE_RECORD ? named : null,
        });
      }
      return { ...base, reason: 'rests', rests };
    }
    if (
      code === LINK_SET_REFUSALS.moved.code ||
      code === 'MODULE_REVISION_CONFLICT'
    )
      return { ...base, reason: 'moved' };
    if (code === LINK_SET_REFUSALS.unchanged.code)
      return { ...base, reason: 'already' };
    // The other rules of the design say in their own words what stands in the
    // way; a code nobody wrote a sentence for is no answer to a person.
    if (SAID.has(code) || refusal.message.includes(' '))
      return { ...base, reason: 'said', sentence: words(refusal) };
    throw error;
  };

  const write = (
    view: RequestRuntimeView,
    action: RegisteredRecordOperationDefinition,
    change: LinkChange,
    request: {
      readonly revision: number;
      readonly token: string;
      readonly key: string;
      readonly company: string | null;
    },
  ) =>
    runLinkChange(change, () =>
      operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: action.operationId,
          input: {
            recordId: change.recordId,
            expectedRevision: request.revision,
            target: change.target,
          },
          confirmationGrant: request.token,
          idempotencyKey: request.key,
        },
        mediation.issueInvocation(view, 'UI', request.company ?? undefined),
      ),
    );

  const preview = async (
    view: RequestRuntimeView,
    ask: LinkChangeAsk,
  ): Promise<LinkChangeAnswer> => {
    const seen = await look(view, ask);
    if ('answer' in seen) return seen.answer;
    const { action, record, about, now } = seen;
    if (ask.to === undefined) return { kind: 'choose', about };
    const target = ask.to;
    if (target === now) return { kind: 'refused', reason: 'already', about };
    const to =
      target === null
        ? null
        : await label(view, about.targetEntityId, target, ask.company);
    const input = {
      recordId: ask.recordId,
      expectedRevision: record.revision,
      target,
    };
    const change: LinkChange = {
      operationId: action.operationId,
      recordId: ask.recordId,
      target,
      agreed: null,
      found: {},
    };
    try {
      await write(view, action, change, {
        revision: record.revision,
        token: mediation.issueOrdinaryGrant(view, action.operationId, input),
        key: crypto.randomUUID(),
        company: ask.company,
      });
    } catch (error) {
      if (!change.done) return asRefusal(view, ask, about, to, change, error);
    }
    const { done } = change;
    // A look never ends as a write: the interpreter takes it back.
    if (!done) throw new Error('a look at a change of a link was not one');
    // The value a rule looked up is kept beside its field for the next time;
    // it says nothing to a person that the field itself does not.
    const beside = new Set(
      parsePinnedOperationCatalog(view.projections.operation.payload).flatMap(
        (op) =>
          'inputContract' in op
            ? startingValues(op.inputContract?.resolvedValues).flatMap(
                ({ referenceValueFieldId: kept }) =>
                  kept === undefined ? [] : [auditFieldId(kept)],
              )
            : [],
      ),
    );
    const own = done.changes.filter((one) => one.recordId === ask.recordId);
    const told = await tell(
      view,
      ask.company,
      { entityId: ask.entityId, recordId: ask.recordId },
      own
        .filter((one) => ![...beside].some((id) => one.fieldId.endsWith(id)))
        .map(({ fieldId, oldState, newState }) => ({
          fieldId,
          oldState: oldState as never,
          newState: newState as never,
        })),
    );
    const changes = told === 'withheld' ? null : told;
    return {
      kind: 'preview',
      about,
      to,
      changes,
      more:
        changes === null || changes.leftOut || own.length < done.changes.length,
      waits: done.waits,
      stops: done.stops,
      billed: action.effect.asks?.includes('billed') ?? false,
      confirmation: {
        token: mediation.issueOrdinaryGrant(view, action.operationId, input),
        digest: linkChangeDigest(
          { ...change, expectedRevision: record.revision },
          done,
        ),
        revision: record.revision,
      },
    };
  };

  return Object.freeze({
    preview,
    async confirm(
      view: RequestRuntimeView,
      ask: Parameters<LinkChangeGateway['confirm']>[1],
    ): Promise<LinkChangeAnswer> {
      const seen = await look(view, ask);
      if ('answer' in seen) return seen.answer;
      const { action, about, now } = seen;
      if (
        ask.to === undefined ||
        !UUID.test(ask.requestKey) ||
        !Number.isSafeInteger(ask.revision)
      )
        return { kind: 'refused', reason: 'unavailable' };
      const to =
        ask.to === null
          ? null
          : await label(view, about.targetEntityId, ask.to, ask.company);
      // A second press finds it done.
      if (ask.to === now) return { kind: 'refused', reason: 'already', about };
      await mediation.resolveConfirmationGrant(view, ask.token);
      const change: LinkChange = {
        operationId: action.operationId,
        recordId: ask.recordId,
        target: ask.to,
        agreed: ask.digest,
        found: {},
      };
      try {
        await write(view, action, change, {
          revision: ask.revision,
          token: ask.token,
          key: ask.requestKey,
          company: ask.company,
        });
      } catch (error) {
        return asRefusal(view, ask, about, to, change, error);
      }
      return { kind: 'changed', about, to };
    },
    async offered(
      view: RequestRuntimeView,
      record: SemanticRecordDto,
      company: string | null,
    ) {
      if (record.archived) return [];
      const found: string[] = [];
      for (const action of actions(view, record.entityId))
        if (
          open(view, action, record) &&
          (await mayPress(view, action.operationId, company))
        )
          found.push(action.effect.relationId!);
      return found;
    },
  });
}

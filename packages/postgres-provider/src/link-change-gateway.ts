/**
 * LINK-SET-LATER slice 3: "Change customer" on the page of a saved record.
 *
 * The review runs the write itself in a rehearsal (`link-change.ts`), so it
 * tells what the write does and not what another piece of code thinks it does.
 * It tells a person only what their own reads answer with; the yes is bound to
 * all of it. Confirmed, the write does exactly that again or nothing.
 *
 * A link that is only suggested from the one that changes (the salesperson who
 * decides who sees the record) is offered with it. The yes sets it by its own
 * operation, with its own right and its own line of history, in one commit.
 */
import type { Pool } from 'pg';

import type { RecordChanges } from '../../canonical-model/src/change-history.js';
import { followersOfLink } from '../../canonical-model/src/link-later.js';
import {
  startingValues,
  suggestedStarts,
} from '../../canonical-model/src/starting-value-schema.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  RecordFollowsRefusal,
  RecordFollowsReview,
} from '../../runtime/src/record-follows.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { roleReadsOfView } from '../../runtime/src/role-reads.js';
import {
  evaluateRegisteredOperationPrecondition,
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type RegisteredRecordOperationDefinition,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  MAXIMUM_RELATION_TARGETS,
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  agreedLinkChange,
  runLinkChange,
  sealLinkChange,
  type LinkChange,
} from './link-change.js';
import type { FoundRest } from './link-rests.js';
import {
  auditFieldId,
  LINK_SET_REFUSALS,
  MODULE_RUNTIME_READ_ROLE,
  ModuleRuntimeInterpreterError,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import {
  CHOSE_HIDDEN,
  linkOpens,
  namesOthers,
  passesDownBy,
  STANDS_IN_HIDDEN,
} from './link-change-rights.js';
import { proposedChangesRead } from './record-changes-read.js';
import {
  commitConfirmedSteps,
  rehearseConfirmedSteps,
  withConfirmedStepRequest,
} from './record-writer-transaction.js';
import {
  withoutReadSnapshot,
  withTrustedRequestRead,
} from './request-context.js';
import { filledSql, treeTypes } from './record-tree-walk.js';
import {
  pinnedRecordTrees,
  type BoundRecordTree,
} from '../../canonical-model/src/record-tree.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;

export interface LinkChangeAsk {
  readonly entityId: string;
  readonly recordId: string;
  readonly relationId: string;
  readonly company: string | null;
  /** Undefined: nothing chosen yet. Null: leave it empty. */
  readonly to?: string | null | undefined;
  /** A look only: what is suggested with it stays as it is. */
  readonly leave?: true | undefined;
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
      /** RECORD-TREE-3: the other places of a tree it stood in, that the same
       * yes empties: it stands in one place at a time. */
      readonly leaves: readonly {
        readonly relationId: string;
        readonly from: Side;
      }[];
      /** The trees it moves in, with everything that stands under it. */
      readonly trees: readonly string[];
      /** Something that can follow is kept from this person. Said by the
       * design and their rights, never by whether it changes. */
      readonly more: boolean;
      readonly waits: number;
      /** An approval that was used stays. */
      readonly agreed: boolean;
      readonly stops: number;
      readonly papers: number;
      /** The other links that go with it by the yes, or could. */
      readonly suggested: readonly {
        readonly relationId: string;
        readonly from: Side | null;
        readonly to: Side;
        readonly taken: boolean;
        /** It cannot change with this one, whoever asks. */
        readonly closed?: true;
      }[];
      /** Links that name what they named before. */
      readonly stays: readonly {
        readonly relationId: string;
        readonly now: Side;
      }[];
      /** The links that change and say who may open this record; and those of
       * them that also say it of what stands under it (`linkOpens`). */
      readonly opensFor: readonly string[];
      readonly opensUnder: readonly string[];
      /** What is done to the records that follow this one. */
      readonly followers: readonly string[];
      /** Bills go by this link: what they are worked out with follows then. */
      readonly billed: boolean;
      readonly confirmation: {
        readonly token: string;
        /** `sealLinkChange`: nothing hidden can be worked out from it. */
        readonly digest: string;
        readonly revision: number;
        /** What followers were read, by the link that sets them off. */
        readonly follows: readonly string[];
        /** The suggested links that go with it. */
        readonly takes: readonly string[];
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
      readonly follows: readonly string[];
      readonly takes: readonly string[];
      readonly requestKey: string;
    },
  ): Promise<LinkChangeAnswer>;
  /** The links of one record this person may change now, and what each names;
   * null where they may not open the record. */
  offered(
    view: never,
    ask: Pick<LinkChangeAsk, 'entityId' | 'recordId' | 'company'>,
  ): Promise<
    | readonly { readonly relationId: string; readonly now: string | null }[]
    | null
  >;
  /** Whether this person holds the right to change this link of the type;
   * without one, any of them. */
  may(
    view: never,
    entityId: string,
    company: string | null,
    relationId?: string,
  ): Promise<boolean>;
}

/** Codes of the writer whose own sentence a person can act on. */
const SAID = new Set<string>(
  Object.values(LINK_SET_REFUSALS).map(({ code }) => code),
);

/** The first of a kind in what an error was wrapped in. */
const within = <T>(
  error: unknown,
  kind: abstract new (...args: never[]) => T,
): T | null => {
  for (let e: unknown = error, depth = 0; e && depth < 5; depth++) {
    if (e instanceof kind) return e;
    e = (e as { cause?: unknown }).cause;
  }
  return null;
};
/** The write did something else than was read; all of it is undone. */
class LinkChangeMoved extends Error {}
/** One link of the press, and its operation. */
interface Press {
  /** Set when its operation went through whole. */
  through?: true;
  /** Of the record, when it was pressed. */
  revision?: number;
  readonly action: RegisteredRecordOperationDefinition;
  readonly change: LinkChange;
}
/** Of the records that follow nothing was read yet. */
const UNREAD = 'unread';
/** RECORD-TREE-3: why a record does not leave a place of a tree. */
const TREE_PLACE = {
  kept: 'It stands in a record that you may not open, so you cannot move it. Ask somebody who may.',
  stays:
    'It stands in another place of this tree, by a link that you cannot change here. That one has to be emptied first.',
} as const;
/** What a read may be asked of at once. */
const LINKS_AT_ONCE = MAXIMUM_RELATION_TARGETS;
const words = (error: ModuleRuntimeInterpreterError) =>
  error.message.replace(`${error.code}: `, '');

type Naming = (
  relationIds: readonly string[],
) => Promise<SemanticRecordDto | undefined>;
/** The link itself and what is suggested with it. */
const MOST_LINKS = 32;

/** A link that names what this person may not open, before and after, would
 * only tell that the two are not the same. */
const withoutUnopenable = (told: RecordChanges): RecordChanges => {
  const unopenable = (side: unknown) =>
    (side as { text?: unknown } | null)?.text === UNOPENABLE_RECORD;
  return {
    ...told,
    changes: told.changes.filter(
      ({ what }) =>
        what.kind !== 'value' ||
        !(unopenable(what.from) || unopenable(what.to)) ||
        ![what.from, what.to].every(
          (side) => side === null || unopenable(side),
        ),
    ),
  };
};

export function createLinkChangeGateway(options: {
  readonly pool: Pool;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility' | 'suggestLinks'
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

  /** A live record as this person reads it, with what some of its links name. */
  const readOwn = async (
    view: RequestRuntimeView,
    { readBackQueryId }: RegisteredRecordOperationDefinition,
    ask: Pick<LinkChangeAsk, 'recordId' | 'company'>,
    links: readonly RegisteredRecordOperationDefinition[],
  ) => {
    const read = registeredSemanticQueryFromPinnedView(view, readBackQueryId);
    const scope = read?.legalEntityScope;
    if (!read || !UUID.test(ask.recordId) || (scope && ask.company === null))
      return null;
    const record = (
      await queryGateway
        .invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: read.queryId,
          arguments: {
            recordId: ask.recordId,
            relationTargets: links.map(({ effect }) => effect.relationId!),
            ...(scope && {
              [scope.operand.parameterId]:
                scope.cardinality === 'exactlyOne'
                  ? ask.company
                  : [ask.company],
            }),
          },
        } as never)
        .catch((error: unknown) => {
          if (uncertainFailure(error)) throw error;
          return null;
        })
    )?.records.find(({ recordId }) => recordId === ask.recordId);
    return record && !record.archived ? record : null;
  };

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
    const naming = async (relationIds: readonly string[]) =>
      (
        await queryGateway
          .invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: read.queryId,
            arguments: {
              recordId: ask.recordId,
              relationTargets: relationIds,
              ...(scope && {
                [scope.operand.parameterId]:
                  scope.cardinality === 'exactlyOne'
                    ? ask.company
                    : [ask.company],
              }),
            },
          })
          .catch(() => null)
      )?.records.find((r) => r.recordId === ask.recordId);
    const record = await naming([ask.relationId]);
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
    // RECORD-TREE-6: where a role sees only its own of what this link names, a
    // place it may not open is none it can choose; and where what is own passes
    // down by the link, nobody takes a record out of one they may not open.
    const roles = roleReadsOfView(view);
    const passes = passesDownBy(view, ask.relationId);
    const hidden = (side: Side | null) => side?.label === UNOPENABLE_RECORD;
    const said = (sentence: string) => ({
      answer: {
        kind: 'refused',
        reason: 'said',
        about,
        sentence,
      } as LinkChangeAnswer,
    });
    // A record that is not theirs reads as an empty link, so that is asked first.
    if (namesOthers(record, ask.relationId) || (passes && hidden(about.from)))
      return said(STANDS_IN_HIDDEN);
    if (
      typeof ask.to === 'string' &&
      (passes ||
        roles.some(
          ({ entityId, own }) => own && entityId === relation.targetEntityId,
        )) &&
      hidden(await label(view, relation.targetEntityId, ask.to, ask.company))
    )
      return said(CHOSE_HIDDEN);
    if (!open(view, action, record))
      return {
        answer: { kind: 'refused', reason: 'stage', about } as LinkChangeAnswer,
      };
    return { action, record, about, now, naming, storage: storage! };
  };

  const asRefusal = async (
    view: RequestRuntimeView,
    ask: LinkChangeAsk,
    about: About,
    to: Side | null,
    change: LinkChange,
    error: unknown,
  ): Promise<LinkChangeAnswer> => {
    const base = { kind: 'refused', about, to } as const;
    if (within(error, LinkChangeMoved) || within(error, RecordFollowsReview))
      return { ...base, reason: 'moved' };
    const follower = within(error, RecordFollowsRefusal);
    if (follower)
      return { ...base, reason: 'said', sentence: follower.sentence };
    const refusal = within(error, ModuleRuntimeInterpreterError);
    if (!refusal) throw error;
    const { code } = refusal;
    if (code === LINK_SET_REFUSALS.rests.code) {
      const rests: StandingRest[] = [];
      for (const one of change.rests ?? []) {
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
    if (code === 'MODULE_REVISION_CONFLICT')
      return { ...base, reason: 'moved' };
    if (code === LINK_SET_REFUSALS.unchanged.code)
      return { ...base, reason: 'already' };
    // The other rules of the design say in their own words what stands in the
    // way; a code nobody wrote a sentence for is no answer to a person.
    if (SAID.has(code) || refusal.message.includes(' '))
      return { ...base, reason: 'said', sentence: words(refusal) };
    throw error;
  };

  const pressOf = (
    action: RegisteredRecordOperationDefinition,
    recordId: string,
    target: string | null,
    look: boolean,
  ): Press => ({
    action,
    change: { operationId: action.operationId, recordId, target, look },
  });

  /** The links by which a record stands somewhere in these trees, as stored. */
  const storedPlaces = (
    view: RequestRuntimeView,
    ask: LinkChangeAsk,
    storage: StorageTargetPayloadV1,
    trees: readonly BoundRecordTree[],
  ): Promise<readonly string[]> =>
    withTrustedRequestRead(
      options.pool,
      trustedContextForRequestRuntimeView(view),
      (client, snapshot) => {
        const read = async () => {
          const found = new Set<string>();
          for (const tree of trees) {
            const type = treeTypes(storage, tree).find(
              ({ entityId }) => entityId === ask.entityId,
            )!;
            const { rows } = await client.query<{ above: (string | null)[] }>(
              filledSql(type, '$1::uuid', '$2::uuid'),
              [ask.recordId, type.company === null ? null : ask.company],
            );
            for (const { above } of rows)
              for (const [k, { relationId }] of type.links.entries())
                if (above[k]) found.add(relationId);
          }
          return [...found].sort();
        };
        return snapshot ? read() : withModuleRuntimeRole(client, read);
      },
      MODULE_RUNTIME_READ_ROLE,
    );

  /** RECORD-TREE-3: the presses that empty the other places of a record in the
   * trees it is moved in, or why it stays. A move out of or into a record this
   * person may not open is no move of theirs. */
  const leavesFor = async (
    view: RequestRuntimeView,
    ask: LinkChangeAsk,
    seen: {
      readonly naming: Naming;
      readonly storage: StorageTargetPayloadV1;
    },
    to: Side | null,
    look: boolean,
  ): Promise<
    | { readonly refused: string }
    | {
        readonly presses: readonly Press[];
        readonly places: Extract<
          LinkChangeAnswer,
          { kind: 'preview' }
        >['leaves'];
        readonly trees: readonly string[];
      }
  > => {
    const trees = pinnedRecordTrees(view.projections.surface.payload).filter(
      ({ links }) =>
        links.some(({ relationId }) => relationId === ask.relationId),
    );
    if (!trees.length) return { presses: [], places: [], trees: [] };
    if (to?.label === UNOPENABLE_RECORD)
      return { refused: LINK_SET_REFUSALS.unavailable.message };
    // What is stored: a place that is kept from this person reads as empty.
    const stands = await storedPlaces(view, ask, seen.storage, trees);
    const own = actions(view, ask.entityId);
    const presses: Press[] = [];
    const places: { relationId: string; from: Side }[] = [];
    for (let at = 0; at < stands.length; at += LINKS_AT_ONCE) {
      const some = stands.slice(at, at + LINKS_AT_ONCE);
      const names = (await seen.naming(some))?.relationLabels;
      for (const relationId of some) {
        const now = names?.[relationId]?.recordId;
        const relation = seen.storage.relations.find(
          (one) => one.relationId === relationId,
        )!;
        const from =
          now && (await label(view, relation.targetEntityId, now, ask.company));
        if (!from || from.label === UNOPENABLE_RECORD)
          return { refused: TREE_PLACE.kept };
        if (!to || relationId === ask.relationId) continue;
        const by = own.find(({ effect }) => effect.relationId === relationId);
        if (
          !by ||
          !relation.relationColumn.nullable ||
          !(await mayPress(view, by.operationId, ask.company))
        )
          return { refused: TREE_PLACE.stays };
        presses.push(pressOf(by, ask.recordId, null, look));
        places.push({ relationId, from });
      }
    }
    const changed = new Set([
      ask.relationId,
      ...places.map(({ relationId }) => relationId),
    ]);
    // A place it leaves may stand in one more tree: it goes out of that too.
    return {
      presses,
      places,
      trees: pinnedRecordTrees(view.projections.surface.payload)
        .filter(({ links }) =>
          links.some(({ relationId }) => changed.has(relationId)),
        )
        .map(({ label: called }) => called),
    };
  };
  /** The trees a link moves the record in that is only suggested with the chosen
   * one; null where it stays as it is. Nobody chose that place, so it goes out of
   * no record that is kept from this person, and leaves no other place. */
  const suggestedMove = async (
    view: RequestRuntimeView,
    ask: LinkChangeAsk,
    seen: Parameters<typeof leavesFor>[2],
    one: { readonly relationId: string; readonly to: string },
  ): Promise<readonly string[] | null> => {
    const type = seen.storage.relations.find(
      ({ relationId }) => relationId === one.relationId,
    )!.targetEntityId;
    const moved = await leavesFor(
      view,
      { ...ask, relationId: one.relationId, to: one.to },
      seen,
      await label(view, type, one.to, ask.company),
      true,
    );
    return 'refused' in moved || moved.presses.length ? null : moved.trees;
  };

  /** Every link of the press, in one transaction that ends as `through` says. */
  const press = (
    view: RequestRuntimeView,
    ask: LinkChangeAsk,
    presses: readonly Press[],
    through: typeof commitConfirmedSteps,
    request: {
      readonly revision: number;
      readonly token: string | null;
      readonly key: string;
      readonly follows: readonly string[];
    },
    after: () => void,
    /** Which press is the person's own: those before it empty other places. */
    lead = 0,
  ) =>
    withoutReadSnapshot(() =>
      through(
        options.pool,
        trustedContextForRequestRuntimeView(view),
        request.key,
        async () => {
          let { revision } = request;
          for (const [at, one] of presses.entries()) {
            const { action, change } = one;
            one.revision = revision;
            const input = {
              recordId: change.recordId,
              expectedRevision: revision,
              target: change.target,
            };
            const run = (
              own: RequestRuntimeView,
              token: string | null,
              key: string,
            ) =>
              runLinkChange(change, () =>
                operationGateway.invoke(
                  own,
                  {
                    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId: action.operationId,
                    input,
                    confirmationGrant:
                      token ??
                      mediation.issueOrdinaryGrant(
                        own,
                        action.operationId,
                        input,
                      ),
                    idempotencyKey: key,
                  },
                  mediation.issueInvocation(
                    own,
                    'UI',
                    ask.company ?? undefined,
                    undefined,
                    request.follows[at] || undefined,
                  ),
                ),
              );
            // One is the person's own press; what goes with it is a request of
            // its own in the same commit.
            const done =
              at === lead
                ? await run(view, request.token, request.key)
                : await withConfirmedStepRequest(
                    view,
                    crypto.randomUUID(),
                    (child) => run(child, null, crypto.randomUUID()),
                  );
            if (!change.done || !done.readBack)
              throw new Error('a change of a link did not say what it did');
            revision = done.readBack.revision;
            presses[at]!.through = true;
          }
          after();
        },
      ),
    );

  /** Links that are only suggested from the one that changes: whom the new
   * one names, as this person may read it. */
  const suggestedWith = async (
    view: RequestRuntimeView,
    ask: LinkChangeAsk,
    seen: { readonly naming: Naming },
  ) => {
    const create = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find(
      (op): op is RegisteredRecordOperationDefinition =>
        op.lifecycle === 'active' &&
        op.effect.kind === 'createRecordEffect' &&
        op.effect.entity.targetId === ask.entityId,
    );
    const rules = suggestedStarts(create?.inputContract).filter(
      // The first place that has a value counts: only where this link is it.
      ({ places, remembers }) =>
        !remembers && places?.[0]?.relationId === ask.relationId,
    );
    if (!create || !rules.length || !ask.to) return [];
    const found = await operationGateway.suggestLinks(
      view,
      create.operationId,
      { [ask.relationId]: ask.to },
      ask.company,
    );
    const out = [];
    for (const rule of rules) {
      const one = found.find(({ relationId }) => relationId === rule.fieldId);
      if (!one) continue;
      const record = await seen.naming([one.relationId]);
      // A record that is not theirs is not empty: nothing is suggested there.
      if (!record || namesOthers(record, one.relationId)) continue;
      const from = record.relationLabels?.[one.relationId]?.recordId ?? null;
      if (from !== one.recordId)
        out.push({ relationId: one.relationId, from, to: one.recordId });
    }
    return out;
  };

  const preview = async (
    view: RequestRuntimeView,
    ask: LinkChangeAsk,
  ): Promise<LinkChangeAnswer> => {
    const seen = await look(view, ask);
    if ('answer' in seen) return seen.answer;
    const { action, record, about, now, storage } = seen;
    if (ask.to === undefined) return { kind: 'choose', about };
    const target = ask.to;
    if (target === now) return { kind: 'refused', reason: 'already', about };
    const to =
      target === null
        ? null
        : await label(view, about.targetEntityId, target, ask.company);
    const leaves = await leavesFor(view, ask, seen, to, true);
    if ('refused' in leaves)
      return {
        kind: 'refused',
        reason: 'said',
        about,
        to,
        sentence: leaves.refused,
      };
    const lead = leaves.presses.length;
    const offers = (await suggestedWith(view, ask, seen)).filter(
      ({ relationId }) =>
        !leaves.places.some((one) => one.relationId === relationId),
    );
    const own = actions(view, ask.entityId);
    const closed = new Set<string>();
    const suggestedIn = new Map<string, readonly string[]>();
    for (const offer of offers) {
      const { relationId } = offer;
      const moves = await suggestedMove(view, ask, seen, offer);
      if (moves) suggestedIn.set(relationId, moves);
      else closed.add(relationId);
      const by = own.find(({ effect }) => effect.relationId === relationId);
      if (!by || !(await mayPress(view, by.operationId, ask.company)))
        closed.add(relationId);
    }
    let presses: readonly Press[] = [];
    const followers: RecordFollowsReview[] = [];
    /** By press: what is said to have been read of the records that follow. */
    const asks: string[] = [];
    // Once more for each thing that is only found by trying: a suggested link
    // that may not change here, and records that follow.
    for (let tries = 0; ; tries++) {
      presses = [
        ...leaves.presses.map((one) =>
          pressOf(one.action, ask.recordId, null, true),
        ),
        pressOf(action, ask.recordId, target, true),
        ...offers.flatMap((one) => {
          const by = own.find(
            ({ effect }) => effect.relationId === one.relationId,
          );
          return by && !ask.leave && !closed.has(one.relationId)
            ? [pressOf(by, ask.recordId, one.to, true)]
            : [];
        }),
      ];
      try {
        await press(
          view,
          ask,
          presses,
          rehearseConfirmedSteps,
          {
            revision: record.revision,
            token: null,
            key: crypto.randomUUID(),
            follows: asks,
          },
          () => undefined,
          lead,
        );
        break;
      } catch (error) {
        const at = presses.findIndex((one) => !one.through);
        const following = within(error, RecordFollowsReview);
        if (at >= 0 && following && tries < 8) {
          followers[at] = following;
          asks[at] = following.digest;
          continue;
        }
        // Followers do nothing in a commit whose page did not show them: this
        // one will, so they are asked what they would do.
        if (at >= 0 && !asks[at] && within(error, RecordFollowsRefusal)) {
          asks[at] = UNREAD;
          continue;
        }
        const refused = presses[at];
        if (at > lead && within(error, ModuleRuntimeInterpreterError)) {
          closed.add(refused!.action.effect.relationId!);
          continue;
        }
        const stopped = at >= 0 && at < lead ? at : lead;
        return asRefusal(view, ask, about, to, presses[stopped]!.change, error);
      }
    }
    // The value a rule looked up is kept beside its field for the next time;
    // it says nothing to a person that the field itself does not.
    const catalog = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    );
    const beside = new Set(
      catalog.flatMap((op) =>
        'inputContract' in op
          ? startingValues(op.inputContract?.resolvedValues).flatMap(
              ({ referenceValueFieldId: kept }) =>
                kept === undefined ? [] : [auditFieldId(kept)],
            )
          : [],
      ),
    );
    const changed = presses.flatMap(({ change }) => change.done!.changes);
    const types = new Set([
      ask.entityId,
      ...storage.relations.flatMap((one) =>
        one.ownership === 'parentScopedChild' &&
        one.targetEntityId === ask.entityId
          ? [one.sourceEntityId]
          : [],
      ),
    ]);
    const told = await tell(
      view,
      ask.company,
      { entityId: ask.entityId, recordId: ask.recordId },
      {
        changes: changed
          .filter(
            (one) =>
              one.recordId === ask.recordId &&
              ![...beside].some((id) => one.fieldId.endsWith(id)),
          )
          .map(({ fieldId, oldState, newState }) => ({
            fieldId,
            oldState: oldState as never,
            newState: newState as never,
          })),
        follows: new Set(
          presses.flatMap(({ action: { effect } }) => [
            ...followersOfLink(catalog, effect.relationId!, types),
          ]),
        ),
      },
    );
    const changes = told === 'withheld' ? null : withoutUnopenable(told);
    const takes = new Map(
      presses.map(({ action: { effect }, change }) => [
        effect.relationId!,
        change.target,
      ]),
    );
    const suggested = [];
    for (const one of offers) {
      const type = storage.relations.find(
        ({ relationId }) => relationId === one.relationId,
      )!.targetEntityId;
      suggested.push({
        relationId: one.relationId,
        from: one.from ? await label(view, type, one.from, ask.company) : null,
        to: await label(view, type, one.to, ask.company),
        taken: takes.has(one.relationId),
        ...(closed.has(one.relationId) && { closed: true as const }),
      });
    }
    const sum = (
      of: (done: NonNullable<LinkChange['done']>) => number,
      some = presses,
    ) => some.reduce((all, { change }) => all + of(change.done!), 0);
    /** What the move itself did, with the places it left. */
    const moves = presses.slice(0, lead + 1);
    return {
      kind: 'preview',
      about,
      to,
      changes: changes && { ...changes, leftOut: false },
      more: told === 'withheld' || told.unseen === true,
      leaves: leaves.places,
      trees: [
        ...new Set([
          ...leaves.trees,
          ...[...takes.keys()].flatMap((id) => suggestedIn.get(id) ?? []),
        ]),
      ],
      waits: sum((done) => done.waits, moves),
      agreed: moves.some(({ change }) => change.done!.agreed),
      stops: sum((done) => done.stops),
      papers: sum((done) => done.papers, moves),
      suggested,
      stays: await staysOf(view, ask, seen, [
        ...takes.keys(),
        ...changed.map(({ fieldId }) => fieldId),
      ]),
      ...linkOpens(view, [...takes.keys()]),
      followers: followers.flatMap((one) => one?.sentences ?? []),
      billed: moves.some(({ action: { effect } }) =>
        effect.asks?.includes('billed'),
      ),
      confirmation: {
        token: mediation.issueOrdinaryGrant(view, action.operationId, {
          recordId: ask.recordId,
          expectedRevision: presses[lead]!.revision!,
          target,
        }),
        digest: sealLinkChange(
          view.principalId,
          presses.map(({ change }) => change),
          record.revision,
        ),
        revision: record.revision,
        follows: presses.map((_one, at) => followers[at]?.digest ?? ''),
        takes: presses
          .slice(lead + 1)
          .map(({ action: { effect } }) => effect.relationId!),
      },
    };
  };

  /** What the record's other links name, and go on naming. */
  const staysOf = async (
    view: RequestRuntimeView,
    ask: LinkChangeAsk,
    seen: { readonly naming: Naming; readonly storage: StorageTargetPayloadV1 },
    gone: readonly string[],
  ) => {
    const left = seen.storage.relations.filter(
      (one) =>
        one.sourceEntityId === ask.entityId &&
        one.ownership !== 'parentScopedChild' &&
        !gone.includes(one.relationId) &&
        !gone.includes(auditFieldId(one.relationId)),
    );
    const out: { relationId: string; now: Side }[] = [];
    for (let at = 0; at < left.length; at += LINKS_AT_ONCE) {
      const some = left.slice(at, at + LINKS_AT_ONCE);
      const names = (await seen.naming(some.map((one) => one.relationId)))
        ?.relationLabels;
      for (const { relationId, targetEntityId } of some) {
        const id = names?.[relationId]?.recordId;
        if (id)
          out.push({
            relationId,
            now: await label(view, targetEntityId, id, ask.company),
          });
      }
    }
    return out;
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
        !Number.isSafeInteger(ask.revision) ||
        ask.takes.length > MOST_LINKS
      )
        return { kind: 'refused', reason: 'unavailable' };
      const to =
        ask.to === null
          ? null
          : await label(view, about.targetEntityId, ask.to, ask.company);
      // A second press finds it done.
      if (ask.to === now) return { kind: 'refused', reason: 'already', about };
      await mediation.resolveConfirmationGrant(view, ask.token);
      const own = actions(view, ask.entityId);
      const leaves = await leavesFor(view, ask, seen, to, false);
      if ('refused' in leaves) return { kind: 'refused', reason: 'moved' };
      const lead = leaves.presses.length;
      const presses = [
        ...leaves.presses,
        pressOf(action, ask.recordId, ask.to, false),
      ];
      // Those that were read; the seal says whom each of them named.
      if (ask.takes.length)
        for (const one of await suggestedWith(view, ask, seen)) {
          const by = own.find(
            ({ effect }) => effect.relationId === one.relationId,
          );
          if (
            by &&
            ask.takes.includes(one.relationId) &&
            (await mayPress(view, by.operationId, ask.company)) &&
            (await suggestedMove(view, ask, seen, one))
          )
            presses.push(pressOf(by, ask.recordId, one.to, false));
        }
      try {
        await press(
          view,
          ask,
          presses,
          commitConfirmedSteps,
          {
            revision: ask.revision,
            token: ask.token,
            key: ask.requestKey,
            follows: ask.follows,
          },
          // At the very end, before the commit: exactly what was read.
          () => {
            if (
              !agreedLinkChange(
                view.principalId,
                presses.map(({ change }) => change),
                ask.revision,
                ask.digest,
              )
            )
              throw new LinkChangeMoved();
          },
          lead,
        );
      } catch (error) {
        const at = presses.findIndex((one) => !one.through);
        const stopped = at >= 0 && at < lead ? at : lead;
        return asRefusal(view, ask, about, to, presses[stopped]!.change, error);
      }
      return { kind: 'changed', about, to };
    },
    async offered(
      view: RequestRuntimeView,
      ask: Parameters<LinkChangeGateway['offered']>[1],
    ) {
      const own = actions(view, ask.entityId);
      if (!own.length) return [];
      const found: { relationId: string; now: string | null }[] = [];
      // One read of the record for all of them, as many names as it takes.
      for (let at = 0; at < own.length; at += LINKS_AT_ONCE) {
        const some = own.slice(at, at + LINKS_AT_ONCE);
        const record = await readOwn(view, some[0]!, ask, some);
        if (!record) return null;
        for (const action of some)
          if (
            !namesOthers(record, action.effect.relationId!) &&
            open(view, action, record) &&
            (await mayPress(view, action.operationId, ask.company))
          )
            found.push({
              relationId: action.effect.relationId!,
              now:
                record.relationLabels?.[action.effect.relationId!]?.recordId ??
                null,
            });
      }
      return found;
    },
    async may(
      view: RequestRuntimeView,
      entityId: string,
      company: string | null,
      relationId?: string,
    ) {
      for (const { operationId, effect } of actions(view, entityId))
        if (
          (relationId === undefined || effect.relationId === relationId) &&
          (await mayPress(view, operationId, company))
        )
          return true;
      return false;
    },
  });
}

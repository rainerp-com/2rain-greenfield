import {
  compiledLinkedSteps,
  type LinkedStepProblem,
} from '../../canonical-model/src/linked-step.js';
import { lineTransitionGuards } from '../../canonical-model/src/line-rows.js';
import { compiledApprovalBindings } from '../../canonical-model/src/move-approval.js';
import {
  customerDecisionBypassesRule,
  POSTING_RULE_LINKED_STEP_REFUSAL,
} from '../../canonical-model/src/posting-rule.js';
import type { StorageTargetPayloadV1 } from './storage.js';

/**
 * LINKED-STEP-MOVE (note §2 M7-M11, amendments 2, 6, 10): the rules that need
 * the whole revision. The definition-level M1-M4 are `linkableMove`.
 */
export interface LinkedMoveContext {
  /** Operations bound to progress (`bindProgress`), by id. */
  readonly progressOperationIds: ReadonlySet<string>;
  /** The full revision, for line guards, approvals and customer links. */
  readonly revision: unknown;
}

/** M8: operation keys that write outside the state move (0127's list). */
const MOVE_STEP_REFUSED_KEYS = [
  'booking',
  'changeApproval',
  'stagedChangeWriter',
  'custody',
  'stockBinding',
  'documentPosting',
] as const;

type CustomerLink = {
  readonly entityId?: string;
  readonly purpose?: {
    readonly kind?: string;
    readonly approveOperationId?: string;
    readonly declineOperationId?: string;
  };
};

function linkedMoveProblem(
  revision: Parameters<typeof compiledLinkedSteps>[0],
  compiled: ReturnType<typeof compiledLinkedSteps>,
  context: LinkedMoveContext | undefined,
): LinkedStepProblem {
  const full = (context?.revision ?? revision) as Record<string, unknown>;
  const links = (
    Array.isArray(full.customerLinks) ? full.customerLinks : []
  ) as readonly CustomerLink[];
  const decided = new Set(
    links.flatMap((link) =>
      link.purpose?.kind === 'decide'
        ? [link.purpose.approveOperationId, link.purpose.declineOperationId]
        : [],
    ),
  );
  for (const [operationId, ends] of compiled.endpoints) {
    // M10 (amendment 6), every linked step: the stepped move is pressed by a
    // person only — never a customer's Decide move, never moved by a
    // capability declaring its edge (either would move A with no review).
    if (
      decided.has(operationId) ||
      revision.operations.some(
        (op) =>
          op.lifecycle !== 'retired' &&
          op.effect.kind === 'registeredCapabilityEffect' &&
          (
            (
              op.effect as {
                readonly transitions?: readonly { readonly targetId: string }[];
              }
            ).transitions ?? []
          ).some((t) => t.targetId === ends.transitionId),
      )
    )
      return {
        subject: operationId,
        rule: 'A move that does a linked step is pressed by a person only.',
      };
    // STEPS-1 (c): an action runs its button's own operation, whole.
    if (ends.operationKind !== 'move') continue;
    const target = ends.stepOperationId;
    const operation = revision.operations.find(
      (op) => op.operationId === target,
    ) as (Record<string, unknown> & { operationId: string }) | undefined;
    // M7 (amendment 2a): progress is applied after the receipt by hand; the
    // step does not, so the move is refused rather than run without it.
    if (context?.progressOperationIds.has(target))
      return {
        subject: operationId,
        rule: 'A move that records progress cannot be a linked step yet.',
      };
    // M8 (amendment 2b): the 0127 list of bindings that are not an ordinary
    // move. Guards and formula rules bound to the move are allowed: they run.
    if (
      !operation ||
      MOVE_STEP_REFUSED_KEYS.some((key) => key in operation) ||
      compiledApprovalBindings(
        full as unknown as Parameters<typeof compiledApprovalBindings>[0],
      ).changes.has(target)
    )
      return {
        subject: operationId,
        rule: 'A move that also books, posts, stages or moves stock cannot be a linked step.',
      };
    // POSTING-RULES-2 (batch-246 review H1): the step runs B's move without
    // the posting kernel, so it may not take a posting rule's post or reverse
    // step on B's type nor move B into or out of the rule's posted state. The
    // package compiles whole, so a rule added after the step is refused too.
    if (
      customerDecisionBypassesRule(
        full as unknown as Parameters<typeof customerDecisionBypassesRule>[0],
        ends.targetEntityId,
        [target],
      ) !== undefined
    )
      return { subject: operationId, rule: POSTING_RULE_LINKED_STEP_REFUSAL };
    // linkableMove: no parent states (a line move checks its header's state).
    if (
      lineTransitionGuards(
        full as unknown as Parameters<typeof lineTransitionGuards>[0],
      ).has(target)
    )
      return {
        subject: operationId,
        rule: 'A move on a line cannot be a linked step yet.',
      };
    // M9 (amendment 2c): staff completing A would decide in the customer's
    // place.
    if (decided.has(target))
      return {
        subject: operationId,
        rule: 'A move a customer decides on a link cannot be a linked step.',
      };
    // M11 (amendment 10, MQ6 default): moving B bumps its revision and ends an
    // open signature or decision link silently.
    if (
      links.some(
        (link) =>
          link.entityId === ends.targetEntityId &&
          (link.purpose?.kind === 'sign' || link.purpose?.kind === 'decide'),
      )
    )
      return {
        subject: operationId,
        rule: 'A linked step cannot move a record type customers sign or decide on, yet.',
      };
  }
  return null;
}

/**
 * LINKED-STEP S1 admission (note §2 "Which links qualify", rules 1-7). The
 * definition-level rules are `compiledLinkedSteps`; this adds the two the
 * storage plan decides:
 *
 * 3. Company match: the move's record type and the linked type are both
 *    company-owned, and the link's foreign key carries the company (as
 *    `companyScopedTargetColumn` reads it at run time). A shared type on
 *    either side is refused in S1.
 * 1. (second sentence) The move's own arguments may not write the link
 *    column (nor the company it carries): the step is found by the stored
 *    link, and a move that rewrote it would review one record and step on
 *    another.
 * 5. No shared ownership tree with the linked type or the booked resource
 *    type: `booking_apply` locks the union of the owner's and the resource's
 *    ownership trees FOR UPDATE (0056), and the move holds its own record's
 *    owning ancestors FOR SHARE, so the trees must be disjoint.
 */
export function linkedStepProblem(
  revision: Parameters<typeof compiledLinkedSteps>[0],
  storage: StorageTargetPayloadV1 | undefined,
  moveContext?: LinkedMoveContext,
): LinkedStepProblem {
  const compiled = compiledLinkedSteps(revision);
  if (compiled.problem) return compiled.problem;
  if (compiled.endpoints.length === 0) return null;
  const moveProblem = linkedMoveProblem(revision, compiled, moveContext);
  if (moveProblem) return moveProblem;
  if (!storage)
    return {
      subject: compiled.endpoints[0]![0],
      rule: 'A linked step needs stored record types.',
    };
  const entities = new Map(storage.entities.map((e) => [e.entityId, e]));
  const owners = new Map<string, string[]>();
  for (const relation of storage.relations)
    if (relation.ownership === 'parentScopedChild')
      owners.set(relation.sourceEntityId, [
        ...(owners.get(relation.sourceEntityId) ?? []),
        relation.targetEntityId,
      ]);
  const tree = (entityId: string): Set<string> => {
    const seen = new Set<string>();
    const walk = (id: string) => {
      if (seen.has(id)) return;
      seen.add(id);
      for (const parent of owners.get(id) ?? []) walk(parent);
    };
    walk(entityId);
    return seen;
  };
  for (const [operationId, ends] of compiled.endpoints) {
    // STEPS-1 (c): a step on the moved record itself joins no two records; it
    // needs only that the record belongs to a company.
    if (ends.relationId === undefined) {
      if (entities.get(ends.sourceEntityId)?.legalEntity) continue;
      return {
        subject: operationId,
        rule: 'A step needs a record type that belongs to one company.',
      };
    }
    const source = entities.get(ends.sourceEntityId);
    const target = entities.get(ends.targetEntityId);
    const relation = storage.relations.find(
      (r) => r.relationId === ends.relationId,
    );
    const sourceCompany = source?.legalEntity?.column;
    const targetCompany = target?.legalEntity?.column;
    if (
      !source ||
      !target ||
      !relation ||
      !sourceCompany ||
      !targetCompany ||
      !relation.foreignKey.sourceColumns.includes(sourceCompany) ||
      !relation.foreignKey.targetColumns.includes(targetCompany)
    )
      return {
        subject: operationId,
        rule: 'A linked step joins two record types that belong to one company, through a link that carries the company.',
      };
    const linkColumns = new Set(relation.foreignKey.sourceColumns);
    if (
      ends.argumentFieldIds.some((fieldId) =>
        source.columns.some(
          (column) =>
            column.canonicalFieldId === fieldId &&
            linkColumns.has(column.physicalName),
        ),
      )
    )
      return {
        subject: operationId,
        rule: 'A move with a linked step cannot change the link the step follows.',
      };
    // LOST-UNIT-2: a line and its record are one tree, and the list locks them
    // in its order, the line first; no other link leads into it.
    if (ends.above) continue;
    const own = tree(ends.sourceEntityId);
    const theirs = new Set([
      ...tree(ends.targetEntityId),
      ...tree(ends.resourceEntityId),
    ]);
    if ([...own].some((id) => theirs.has(id)))
      return {
        subject: operationId,
        rule: 'A linked step cannot reach a record type that shares an owner with the moved record type.',
      };
  }
  return null;
}

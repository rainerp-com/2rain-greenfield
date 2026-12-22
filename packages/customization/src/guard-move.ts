/**
 * CROSS-RECORD-RULES S1 (design note §2): `guardMove`, a move that waits for
 * a linked record. The member is a Customize block with no runtime concept of
 * its own: it compiles to ONE X3 `formulaRules` guard bound to every active
 * move into the action's target state (X3 A3), TRUE-only, whose predicate is
 * "the record this one links to through `link` is in one of `states`" (a
 * one-hop lifecycle-state path operand, X3 A8). Only `linkedIn` is in S1;
 * `everyIn`, `noneIn` and `ownIn` are S2.
 *
 * The rule ID is derived once from the authored state at apply
 * (`<ns>:rule.custom_guard_<type>_<action>_<n>`), so a replay of the same chain
 * derives the same ID; the runtime recognises a guard this member wrote by that
 * prefix and only then names the blocking record (note §2.5, A8).
 */
import { z } from 'zod';

import { VALIDATION_NODE_VERSION } from '../../canonical-model/src/formula-validation.js';
import { guardableMachineIds } from '../../compiler/src/workflows.js';
import {
  type Json,
  type Outcome,
  localOf,
  namespaceOf,
  refusal,
  slug,
} from './apply/shared.js';

const canonicalId = z.string().min(1).max(180);
const label = z.string().trim().min(1).max(80);

export const GUARD_MOVE_REQUIREMENT_KINDS = ['linkedIn'] as const;

export const GuardMovePatch = z.strictObject({
  kind: z.literal('guardMove'),
  /** The record type whose move is guarded. */
  entity: canonicalId,
  /** A declared move label of the type; every move into its target state is bound. */
  action: label,
  requires: z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('linkedIn'),
      /** A link (relation ID) from the type to a record type with stages. */
      link: canonicalId,
      /** Stage labels of the linked record type. */
      states: z.array(label).min(1).max(12),
    }),
  ]),
  /** The owner's own sentence; replaces the default (note §2.5). */
  message: z.string().trim().min(1).max(240).optional(),
});
export type GuardMovePatch = z.infer<typeof GuardMovePatch>;

/** The prefix of every rule ID this member derives (runtime marker). */
export const GUARD_MOVE_RULE_LOCAL_PREFIX = 'rule.custom_guard_';

type Row = Record<string, unknown>;
interface Source {
  readonly entities: readonly Row[];
  readonly operations?: readonly Row[] | undefined;
  readonly relations?: readonly Row[] | undefined;
  readonly queries?: readonly Row[] | undefined;
  readonly stateMachines?: readonly Row[] | undefined;
  readonly formulaRules?: readonly Row[] | undefined;
  readonly customerLinks?: readonly Row[] | undefined;
  readonly package?: unknown;
}

const ref = (value: unknown) => String((value as Row | undefined)?.targetId);
const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

function entityLabel(source: Source, entityId: string): string {
  return String(
    source.entities.find((e) => e.entityId === entityId)?.label ?? entityId,
  );
}

function activeMachine(source: Source, entityId: string): Row | undefined {
  return (source.stateMachines ?? []).find(
    (m) => m.lifecycle !== 'retired' && ref(m.entity) === entityId,
  );
}

/** The derived state field of a machine (`lifecycle.ts`). */
export function stateFieldOf(machineId: string): string {
  const [namespace, local] = machineId.split(':');
  return `${String(namespace)}:derived_state_field.${String(local)}`;
}

/** "Done", "Done or Closed", "Open, Done or Closed". */
export function stagesInWords(labels: readonly string[]): string {
  return labels.length <= 1
    ? (labels[0] ?? '')
    : `${labels.slice(0, -1).join(', ')} or ${labels.at(-1)!}`;
}

/** A move label as a verb phrase: "Start" -> "start". */
export function actionInWords(action: string): string {
  return action.trim().toLowerCase();
}

/** Note §2.5 / A9: the sentence that names no record (also the empty link). */
export function guardMoveDefaultMessage(
  typeLabel: string,
  action: string,
  targetLabel: string,
  stateLabels: readonly string[],
): string {
  return `${typeLabel} cannot ${actionInWords(action)} yet: it needs the linked ${targetLabel} to be ${stagesInWords(stateLabels)}.`;
}

/** Note §2.4: the preview sentence. */
export function guardMovePreview(
  typeLabel: string,
  actions: readonly string[],
  targetLabel: string,
  stateLabels: readonly string[],
): string {
  const named = [...new Set(actions)];
  const moves =
    named.length <= 1
      ? (named[0] ?? '')
      : `${named.slice(0, -1).join(', ')} and ${named.at(-1)!}`;
  return `${moves} on ${typeLabel} will be refused unless the linked ${targetLabel} is ${stagesInWords(stateLabels)}.`;
}

/** Note §2.4 / A9 / Q2: the empty cases in words, said on the form. */
export function guardMoveEmptyLinkSentence(
  action: string,
  targetLabel: string,
): string {
  return `If no ${targetLabel} is linked, ${actionInWords(action)} is refused.`;
}

export interface GuardMoveMove {
  readonly operationId: string;
  readonly label: string;
  readonly to: string;
}
export interface GuardMoveLink {
  readonly link: string;
  readonly label: string;
  readonly targetEntityId: string;
  readonly targetLabel: string;
  readonly states: readonly { stateId: string; label: string }[];
}
/** The drafter catalog (note §2.4): moves and linked lifecycles per type. */
export interface GuardMoveTarget {
  readonly entityId: string;
  readonly label: string;
  readonly moves: readonly GuardMoveMove[];
  readonly linkedLifecycles: readonly GuardMoveLink[];
}

function guardable(source: Source): ReadonlySet<string> {
  return guardableMachineIds(
    source as unknown as Parameters<typeof guardableMachineIds>[0],
  );
}

/** A link from `entityId` the guard can read: one hop, to a type with stages and a get. */
function linkedLifecycles(source: Source, entityId: string): GuardMoveLink[] {
  const companyOwned = (id: string) =>
    source.entities.find((e) => e.entityId === id)?.companyOwnership ===
    'entityOwned';
  return (source.relations ?? []).flatMap((relation) => {
    if (
      relation.lifecycle === 'retired' ||
      relation.cardinality !== 'manyToOne' ||
      ref(relation.sourceEntity) !== entityId
    )
      return [];
    const targetEntityId = ref(relation.targetEntity);
    const machine = activeMachine(source, targetEntityId);
    if (
      !machine ||
      !source.entities.some(
        (e) => e.entityId === targetEntityId && e.lifecycle !== 'retired',
      )
    )
      return [];
    // G16 / resolveValidationPath: a company-owned target is read through
    // its company-scoped get, from a company-owned source only.
    const scoped = companyOwned(targetEntityId) && companyOwned(entityId);
    if (companyOwned(targetEntityId) && !companyOwned(entityId)) return [];
    const reader = (source.queries ?? []).some(
      (query) =>
        query.lifecycle !== 'retired' &&
        query.tier === 'q0' &&
        query.queryType === 'get' &&
        ref(query.sourceEntity) === targetEntityId &&
        (scoped
          ? Boolean(query.legalEntityScope)
          : query.legalEntityScope === undefined),
    );
    if (!reader) return [];
    const relationId = String(relation.relationId);
    const targetLabel = entityLabel(source, targetEntityId);
    return [
      {
        link: relationId,
        label: `${targetLabel} (${(relationId.split(':relation.')[1] ?? relationId).replaceAll('_', ' ')})`,
        targetEntityId,
        targetLabel,
        states: (machine.states as Row[]).map((state) => ({
          stateId: String(state.stateId),
          label: String(state.label),
        })),
      },
    ];
  });
}

function movesOf(source: Source, entityId: string): GuardMoveMove[] {
  const machine = activeMachine(source, entityId);
  if (!machine || !guardable(source).has(String(machine.machineId))) return [];
  const states = machine.states as Row[];
  const stateLabel = (id: string) =>
    String(states.find((s) => s.stateId === id)?.label ?? id);
  return (source.operations ?? []).flatMap((operation) => {
    const effect = operation.effect as Row | undefined;
    if (
      operation.lifecycle === 'retired' ||
      effect?.kind !== 'transitionStateEffect'
    )
      return [];
    const transition = (machine.transitions as Row[]).find(
      (t) => t.transitionId === ref(effect.transition),
    );
    return transition
      ? [
          {
            operationId: String(operation.operationId),
            label: String(transition.label),
            to: stateLabel(ref(transition.toState)),
          },
        ]
      : [];
  });
}

/** Note §2.4: the catalog the screen form and the drafter choose from. */
export function guardMoveTargets(source: Source): GuardMoveTarget[] {
  return source.entities.flatMap((entity) => {
    if (entity.lifecycle === 'retired') return [];
    const entityId = String(entity.entityId);
    const moves = movesOf(source, entityId);
    const links = moves.length ? linkedLifecycles(source, entityId) : [];
    return moves.length && links.length
      ? [
          {
            entityId,
            label: String(entity.label),
            moves,
            linkedLifecycles: links,
          },
        ]
      : [];
  });
}

const invalid = (message: string) =>
  refusal('CUSTOMIZE_GUARD_MOVE_INVALID', message);

/**
 * Apply (note §2.2, §2.3): resolve the labels, refuse in one sentence, and add
 * the compiled guard. The X3 binder still admits or refuses it at compile.
 */
export function applyGuardMove(
  authored: Json,
  patch: GuardMovePatch,
): Outcome | null {
  const source = authored as unknown as Source;
  const typeLabel = entityLabel(source, patch.entity);
  const entity = source.entities.find(
    (e) => e.entityId === patch.entity && e.lifecycle !== 'retired',
  );
  if (!entity)
    return invalid(
      `There is no record type "${patch.entity}" to put a rule on.`,
    );
  const machine = activeMachine(source, patch.entity);
  const transitions = (machine?.transitions ?? []) as Row[];
  const transition = transitions.find((t) =>
    same(String(t.label), patch.action),
  );
  if (!machine || !transition)
    return invalid(
      `"${typeLabel}" has no action "${patch.action}". Its actions are: ${transitions.map((t) => String(t.label)).join(', ') || 'none'}.`,
    );
  if (!guardable(source).has(String(machine.machineId)))
    return invalid(
      `"${String(transition.label)}" on ${typeLabel} is moved by the system, so it cannot wait for other records.`,
    );
  const target = ref(transition.toState);
  const entering = new Set(
    transitions
      .filter((t) => ref(t.toState) === target)
      .map((t) => String(t.transitionId)),
  );
  const bound = (source.operations ?? []).filter(
    (operation) =>
      operation.lifecycle !== 'retired' &&
      (operation.effect as Row | undefined)?.kind === 'transitionStateEffect' &&
      entering.has(ref((operation.effect as Row).transition)),
  );
  const boundIds = bound.map((operation) => String(operation.operationId));
  // A10: a customer decision moves the record in SQL and runs no guard
  // (0127); the compiler refuses a guard on it (documents.ts:305-317).
  const decided = (source.customerLinks ?? []).some((link) => {
    const purpose = link.purpose as Row | undefined;
    return (
      purpose?.kind === 'decide' &&
      [purpose.approveOperationId, purpose.declineOperationId].some((id) =>
        boundIds.includes(String(id)),
      )
    );
  });
  if (decided)
    return invalid(
      `"${String(transition.label)}" on ${typeLabel} is decided by the customer, so it cannot wait for other records. Remove the customer decision first.`,
    );
  if (!boundIds.length || boundIds.length > 16)
    return invalid(
      `"${String(transition.label)}" on ${typeLabel} is moved by the system, so it cannot wait for other records.`,
    );
  const link = linkedLifecycles(source, patch.entity).find(
    (candidate) => candidate.link === patch.requires.link,
  );
  if (!link) {
    const relation = (source.relations ?? []).find(
      (r) =>
        r.relationId === patch.requires.link &&
        ref(r.sourceEntity) === patch.entity &&
        r.lifecycle !== 'retired',
    );
    const targetId = relation ? ref(relation.targetEntity) : null;
    return invalid(
      relation && targetId && activeMachine(source, targetId)
        ? `${entityLabel(source, targetId)} cannot be read here, so a move cannot wait for it.`
        : `${typeLabel} has no link "${patch.requires.link}" to a record type with stages.`,
    );
  }
  const stateIds: string[] = [];
  const stateLabels: string[] = [];
  for (const wanted of patch.requires.states) {
    const state = link.states.find((s) => same(s.label, wanted));
    if (!state)
      return invalid(
        `${link.targetLabel} has no stage "${wanted}". Its stages are: ${link.states.map((s) => s.label).join(', ')}.`,
      );
    if (stateIds.includes(state.stateId)) continue;
    stateIds.push(state.stateId);
    stateLabels.push(state.label);
  }
  const message =
    patch.message ??
    guardMoveDefaultMessage(
      typeLabel,
      String(transition.label),
      link.targetLabel,
      stateLabels,
    );
  if (message.length > 240)
    return invalid('Choose fewer stages: the sentence would be too long.');
  const namespace = namespaceOf(authored);
  const rules = (authored.formulaRules ?? []) as Row[];
  const prefix = `${namespace}:${GUARD_MOVE_RULE_LOCAL_PREFIX}${localOf(patch.entity).replace(/^custom_/u, '')}_${slug(String(transition.label))}_`;
  let n = 1;
  while (rules.some((rule) => rule.ruleId === `${prefix}${String(n)}`)) n += 1;
  const operand = {
    schemaVersion: VALIDATION_NODE_VERSION,
    kind: 'path',
    relationIds: [link.link],
    fieldId: stateFieldOf(
      String(activeMachine(source, link.targetEntityId)!.machineId),
    ),
  };
  const comparisons = stateIds.map((stateId) => ({
    schemaVersion: VALIDATION_NODE_VERSION,
    kind: 'comparison',
    operator: 'equal',
    left: operand,
    right: {
      schemaVersion: VALIDATION_NODE_VERSION,
      kind: 'literal',
      scalar: { kind: 'text', value: stateId },
    },
  }));
  authored.formulaRules = [
    ...rules,
    {
      kind: 'validationRule',
      schemaVersion: VALIDATION_NODE_VERSION,
      ruleId: `${prefix}${String(n)}`,
      targetId: patch.entity,
      boundOperationIds: boundIds,
      trigger: {
        kind: 'afterDefaultsOrChangedFields',
        schemaVersion: VALIDATION_NODE_VERSION,
      },
      absence: {
        kind: 'validationThreeValued',
        schemaVersion: VALIDATION_NODE_VERSION,
      },
      effect: 'refuse',
      existingRecords: 'grandfather',
      message,
      // X3 A8: a path-only guard anchors on the link it reads through.
      fieldAnchors: [link.link],
      predicate:
        comparisons.length === 1
          ? comparisons[0]
          : {
              schemaVersion: VALIDATION_NODE_VERSION,
              kind: 'any',
              terms: comparisons,
            },
    },
  ];
  return null;
}

/**
 * The shape of a guard this member wrote, read back from a compiled rule (the
 * preview, and the runtime that names the blocking record): one link, one
 * target state field, the wanted state IDs. Anything else is not ours.
 */
export function linkedInGuardShape(rule: {
  readonly ruleId: string;
  readonly predicate: unknown;
}): { relationId: string; fieldId: string; stateIds: string[] } | null {
  if (!String(rule.ruleId).includes(`:${GUARD_MOVE_RULE_LOCAL_PREFIX}`))
    return null;
  const predicate = rule.predicate as Row;
  const terms =
    predicate.kind === 'any' ? (predicate.terms as Row[]) : [predicate];
  let path: { relationId: string; fieldId: string } | null = null;
  const stateIds: string[] = [];
  for (const term of terms) {
    const left = term.left as Row | undefined;
    const right = term.right as Row | undefined;
    const relationIds = left?.relationIds as unknown[] | undefined;
    if (
      term.kind !== 'comparison' ||
      term.operator !== 'equal' ||
      left?.kind !== 'path' ||
      relationIds?.length !== 1 ||
      !String(left.fieldId).includes(':derived_state_field.') ||
      right?.kind !== 'literal' ||
      (right.scalar as Row | undefined)?.kind !== 'text'
    )
      return null;
    const here = {
      relationId: String(relationIds[0]),
      fieldId: String(left.fieldId),
    };
    if (
      path &&
      (path.relationId !== here.relationId || path.fieldId !== here.fieldId)
    )
      return null;
    path = here;
    stateIds.push(String((right.scalar as Row).value));
  }
  return path && stateIds.length ? { ...path, stateIds } : null;
}

/** The preview of a compiled guard this member wrote (render.ts). */
export function guardMoveRuleSentence(
  definition: Source,
  rule: {
    ruleId: string;
    targetId: string;
    boundOperationIds: readonly string[];
    predicate: unknown;
  },
): string | null {
  const shape = linkedInGuardShape(rule);
  if (!shape) return null;
  const relation = (definition.relations ?? []).find(
    (r) => r.relationId === shape.relationId,
  );
  if (!relation) return null;
  const targetId = ref(relation.targetEntity);
  const machine = activeMachine(definition, targetId);
  const states = (machine?.states ?? []) as Row[];
  const labelOfState = (id: string) =>
    String(states.find((s) => s.stateId === id)?.label ?? id);
  const own = activeMachine(definition, rule.targetId);
  const order = ((own?.transitions ?? []) as Row[]).map((t) =>
    String(t.transitionId),
  );
  const transitionOf = (operationId: string) =>
    ref(
      (
        (definition.operations ?? []).find((o) => o.operationId === operationId)
          ?.effect as Row | undefined
      )?.transition,
    );
  const actions = [...rule.boundOperationIds]
    .sort(
      (a, b) => order.indexOf(transitionOf(a)) - order.indexOf(transitionOf(b)),
    )
    .map((operationId) => {
      const operation = (definition.operations ?? []).find(
        (o) => o.operationId === operationId,
      );
      const transition = ((own?.transitions ?? []) as Row[]).find(
        (t) =>
          t.transitionId ===
          ref((operation?.effect as Row | undefined)?.transition),
      );
      return String(transition?.label ?? operation?.label ?? operationId);
    });
  return `${guardMovePreview(
    entityLabel(definition, rule.targetId),
    actions,
    entityLabel(definition, targetId),
    shape.stateIds.map(labelOfState),
  )} ${guardMoveEmptyLinkSentence(actions[0] ?? '', entityLabel(definition, targetId))}`;
}

/**
 * Customize patch application, lifecycle (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import { rulesWaitingFor } from '../signed-terms.js';
import { settleEditLimits } from './document.js';
import { lockedStatesOf } from '../../../canonical-model/src/locked-stages.js';
import { lockedStageProblem } from '../locked-stages.js';
import { MAXIMUM_LIFECYCLE_STATES } from '@north-star/canonical-model';
import { openedStagesProblem } from '../../../canonical-model/src/opened-stages.js';
import { laterLinks } from '../../../canonical-model/src/link-later.js';
import { MAX_MOVE_CONDITIONS } from '../../../canonical-model/src/move-condition.js';
import { givenValuesOf } from '../../../canonical-model/src/record-fact.js';
import { relationLabels } from '../relation-labels.js';
import { lineStockMintedEntities } from '../../../canonical-model/src/line-stock.js';
import { receiveLifecycleStock } from './lifecycle-receive.js';
import { sendLifecycleStockBack } from './lifecycle-send-back.js';
import { redeclareLineStock } from './line-stock-edit.js';
import {
  MOVE_KIND_SENTENCES,
  cancelMarkProblem,
  rederiveHoldsForMeanings,
} from './move-meaning.js';
import { countLifecycleLines } from './progress.js';
import { ownerBookingsIds } from '../booking-slot.js';
import { joinItemFlowStates } from './item-flow.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { MAXIMUM_LIFECYCLE_TRANSITIONS, unsupported } from '../patch.js';
import { stagesComeBack } from '../put-away.js';
import {
  editorLifecycle,
  isLineEntity,
  lineTableHeader,
  recordComposition,
  statePrecondition,
} from './editor.js';
import {
  type Json,
  LIST_COLUMN_DISPLAY_LIMIT,
  type Outcome,
  firstDuplicate,
  isTenantId,
  list,
  localOf,
  namespaceOf,
  nextOrder,
  push,
  refusal,
  slug,
  version,
} from './shared.js';

/** Whether a live "Lines take stock" setting stands on this record type. */
const takesStock = (authored: Json, entityId: string): boolean =>
  list(authored, 'operations').some(
    (o) =>
      o.lifecycle !== 'retired' &&
      ((o.lineStock as Json | undefined)?.host as Json | undefined)?.entity ===
        entityId,
  );

/**
 * LINE-ROWS-1 (G6c): a published lifecycle grows add-only. Existing states,
 * actions, their ids, labels, order and the initial state are never touched;
 * new states append after the last (orderKey = the highest + 10, read from
 * the machine, so a replay cannot renumber), and the stored state field only
 * widens, which storage admits as an additive enum change.
 */
export function extendLifecycle(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'extendLifecycle' }>,
): Outcome | null {
  // HOLD-EDIT-1: a record type that takes stock has every fact its binding
  // derives from the lifecycle derived again after the lifecycle changes,
  // with the owner's answer (`stock`) on what each move does to held stock.
  const extend = () =>
    extendLifecycleShape(authored, patch) ??
    (patch.editableIn
      ? editableStages(authored, patch.entity, patch.editableIn)
      : null);
  if (!takesStock(authored, patch.entity) && !patch.stock) return extend();
  const before = structuredClone(authored);
  const shaped = extend();
  if (shaped) return shaped;
  return redeclareLineStock(authored, before, patch.entity, patch.stock);
}

/**
 * GREEN-TAG-1: opens more stages of a record for editing: the edit's own
 * precondition, which its lines' guards are read from, and the editor.
 *
 * Refused where a later edit would change something already settled
 * (`openedStagesProblem`, asked of every later change too). A stage no
 * action leaves stays closed: finished work is not edited.
 */
export function editableStages(
  authored: Json,
  entityId: string,
  labels: readonly string[],
  /** The form asks first: nothing is changed. */
  ask = false,
): Outcome | null {
  const namespace = namespaceOf(authored);
  const type = String(
    list(authored, 'entities').find((e) => e.entityId === entityId)?.label,
  );
  const refused = (why: string) =>
    unsupported('editing in more stages', `${type}: ${why}`);
  const machine = list(authored, 'stateMachines').find(
    (candidate) => (candidate.entity as Json).targetId === entityId,
  )!;
  const editor = list(authored, 'surfaces').find(
    (surface) =>
      surface.surfaceId === `${namespace}:surface.${localOf(entityId)}_form`,
  )?.documentEditor as Json | undefined;
  const update = list(authored, 'operations').find(
    (operation) =>
      operation.operationId ===
      `${namespace}:operation.${localOf(entityId)}_update`,
  );
  if (!editor?.editableStateIds || !update)
    return refused(
      'it can be edited in every stage, or has no lines, so there is no stage to open.',
    );
  const states = machine.states as Json[];
  const open = new Set(editor.editableStateIds as string[]);
  for (const label of labels) {
    const state = states.find((s) => slug(String(s.label)) === slug(label));
    if (!state)
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        `${type} has no stage "${label}". Its stages are: ${states.map((s) => String(s.label)).join(', ')}.`,
      );
    if (
      !(machine.transitions as Json[]).some(
        (t) => (t.fromState as Json).targetId === state.stateId,
      )
    )
      return refused(
        `no action leaves "${String(state.label)}", so a record there is finished and is not edited.`,
      );
    open.add(String(state.stateId));
  }
  const settled = openedStagesProblem(authored, {
    entityId,
    stateIds: [...open].filter(
      (id) => id !== (machine.initialState as Json).targetId,
    ),
  });
  if (settled) return unsupported('editing in more stages', settled.rule);
  if (ask) return null;
  editor.editableStateIds = [...open];
  const stateFieldId = String(editor.stateFieldId);
  const terms = [...open].map((id) => statePrecondition(stateFieldId, id));
  update.precondition =
    terms.length === 1
      ? terms[0]
      : { kind: 'anyPredicate', schemaVersion: version, terms };
  return null;
}

function extendLifecycleShape(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'extendLifecycle' }>,
): Outcome | null {
  const entity = list(authored, 'entities').find(
    (candidate) => candidate.entityId === patch.entity,
  );
  const machine = list(authored, 'stateMachines').find(
    (candidate) => (candidate.entity as Json).targetId === patch.entity,
  );
  if (!entity || !isTenantId(patch.entity))
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `There is no tenant record type ${patch.entity}.`,
    );
  if (!machine)
    return unsupported(
      'extending a lifecycle that does not exist',
      'Declare a lifecycle on this record type first.',
    );
  // Owner ruling 2 (review M2): a line table's own move may not be marked
  // as cancelling yet; the hold is the record's, keyed on its header.
  if (
    (patch.meanings?.some((m) => m.cancels) ||
      patch.transitions.some((t) => t.cancels)) &&
    isLineEntity(authored, patch.entity)
  )
    return unsupported(
      'a line table move that cancels the record',
      MOVE_KIND_SENTENCES.lineTable(String(entity.label ?? patch.entity)),
    );
  if (patch.meanings) {
    if (patch.states.length + patch.transitions.length > 0)
      return unsupported(
        'saying what actions mean while adding states or actions',
        MOVE_KIND_SENTENCES.alone,
      );
    const said = declareMeanings(authored, machine, patch.meanings);
    if (said) return said;
    // HOLD-EDIT-1: with the owner's stock answer in the same change, the
    // hold is derived once, from that answer. BATCH-249A (I3):
    // CANCEL-EFFECTS-1's booking checks still run on that path; they need
    // no derived hold (their own `held` reads the binding).
    if (!patch.stock) {
      const held = rederiveHoldsForMeanings(authored, patch.entity);
      if (held) return refusal('CUSTOMIZE_LINE_STOCK_INVALID', held);
    }
    const booked = cancelMarkProblem(authored, patch.entity);
    return booked ? refusal('CUSTOMIZE_TARGET_NOT_FOUND', booked) : null;
  }
  if (patch.asking) {
    if (patch.states.length + patch.transitions.length > 0)
      return unsupported(
        'saying what actions ask for while adding states or actions',
        'Say what an existing action asks for in a change of its own; a new action says it itself.',
      );
    return declareAsking(authored, machine, patch.asking);
  }
  if (
    patch.transitions.length > 0 &&
    lineStockMintedEntities(authored).has(patch.entity)
  )
    return refusal(
      'CUSTOMIZE_LINE_STOCK_INVALID',
      'Parts slips are made ready only by Take.',
    );
  const namespace = namespaceOf(authored);
  const local = localOf(patch.entity);
  const id = (kind: string, suffix = '') =>
    `${namespace}:${kind}.${local}${suffix}`;
  const reference = (kind: string, targetId: string) => ({
    kind,
    schemaVersion: version,
    targetId,
  });
  const states = machine.states as Json[];
  const transitions = machine.transitions as Json[];
  const stateIdOf = new Map<string, string>(
    states.map((state) => [slug(String(state.label)), String(state.stateId)]),
  );
  const newSlugs = patch.states.map((state) => slug(state.label));
  const newTransitionSlugs = patch.transitions.map((transition) =>
    slug(transition.label),
  );
  if (
    firstDuplicate([...stateIdOf.keys(), ...newSlugs]) ||
    firstDuplicate([
      ...transitions.map((transition) => slug(String(transition.label))),
      ...newTransitionSlugs,
    ])
  )
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      'Use names for the new states and actions that this lifecycle does not have yet.',
    );
  if (states.length + patch.states.length > MAXIMUM_LIFECYCLE_STATES)
    return unsupported(
      'lifecycles over twelve states',
      `A lifecycle has at most ${String(MAXIMUM_LIFECYCLE_STATES)} states.`,
    );
  if (
    transitions.length + patch.transitions.length >
    MAXIMUM_LIFECYCLE_TRANSITIONS
  )
    return unsupported(
      'lifecycles over twenty-four actions',
      `A lifecycle has at most ${String(MAXIMUM_LIFECYCLE_TRANSITIONS)} actions.`,
    );
  for (const name of newSlugs) stateIdOf.set(name, id('state', `_${name}`));
  if (
    patch.transitions.some(
      (transition) =>
        !stateIdOf.has(slug(transition.from)) ||
        !stateIdOf.has(slug(transition.to)) ||
        slug(transition.from) === slug(transition.to),
    )
  )
    return unsupported(
      'invalid lifecycle state',
      'Both ends of every new action must be a state of this lifecycle, and an action moves to a different state.',
    );
  const collision = lifecycleIdCollision(authored, [
    ...newSlugs.map((name) => stateIdOf.get(name)!),
    ...newTransitionSlugs.flatMap((name) => [
      id('transition', `_${name}`),
      id('permission', `_action_${name}`),
      id('operation', `_action_${name}`),
    ]),
  ]);
  if (collision)
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `The name of a state or action is already used here (${collision}); choose another.`,
    );
  // LOST-UNIT-1B: what an action asks is a stored field of its own record, and a
  // right it shares is one of the same record type that a person has to have.
  for (const { label: name, asks, mustFill, right } of patch.transitions) {
    if (asks || mustFill) {
      const wrong = askingProblem(authored, patch.entity, {
        action: name,
        asks: asks ?? [],
        ...(mustFill && { mustFill }),
      });
      if (wrong) return wrong;
    }
    const shared =
      right === undefined
        ? undefined
        : list(authored, 'permissions').find(
            (permission) => permission.permissionId === right,
          );
    if (
      right !== undefined &&
      (!shared ||
        shared.lifecycle === 'retired' ||
        !['transition', 'update'].includes(String(shared.action)) ||
        (shared.resource as Json).targetId !== patch.entity ||
        list(authored, 'operations').some(
          (operation) =>
            (operation.booking as Json | undefined)?.stewardPermission ===
            right,
        ) ||
        list(authored, 'stateMachines').some((one) =>
          (one.transitions as Json[]).some(
            (transition) =>
              (
                (transition.approval as Json | undefined)?.permission as
                  Json | undefined
              )?.targetId === right,
          ),
        ))
    )
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        `“${name}” can share only the right to edit this record type, or of another of its actions.`,
      );
  }
  const lineHeader = lineTableHeader(authored, patch.entity);
  const surfaces = list(authored, 'surfaces');
  const detail = surfaces.find(
    (surface) => surface.surfaceId === id('surface', '_detail'),
  );
  const composition = detail?.composition as Json | undefined;
  const progression = (composition?.presentation as Json | undefined)
    ?.progression as Json | undefined;
  const stateFieldId = `${namespace}:derived_state_field.${String(machine.machineId).split(':')[1]}`;
  let stateOrder = Math.max(
    0,
    ...states.map((state) => Number(state.orderKey)),
  );
  for (const [index, state] of patch.states.entries())
    states.push({
      kind: 'stateDefinition',
      label: state.label,
      orderKey: (stateOrder += 10),
      schemaVersion: version,
      stateId: stateIdOf.get(newSlugs[index]!)!,
      terminal: true,
    });
  let transitionOrder = Math.max(
    0,
    ...transitions.map((transition) => Number(transition.orderKey)),
  );
  for (const [index, transition] of patch.transitions.entries()) {
    const name = newTransitionSlugs[index]!;
    const permissionId =
      transition.right ?? id('permission', `_action_${name}`);
    transitions.push({
      ...askedInDesign(authored, transition),
      fromState: reference(
        'stateReference',
        stateIdOf.get(slug(transition.from))!,
      ),
      kind: 'transitionDefinition',
      label: transition.label,
      ...(transition.cancels && { meaning: 'cancels' }),
      orderKey: (transitionOrder += 10),
      permission: reference('permissionReference', permissionId),
      schemaVersion: version,
      toState: reference('stateReference', stateIdOf.get(slug(transition.to))!),
      transitionId: id('transition', `_${name}`),
    });
    if (!transition.right)
      push(authored, 'permissions', {
        action: 'transition',
        kind: 'permissionDefinition',
        label: transition.label,
        permissionId,
        resource: reference('entityReference', patch.entity),
        schemaVersion: version,
      });
    push(authored, 'operations', {
      confirmation: 'humanRequired',
      effect: {
        kind: 'transitionStateEffect',
        schemaVersion: version,
        transition: reference(
          'transitionReference',
          id('transition', `_${name}`),
        ),
      },
      kind: 'operationDefinition',
      label: transition.label,
      module: entity.module,
      operationId: id('operation', `_action_${name}`),
      permission: reference('permissionReference', permissionId),
      precondition: statePrecondition(
        stateFieldId,
        stateIdOf.get(slug(transition.from))!,
      ),
      readBack: reference('queryReference', id('query', '_get')),
      schemaVersion: version,
      tier: 'o0',
    });
  }
  // A state with an outgoing action is not terminal; a new action from an
  // existing terminal state makes it non-terminal (nothing reads the flag
  // but the schema and normalization).
  for (const state of states)
    state.terminal = !transitions.some(
      (transition) => (transition.fromState as Json).targetId === state.stateId,
    );
  // SIGNED-MOVE-1: a new state after a move that waits for a signature is one
  // where the record stays as signed; any other new state can be edited.
  // BOOKED-STAGES-1: the limit names the states that can be edited, so with a
  // locked stage a new state has to join it.
  if (
    rulesWaitingFor(authored as never, patch.entity).length ||
    lockedStatesOf(machine).length
  )
    settleEditLimits(authored, patch.entity);
  // BOM-5: a new state records can leave joins the record's item flows.
  const joined = joinItemFlowStates(
    authored,
    machine,
    newSlugs.map((name) => stateIdOf.get(name)!),
  );
  if (joined) return joined;
  // Review M1: a new action ticked as cancelling joins every hold's release
  // moves. HOLD-EDIT-1: `redeclareLineStock` (after this function, for every
  // record type that takes stock) derives the hold again with every
  // cancelling move among its releases, so apply and compile agree.
  // BATCH-249A (I4): CANCEL-EFFECTS-1's booking checks stay here.
  if (patch.transitions.some((transition) => transition.cancels)) {
    const booked = cancelMarkProblem(authored, patch.entity);
    if (booked) return refusal('CUSTOMIZE_TARGET_NOT_FOUND', booked);
  }
  if (lineHeader) {
    lineLifecycleSurface(
      authored,
      lineHeader.dataset!,
      patch.entity,
      stateFieldId,
      patch.transitions.map((transition, index) => ({
        label: transition.label,
        slug: newTransitionSlugs[index]!,
        from: stateIdOf.get(slug(transition.from))!,
      })),
    );
    return null;
  }
  const listing = surfaces.find(
    (surface) => surface.surfaceId === id('surface', '_list'),
  )?.list as Json | undefined;
  const status = (listing?.columns as Json[] | undefined)?.find(
    (column) => column.field === stateFieldId,
  );
  if (status)
    status.statusRoles = [
      ...((status.statusRoles as Json[] | undefined) ?? []),
      ...patch.states.flatMap((state, index) =>
        state.role
          ? [{ value: stateIdOf.get(newSlugs[index]!)!, role: state.role }]
          : [],
      ),
    ];
  if (progression) {
    // Each new state is a step: a record in it is never shown on no step.
    (progression.steps as Json[]).push(
      ...patch.states.map((state, index) => ({
        label: state.label,
        current: [
          {
            value: { source: 'record', field: stateFieldId },
            operator: 'equals',
            compare: stateIdOf.get(newSlugs[index]!)!,
          },
        ],
        complete: [],
      })),
    );
  }
  return null;
}

/**
 * MOVE-KIND-1: say (or take back) that existing actions cancel the record.
 * The action is named by its label; the transition gains or loses
 * `meaning: 'cancels'` and nothing else about it changes.
 */
function declareMeanings(
  authored: Json,
  machine: Json,
  meanings: readonly { action: string; cancels: boolean }[],
): Outcome | null {
  if (lineStockMintedEntities(authored).has(String(targetOf(machine.entity))))
    return refusal(
      'CUSTOMIZE_LINE_STOCK_INVALID',
      'Parts slips are made ready only by Take.',
    );
  const seen = new Set<string>();
  for (const { action, cancels } of meanings) {
    if (seen.has(slug(action)))
      return refusal(
        'CUSTOMIZE_DUPLICATE_LABEL',
        MOVE_KIND_SENTENCES.twice(action),
      );
    seen.add(slug(action));
    const transition = (machine.transitions as Json[]).find(
      (t) => slug(String(t.label)) === slug(action),
    );
    if (!transition)
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        MOVE_KIND_SENTENCES.noAction(action),
      );
    if (cancels) transition.meaning = 'cancels';
    else delete transition.meaning;
  }
  return null;
}

interface Asking {
  readonly asks?: readonly string[] | undefined;
  readonly mustFill?: readonly string[] | undefined;
}
const isLinkOf = (authored: Json, id: string) =>
  list(authored, 'relations').some((one) => one.relationId === id);

/** LOST-UNIT-1B: what an action asks is a stored field of its own record that a
 * person fills in; CHANGE-ACT: or a link of it that may be filled in later. */
function askingProblem(
  authored: Json,
  entityId: string,
  { action, asks, mustFill = [] }: Asking & { readonly action: string },
): Outcome | null {
  const ids = asks ?? [];
  const links = ids.filter((id) => isLinkOf(authored, id));
  if (
    new Set(ids).size !== ids.length ||
    ids.some(
      (id) =>
        !links.includes(id) &&
        !list(authored, 'fields').some(
          (field) =>
            field.fieldId === id &&
            field.lifecycle !== 'retired' &&
            (field.entity as Json).targetId === entityId &&
            !field.numbering,
        ),
    )
  )
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `“${action}” can ask only for fields of its own record that a person fills in.`,
    );
  if (
    new Set(mustFill).size !== mustFill.length ||
    mustFill.some((id) => !ids.includes(id))
  )
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `What has to be filled in with “${action}” is something that “${action}” asks for.`,
    );
  const own = new Set(
    givenValuesOf(authored, entityId).map(({ fieldId }) => fieldId),
  );
  const made = mustFill.find((id) => !links.includes(id) && !own.has(id));
  if (made)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `“${nameOf(authored, made)}” is worked out or comes with the application, so “${action}” cannot say that a person has to fill it in.`,
    );
  const later = new Set(
    laterLinks(authored)
      .filter((one) => one.entityId === entityId)
      .map(({ relationId }) => relationId),
  );
  const closed = links.find((id) => !later.has(id));
  return closed
    ? refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        `“${action}” can ask for “${nameOf(authored, closed)}” once that link may be filled in on a saved record. Say that it may be changed later first.`,
      )
    : null;
}
const nameOf = (authored: Json, id: string) =>
  String(
    list(authored, 'fields').find((one) => one.fieldId === id)?.label ??
      relationLabels(authored)(id),
  );

/** CHANGE-ACT: a field stands in `argumentFields`, as ever; that it has to be
 * filled in, and a link, among what the action looks at. */
function askedInDesign(authored: Json, { asks = [], mustFill = [] }: Asking) {
  const links = asks.filter((id) => isLinkOf(authored, id));
  const fields = asks.filter((id) => !links.includes(id));
  const conditions = [
    ...fields
      .filter((id) => mustFill.includes(id))
      .map((fieldId) => ({ kind: 'textGiven', fieldId, otherwise: 'refuse' })),
    ...links.map((fieldId) => ({
      kind: 'textGiven',
      fieldId,
      asks: true,
      otherwise: mustFill.includes(fieldId) ? 'refuse' : 'warn',
    })),
  ];
  return {
    ...(fields.length && {
      argumentFields: fields.map((targetId) => ({
        kind: 'fieldReference',
        schemaVersion: version,
        targetId,
      })),
    }),
    ...(conditions.length && { conditions }),
  };
}

/**
 * CHANGE-ACT: the value among these that a rule on this action looks at, itself
 * or in a figure worked out of it. Such a rule is asked before the action writes,
 * so it would judge what stood there before, and an empty box could never be
 * filled in with the action.
 */
export function judgedBeforeAsked(
  authored: Json,
  transitionId: string,
  fieldIds: readonly string[],
): { readonly fieldId: string; readonly message: string } | null {
  const all = (section: string) =>
    (authored[section] as Json[] | undefined) ?? [];
  const presses = all('operations')
    .filter(
      (one) =>
        targetOf((one.effect as Json | undefined)?.transition) === transitionId,
    )
    .map((one) => String(one.operationId));
  const rules = all('formulaRules').filter((rule) =>
    (rule.boundOperationIds as string[]).some((id) => presses.includes(id)),
  );
  if (!rules.length) return null;
  const figures = ['derivedDecimals', 'derivedTotals', 'rollups'].flatMap(all);
  const names = (one: unknown, id: string) =>
    JSON.stringify(one).includes(`"${id}"`);
  for (const fieldId of fieldIds) {
    const reached = new Set([fieldId]);
    for (const id of reached)
      for (const figure of figures)
        if (names(figure, id)) reached.add(String(figure.fieldId));
    const rule = rules.find((one) =>
      [...reached].some((id) => names(one.predicate, id)),
    );
    if (rule) return { fieldId, message: String(rule.message) };
  }
  return null;
}
const JUDGED_BEFORE = (action: string, value: string, rule: string) =>
  `“${action}” has a rule that looks at “${value}” before the action writes it down: “${rule}”. So “${action}” cannot ask for it as well. Take that rule off, or let an action before it ask for “${value}”.`;
/** The other way round: a rule on an action that wants the value filled in. */
export function askedBeforeJudged(authored: Json): string | null {
  for (const machine of list(authored, 'stateMachines'))
    for (const move of (machine.transitions as Json[] | undefined) ?? []) {
      const must = ((move.conditions ?? []) as Json[])
        .filter((c) => c.kind === 'textGiven' && !c.asks && !c.askedWhen)
        .map((c) => String(c.fieldId))
        .filter((id) =>
          [move, move.approval as Json | undefined].some((holder) =>
            ((holder?.argumentFields ?? []) as Json[]).some(
              (ref) => ref.targetId === id,
            ),
          ),
        );
      const judged = judgedBeforeAsked(
        authored,
        String(move.transitionId),
        must,
      );
      if (judged)
        return JUDGED_BEFORE(
          String(move.label),
          nameOf(authored, judged.fieldId),
          judged.message,
        );
    }
  return null;
}

/**
 * CHANGE-ACT: what existing actions ask for from today, all of it. A check of an
 * earlier change that one of these has to be filled in says the same thing as
 * the word here, so this word is the one that counts for what the action asked
 * or asks; checks on anything else stand. One that is asked of some records only
 * stays as it is while the action goes on asking.
 */
function declareAsking(
  authored: Json,
  machine: Json,
  asking: readonly (Asking & { readonly action: string })[],
): Outcome | null {
  const entityId = targetOf(machine.entity)!;
  if (lineStockMintedEntities(authored).has(entityId))
    return refusal(
      'CUSTOMIZE_LINE_STOCK_INVALID',
      'Parts slips are made ready only by Take.',
    );
  const seen = new Set<string>();
  let changed = false;
  for (const one of asking) {
    const { action, asks = [], mustFill = [] } = one;
    if (seen.has(slug(action)))
      return refusal(
        'CUSTOMIZE_DUPLICATE_LABEL',
        `Say once what “${action}” asks for.`,
      );
    seen.add(slug(action));
    const transition = (machine.transitions as Json[]).find(
      (t) => slug(String(t.label)) === slug(action),
    );
    if (!transition)
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        MOVE_KIND_SENTENCES.noAction(action),
      );
    const wrong = askingProblem(authored, entityId, one);
    if (wrong) return wrong;
    const before = JSON.stringify(transition);
    const approval = transition.approval as Json | undefined;
    const links = asks.filter((id) => isLinkOf(authored, id));
    // The yes is given to the record as it is, and a link moves the record.
    if (approval && links.length)
      return unsupported(
        'asking for a link with an action that needs a yes',
        `“${action}” needs a yes first, and the yes is given to the record with its links as they are. Ask for “${nameOf(authored, links[0]!)}” with an action before it.`,
      );
    // One place holds them: beside the approval, where that has them already.
    const holder = approval?.argumentFields ? approval : transition;
    const had = ((transition.conditions ?? []) as Json[]).slice();
    const asked = new Set([
      ...((holder.argumentFields ?? []) as Json[]).map((ref) =>
        String(ref.targetId),
      ),
      ...asks,
    ]);
    // What it asked, or wanted filled in, before this is left as it stood.
    const askedBefore = ((holder.argumentFields ?? []) as Json[]).map((ref) =>
      String(ref.targetId),
    );
    const judged = judgedBeforeAsked(
      authored,
      String(transition.transitionId),
      asks.filter(
        (id) =>
          !links.includes(id) &&
          (!askedBefore.includes(id) ||
            (mustFill.includes(id) &&
              !had.some((c) => c.kind === 'textGiven' && c.fieldId === id))),
      ),
    );
    if (judged)
      return unsupported(
        'asking for a value that a rule on the action looks at',
        JUDGED_BEFORE(action, nameOf(authored, judged.fieldId), judged.message),
      );
    const made = askedInDesign(authored, one);
    const partly = had.find(
      (c) =>
        c.kind === 'textGiven' &&
        c.askedWhen !== undefined &&
        asks.includes(String(c.fieldId)),
    );
    if (partly && mustFill.includes(String(partly.fieldId)))
      return unsupported(
        'a value that has to be filled in on some records and on all',
        `“${action}” wants “${nameOf(authored, String(partly.fieldId))}” filled in only on some records. Take that check off first, or leave it as it is.`,
      );
    const conditions = [
      ...had.filter(
        (c) =>
          c.kind !== 'textGiven' ||
          (!c.asks && !asked.has(String(c.fieldId))) ||
          c === partly,
      ),
      ...(made.conditions || []),
    ];
    if (conditions.length > MAX_MOVE_CONDITIONS)
      return unsupported(
        'an action that looks at more than twelve things',
        `“${action}” looks at ${String(conditions.length)} things with this, and may look at ${String(MAX_MOVE_CONDITIONS)}.`,
      );
    if (conditions.length) transition.conditions = conditions;
    else delete transition.conditions;
    if (made.argumentFields) holder.argumentFields = made.argumentFields;
    else delete holder.argumentFields;
    changed ||= JSON.stringify(transition) !== before;
  }
  return changed
    ? null
    : unsupported(
        'a change that changes nothing',
        'These actions ask for exactly this already.',
      );
}

const targetOf = (value: unknown): string | undefined =>
  value && typeof value === 'object'
    ? ((value as Json).targetId as string | undefined)
    : undefined;

/** The first id among `ids` the definition already declares anywhere. */
function lifecycleIdCollision(
  authored: Json,
  ids: readonly string[],
): string | null {
  const taken = new Set<string>();
  for (const machine of list(authored, 'stateMachines')) {
    taken.add(String(machine.machineId));
    for (const state of machine.states as Json[])
      taken.add(String(state.stateId));
    for (const transition of machine.transitions as Json[])
      taken.add(String(transition.transitionId));
  }
  for (const permission of list(authored, 'permissions'))
    taken.add(String(permission.permissionId));
  for (const operation of list(authored, 'operations'))
    taken.add(String(operation.operationId));
  return (
    firstDuplicate([...ids]) ?? ids.find((value) => taken.has(value)) ?? null
  );
}

/**
 * LINE-ROWS-1 (G6): a line row's status as a column of its header page's
 * line table, and each move as an action on the selected line, offered only
 * from its from-state. The move's operation is the generic transition.
 */
function lineLifecycleSurface(
  authored: Json,
  dataset: Json,
  lineEntityId: string,
  stateFieldId: string,
  moves: readonly { label: string; slug: string; from: string }[],
): void {
  const namespace = namespaceOf(authored);
  const local = localOf(lineEntityId);
  const columns = dataset.columns as Json[];
  if (!columns.some((column) => column.field === stateFieldId))
    columns.push({
      columnId: `${namespace}:column.${local}-status`,
      field: stateFieldId,
      label: 'Status',
      orderKey: nextOrder(columns),
    });
  dataset.presentation = {
    ...((dataset.presentation as Json | undefined) ?? {}),
    selection: 'explicit',
  };
  const headerDetail = list(authored, 'surfaces').find((surface) =>
    (
      (surface.composition as Json | undefined)?.children as Json[] | undefined
    )?.includes(dataset),
  )!;
  const actions = (headerDetail.composition as Json).actions as Json[];
  for (const move of moves)
    actions.push({
      actionId: `${namespace}:action.${local}_${move.slug}`,
      conditions: [
        {
          value: { source: 'selected', field: stateFieldId },
          operator: 'equals',
          compare: move.from,
        },
      ],
      datasetId: dataset.datasetId,
      description: `${move.label} the selected line.`,
      inputs: [],
      label: move.label,
      orderKey: nextOrder(actions),
      presentation: { placement: 'selection' },
      steps: [
        {
          stepId: `${namespace}:step.${local}_${move.slug}`,
          operation: {
            kind: 'operationReference',
            schemaVersion: version,
            targetId: `${namespace}:operation.${local}_action_${move.slug}`,
          },
          bindings: [
            {
              path: ['recordId'],
              value: { source: 'selected', field: 'recordId' },
            },
            {
              path: ['expectedRevision'],
              value: { source: 'selected', field: 'revision' },
            },
          ],
        },
      ],
    });
}

/**
 * PAIRS-FIX-1: a record type whose lines already take stock gets its stages
 * afterwards. Its stock setting is derived again from them, as
 * `extendLifecycle` does, so the order in which the two were added does not
 * matter. A record type without such lines is untouched.
 */
export function declareLifecycle(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareLifecycle' }>,
): Outcome | null {
  if (!takesStock(authored, patch.entity))
    return declareLifecycleShape(authored, patch);
  const before = structuredClone(authored);
  return (
    declareLifecycleShape(authored, patch) ??
    redeclareLineStock(authored, before, patch.entity, undefined)
  );
}

function declareLifecycleShape(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareLifecycle' }>,
): Outcome | null {
  const entity = list(authored, 'entities').find(
    (candidate) => candidate.entityId === patch.entity,
  );
  if (!entity)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `There is no record type ${patch.entity}.`,
    );
  if (!isTenantId(patch.entity))
    return unsupported(
      'first-party lifecycle changes',
      'Choose a tenant record type for this lifecycle.',
    );
  // LINE-ROWS-1 (G6): a line row has no list or record page of its own, so
  // its status and moves live in its header page's line table.
  const lineHeader = lineTableHeader(authored, patch.entity);
  if (
    patch.receiveStock &&
    (lineHeader || (patch.progress && !patch.progress.referenceMatch))
  )
    return unsupported(
      'stock receipt on a line or progress record',
      'Choose a separate document with its own lines to receive stock.',
    );
  if (patch.sendStockBack && (lineHeader || patch.receiveStock))
    return unsupported(
      'sending goods back from a line or a receipt',
      'Choose a separate document with its own lines to send goods back.',
    );
  if (lineHeader && patch.progress)
    return unsupported(
      'line progress on an individual row',
      'Choose the lifecycle of the record that owns the lines.',
    );
  if (lineHeader && !lineHeader.dataset)
    return unsupported(
      'lifecycles on line tables',
      'This line table has no line table on its header page to move lines from.',
    );
  if (lineHeader && patch.transitions.some((transition) => transition.cancels))
    return unsupported(
      'a line table move that cancels the record',
      MOVE_KIND_SENTENCES.lineTable(String(entity.label ?? patch.entity)),
    );
  if (
    list(authored, 'stateMachines').some(
      (machine) => (machine.entity as Json).targetId === patch.entity,
    )
  ) {
    return unsupported(
      'editing a declared lifecycle',
      'This record type already has a lifecycle.',
    );
  }
  const stateSlugs = patch.states.map((state) => slug(state.label));
  const transitionSlugs = patch.transitions.map((transition) =>
    slug(transition.label),
  );
  if (firstDuplicate(stateSlugs) || firstDuplicate(transitionSlugs))
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      'Use distinct names for the states and for the actions.',
    );
  const initial = slug(patch.initial);
  const stateNames = new Set(stateSlugs);
  if (
    !stateNames.has(initial) ||
    patch.transitions.some(
      (transition) =>
        !stateNames.has(slug(transition.from)) ||
        !stateNames.has(slug(transition.to)) ||
        slug(transition.from) === slug(transition.to),
    )
  ) {
    return unsupported(
      'invalid lifecycle state',
      'The initial state and both ends of every action must be declared, and actions must move to a different state.',
    );
  }
  const lockProblem = lockedStageProblem(patch, lineHeader !== null);
  if (lockProblem)
    return unsupported('locking this stage of a lifecycle', lockProblem);
  const namespace = namespaceOf(authored);
  const local = localOf(patch.entity);
  const id = (kind: string, suffix = '') =>
    `${namespace}:${kind}.${local}${suffix}`;
  const reference = (kind: string, targetId: string) => ({
    kind,
    schemaVersion: version,
    targetId,
  });
  const stateRef = (name: string) =>
    reference('stateReference', id('state', `_${name}`));
  const machineId = id('machine');
  const stateFieldId = `${namespace}:derived_state_field.${machineId.split(':')[1]}`;
  const entityRef = reference('entityReference', patch.entity);
  // Ids are slugs of labels, and a line's ids extend its header's: "Lines
  // out" on a header and "Out" on its lines would share one id. Any id this
  // lifecycle would mint that already exists is refused, never re-pointed.
  const collision = lifecycleIdCollision(authored, [
    machineId,
    ...stateSlugs.map((name) => stateRef(name).targetId),
    ...(patch.receiveStock
      ? [
          id('permission', '_action_receive_stock'),
          id('operation', '_action_receive_stock'),
        ]
      : []),
    ...(patch.sendStockBack
      ? [
          id('permission', '_action_move_goods'),
          id('operation', '_action_move_goods'),
        ]
      : []),
    ...transitionSlugs.flatMap((name) => [
      id('transition', `_${name}`),
      id('permission', `_action_${name}`),
      id('operation', `_action_${name}`),
    ]),
  ]);
  if (collision)
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `The name of a state or action is already used here (${collision}); choose another.`,
    );
  if (patch.receiveStock) {
    const problem = receiveLifecycleStock(
      authored,
      patch,
      patch.receiveStock,
      stateFieldId,
    );
    if (problem) return problem;
  }
  if (patch.sendStockBack) {
    const problem = sendLifecycleStockBack(
      authored,
      patch,
      patch.sendStockBack,
      stateFieldId,
    );
    if (problem) return problem;
  }
  const declared: Json = {
    entity: entityRef,
    initialState: stateRef(initial),
    kind: 'stateMachineDefinition',
    machineId,
    schemaVersion: version,
    states: patch.states.map((state, index) => ({
      ...(state.locked && { editing: 'locked' }),
      kind: 'stateDefinition',
      label: state.label,
      orderKey: (index + 1) * 10,
      schemaVersion: version,
      stateId: stateRef(stateSlugs[index]!).targetId,
      terminal: !patch.transitions.some(
        (transition) => slug(transition.from) === stateSlugs[index],
      ),
    })),
    transitions: patch.transitions.map((transition, index) => ({
      fromState: stateRef(slug(transition.from)),
      kind: 'transitionDefinition',
      label: transition.label,
      // MOVE-KIND-1: only the owner's tick says a move cancels.
      ...(transition.cancels && { meaning: 'cancels' }),
      orderKey: (index + 1) * 10,
      permission: reference(
        'permissionReference',
        id('permission', `_action_${transitionSlugs[index]}`),
      ),
      schemaVersion: version,
      toState: stateRef(slug(transition.to)),
      transitionId: id('transition', `_${transitionSlugs[index]}`),
    })),
  };
  const first = stagesComeBack(authored, declared);
  if (first !== null)
    return unsupported(
      'another first stage than before',
      `${String(entity.label)} had stages before, and its records still stand at them. A new one starts at “${first}”, as it did then: choose “${first}” as the first stage. You can add others after it.`,
    );
  push(authored, 'stateMachines', declared);
  for (const [index, transition] of patch.transitions.entries()) {
    const localAction = transitionSlugs[index]!;
    const permissionId = id('permission', `_action_${localAction}`);
    push(authored, 'permissions', {
      action: 'transition',
      kind: 'permissionDefinition',
      label: transition.label,
      permissionId,
      resource: entityRef,
      schemaVersion: version,
    });
    push(authored, 'operations', {
      confirmation: 'humanRequired',
      effect: {
        kind: 'transitionStateEffect',
        schemaVersion: version,
        transition: reference(
          'transitionReference',
          id('transition', `_${localAction}`),
        ),
      },
      kind: 'operationDefinition',
      label: transition.label,
      module: entity.module,
      operationId: id('operation', `_action_${localAction}`),
      permission: reference('permissionReference', permissionId),
      precondition: statePrecondition(
        stateFieldId,
        stateRef(slug(transition.from)).targetId,
      ),
      readBack: reference('queryReference', id('query', '_get')),
      schemaVersion: version,
      tier: 'o0',
    });
  }
  for (const query of list(authored, 'queries')) {
    if ((query.sourceEntity as Json).targetId !== patch.entity) continue;
    // Only plain q0 reads grow a state column; a read-model query (the booking
    // availability list) is not a record read and would repeat the column id.
    if (query.tier !== 'q0' || query.readModel) continue;
    // X17-S4 (confirm item 2, H19): the booking-detail get behind
    // `<own>_bookings` keeps its one title selection.
    if (
      (query.permission as Json | undefined)?.targetId ===
      ownerBookingsIds(patch.entity).permissionId
    )
      continue;
    const selections = query.selections as Json[];
    selections.push({
      field: reference('fieldReference', stateFieldId),
      kind: 'querySelection',
      orderKey: nextOrder(selections),
      schemaVersion: version,
      selectionId: id('selection', `_${String(query.queryType)}_state`),
    });
  }
  if (lineHeader) {
    lineLifecycleSurface(
      authored,
      lineHeader.dataset!,
      patch.entity,
      stateFieldId,
      patch.transitions.map((transition, index) => ({
        label: transition.label,
        slug: transitionSlugs[index]!,
        from: stateRef(slug(transition.from)).targetId,
      })),
    );
    return null;
  }
  const surfaces = list(authored, 'surfaces');
  const detail = surfaces.find(
    (surface) => surface.surfaceId === id('surface', '_detail'),
  )!;
  const form = surfaces.find(
    (surface) => surface.surfaceId === id('surface', '_form'),
  )!;
  const machine = list(authored, 'stateMachines').find(
    (candidate) => candidate.machineId === machineId,
  )!;
  if (patch.progress) {
    const problem = countLifecycleLines(
      authored,
      patch.entity,
      machine,
      patch.progress,
    );
    if (problem) return problem;
  }
  if (form.documentEditor) {
    Object.assign(
      form.documentEditor,
      editorLifecycle(authored, patch.entity, machine),
    );
  }
  if (lockedStatesOf(machine).length) settleEditLimits(authored, patch.entity);
  const listing = surfaces.find(
    (surface) => surface.surfaceId === id('surface', '_list'),
  )!.list as Json;
  const columns = listing.columns as Json[];
  const statusColumn = {
    columnId: id('column', '-status'),
    field: stateFieldId,
    label: 'Status',
    orderKey: nextOrder(columns),
  };
  if (columns.length >= LIST_COLUMN_DISPLAY_LIMIT) {
    // The status is what a person scans a list for: it takes the last
    // non-title column's place. That field stays available to Arrange.
    const demote = columns.findLastIndex((column) => column.role !== 'title');
    if (demote < 0)
      return unsupported(
        'a status column on a list with no replaceable column',
        'Hide one list column before adding a lifecycle.',
      );
    columns.splice(demote, 1);
  }
  columns.push({
    ...statusColumn,
    priority: columns.length,
    role: 'status',
    sortable: true,
    statusRoles: patch.states.flatMap((state) =>
      state.role
        ? [
            {
              value: stateRef(slug(state.label)).targetId,
              role: state.role,
            },
          ]
        : [],
    ),
  });
  const composition = recordComposition(authored, detail, patch.entity);
  const fields = composition.fields as Json[];
  const stateCondition = (state: string) => ({
    value: { source: 'record', field: stateFieldId },
    operator: 'equals',
    compare: state,
  });
  fields.push({ ...statusColumn, orderKey: nextOrder(fields) });
  composition.presentation = {
    ...(composition.presentation as Json),
    header: {
      title: fields[0]!.columnId,
      facts: [],
      subtitle: [],
      status: statusColumn.columnId,
    },
    recordActions: 'progressive',
    technicalDetails: 'progressive',
    progression: {
      title: `${String(entity.label)} status`,
      steps: patch.states.map((state, index) => ({
        label: state.label,
        current: [stateCondition(stateRef(stateSlugs[index]!).targetId)],
        complete: [],
      })),
      next: [],
    },
  };
  return null;
}

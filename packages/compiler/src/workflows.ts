import {
  engineTransitionMoves,
  type EngineTransitionMove,
} from '../../canonical-model/src/engine-transition-moves.js';
import type { WorkflowDefinition } from '../../canonical-model/src/schemas.js';
import { workflowTriggerReaderFloor } from '../../canonical-model/src/workflow-trigger-events.js';
import {
  type EngineFactMove,
  engineFactDeclarations,
  engineFactTriggerValues,
} from '../../canonical-model/src/engine-facts.js';
import {
  scheduleFieldContract,
  scheduleOffsetRefusal,
} from '../../canonical-model/src/workflow-schedule.js';
import { conditionTriggerRefusal } from '../../canonical-model/src/workflow-condition.js';
import { hashCanonical } from './hash.js';
import { linkableAction } from '../../canonical-model/src/linked-step.js';
import type { StepActionKind } from '../../canonical-model/src/step-catalog.js';

type CatalogEntry = Record<string, unknown>;

export class WorkflowGrantBindingError extends Error {
  constructor(
    readonly grantId: string | null,
    readonly rule = 'Workflow grant does not resolve to a supported callable.',
  ) {
    super(
      grantId
        ? `Workflow grant does not resolve: ${grantId}`
        : 'Workflow SDK catalog missing',
    );
  }
}

function selectGrants(
  payload: unknown,
  collection: 'operations' | 'queries',
  ids: readonly string[],
) {
  const values = (payload as Record<string, unknown> | null)?.[collection];
  if (!Array.isArray(values)) throw new WorkflowGrantBindingError(null);
  const idKey = collection === 'operations' ? 'operationId' : 'queryId';
  return ids.map((id) => {
    const entry = (values as CatalogEntry[]).find(
      (candidate) =>
        candidate[idKey] === id && candidate.lifecycle === 'active',
    );
    if (
      !entry ||
      (collection === 'operations' &&
        (entry.tier !== 'o0' || !entry.inputContract)) ||
      (collection === 'queries' && entry.readModel)
    )
      throw new WorkflowGrantBindingError(id);
    return entry;
  });
}

/** What the effects of an operation are that a person's button does to ONE
 * record that is there: only such an act can be proposed. */
export const PROPOSABLE_EFFECTS: ReadonlySet<string> = new Set([
  'updateRecordEffect',
  'transitionStateEffect',
  'archiveRecordEffect',
  'restoreRecordEffect',
  'registeredCapabilityEffect',
]);

/** The acts of engines that a yes to one proposal does whole, in one
 * transaction with the mark that it is done (`linkableAction`'s kinds). */
const PROPOSABLE_ACTIONS: ReadonlySet<string> = new Set<StepActionKind>([
  'makeRecord',
  'setField',
]);

/** The moves that also do steps: their own, or a company rule's. */
const stepsOfMoves = (revision: unknown): ReadonlySet<string> => {
  const { stateMachines = [], logicBlocks = [] } = revision as {
    readonly stateMachines?: readonly CatalogEntry[];
    readonly logicBlocks?: readonly {
      readonly uses?: readonly {
        readonly proposes?: { readonly transitionId: string };
      }[];
    }[];
  };
  return new Set([
    ...stateMachines.flatMap((machine) =>
      (machine.transitions as readonly CatalogEntry[]).flatMap((move) =>
        (move.linkedSteps as readonly unknown[] | undefined)?.length
          ? [String(move.transitionId)]
          : [],
      ),
    ),
    ...logicBlocks.flatMap(({ uses }) =>
      (uses ?? []).flatMap(({ proposes }) =>
        proposes ? [proposes.transitionId] : [],
      ),
    ),
  ]);
};

/**
 * CODE-FLOW-1: why an act cannot be a prepared press, or null. The list is
 * closed: an act that commits in several parts, decides something, gives a
 * right or is a person's own clock is none, and says so when it is drafted.
 */
export function proposalProblem(
  revision: Parameters<typeof linkableAction>[0],
  operationId: string,
): string | null {
  const operation = revision.operations.find(
    (one) => one.operationId === operationId && one.lifecycle !== 'retired',
  ) as
    | (CatalogEntry & {
        readonly effect: {
          readonly kind: string;
          readonly transition?: { readonly targetId: string };
        };
        readonly label?: string;
      })
    | undefined;
  // What does not resolve is refused by the grant itself.
  if (!operation) return null;
  const act = `“${operation.label ?? operationId}”`;
  if (operation.effect.kind === 'createRecordEffect')
    return `A workflow makes a new record by itself or proposes a button that makes one; it cannot propose ${act}.`;
  const approved = (
    revision as { readonly stateMachines?: readonly CatalogEntry[] }
  ).stateMachines?.some((machine) =>
    (machine.transitions as readonly CatalogEntry[]).some(
      ({ transitionId, approval }) =>
        transitionId === operation.effect.transition?.targetId &&
        approval !== undefined,
    ),
  );
  if (approved || operation.changeApproval !== undefined)
    return `${act} needs an approval of its own, so a workflow cannot propose it: a person asks for it on the record.`;
  if (
    stepsOfMoves(revision).has(operation.effect.transition?.targetId ?? '') ||
    operation.opens !== undefined
  )
    return `A workflow cannot propose ${act} yet: it also does other steps, and those are read on the record's own page. A person presses it there.`;
  if (operation.effect.kind !== 'registeredCapabilityEffect')
    return PROPOSABLE_EFFECTS.has(operation.effect.kind)
      ? null
      : `A workflow cannot propose ${act}.`;
  const types = (
    revision as unknown as { readonly entities: readonly CatalogEntry[] }
  ).entities;
  const kind = types
    .map(({ entityId }) =>
      linkableAction(revision, operationId, String(entityId)),
    )
    .find((one) => one?.kind)?.kind;
  if (!kind || !PROPOSABLE_ACTIONS.has(kind))
    return `A workflow cannot propose ${act} yet: its button does more than one yes can prepare. A person presses it on the record.`;
  if (kind !== 'makeRecord') return null;
  const button = (
    (revision as { readonly documentGenerations?: readonly CatalogEntry[] })
      .documentGenerations ?? []
  ).find((one) => one.operationId === operationId);
  return (button?.target as CatalogEntry | undefined)?.repeat === 'once'
    ? null
    : `A workflow can propose only a button that makes its record once for each record; ${act} makes another at every press.`;
}

/** CODE-FLOW-1: the acts a body may propose. Of either tier: the body runs
 * none of them, a person does. */
function selectProposed(payload: unknown, ids: readonly string[]) {
  const values = (payload as Record<string, unknown> | null)?.operations;
  if (!Array.isArray(values)) throw new WorkflowGrantBindingError(null);
  const byId = new Map(
    (values as CatalogEntry[]).map((entry) => [entry.operationId, entry]),
  );
  return ids.map((id) => {
    const entry = byId.get(id);
    if (
      entry?.lifecycle !== 'active' ||
      !entry.inputContract ||
      !PROPOSABLE_EFFECTS.has(
        String((entry.effect as { kind?: unknown } | undefined)?.kind),
      )
    )
      throw new WorkflowGrantBindingError(id);
    return entry;
  });
}

export class WorkflowTriggerBindingError extends Error {
  constructor(
    readonly recordTypeId: string,
    /** The machine or state that refused, when the type itself resolved. */
    readonly subject: string = recordTypeId,
    readonly rule: string = 'Workflow trigger names a stored record type with one owning company.',
  ) {
    super(
      subject === recordTypeId
        ? `Workflow trigger record type does not resolve: ${recordTypeId}`
        : `Workflow trigger does not resolve on ${recordTypeId}: ${subject}`,
    );
  }
}

/**
 * ADR-0073 A1 admission for general members: the record type is a stored
 * entity of the release with exactly one owning company per record, because a
 * run needs a company scope, and the release creates it through an active
 * create operation, whose governed writer records each creation. A type that
 * only a writer without that guarantee creates (a projection, a ledger row, a
 * provisioned lock) fails closed. Returns whether any general member is
 * declared.
 */
export function workflowTriggerRecordTypes(
  storagePayload: unknown,
  operationsPayload: unknown,
): ReadonlySet<string> {
  const entities = (storagePayload as { entities?: unknown } | null)?.entities;
  const operations = (operationsPayload as { operations?: unknown } | null)
    ?.operations;
  const created = new Set(
    (Array.isArray(operations) ? (operations as CatalogEntry[]) : [])
      .filter(
        (operation) =>
          operation.lifecycle === 'active' &&
          (operation.effect as { kind?: unknown } | undefined)?.kind ===
            'createRecordEffect',
      )
      .map(
        (operation) =>
          (operation.effect as { entity?: { targetId?: unknown } }).entity
            ?.targetId,
      ),
  );
  return new Set(
    (Array.isArray(entities) ? (entities as CatalogEntry[]) : [])
      .filter(
        (entity) =>
          entity.lifecycle === 'active' &&
          entity.storageClass === 'dedicatedTable' &&
          (entity.legalEntity as { nullable?: unknown } | undefined)
            ?.nullable === false &&
          created.has(entity.entityId),
      )
      .map((entity) => String(entity.entityId)),
  );
}

export interface MachineSource {
  readonly stateMachines?: readonly {
    readonly entity: { readonly targetId: string };
    readonly lifecycle?: string;
    readonly machineId: string;
    readonly stateField?: { readonly fieldId: string };
    readonly states: readonly {
      readonly stateId: string;
      readonly label: string;
    }[];
    readonly transitions: readonly {
      readonly transitionId: string;
      readonly fromState: { readonly targetId: string };
      readonly toState: { readonly targetId: string };
    }[];
  }[];
  readonly operations?: readonly {
    readonly operationId?: string;
    readonly documentPosting?:
      | {
          readonly header: { readonly entity: string };
          readonly state?: {
            readonly field: string;
            readonly from: string;
            readonly to: string;
          };
        }
      | undefined;
    readonly lifecycle?: string;
    readonly effect: {
      readonly kind: string;
      readonly transition?: { readonly targetId: string };
    };
  }[];
}

/**
 * Amendment 10 (DOCUMENT-POSTING, TRAIN-AA): the record types and state fields
 * an active operation's declared block moves outside the generic transition
 * writer. Such a move is not a declared transition, so "every transition is
 * generic" cannot see it; the machine is refused here instead.
 */
export function blockMovedMachines(revision: MachineSource): {
  readonly entities: ReadonlySet<string>;
  readonly stateFields: ReadonlySet<string>;
} {
  const entities = new Set<string>();
  const stateFields = new Set<string>();
  for (const operation of revision.operations ?? []) {
    if (operation.lifecycle === 'retired' || !operation.documentPosting)
      continue;
    const { header, state } = operation.documentPosting;
    // UNIT-STOCK-1: a stock transfer moves no state of its unit.
    if (!state) continue;
    if (header?.entity) entities.add(header.entity);
    if (state?.field) stateFields.add(state.field);
  }
  return { entities, stateFields };
}

export function isBlockMoved(
  machine: NonNullable<MachineSource['stateMachines']>[number],
  moved: ReturnType<typeof blockMovedMachines>,
): boolean {
  return (
    moved.entities.has(machine.entity.targetId) ||
    (machine.stateField !== undefined &&
      moved.stateFields.has(machine.stateField.fieldId))
  );
}

/**
 * X3 A2: the machines a writer other than the generic transition writer
 * moves, by local name (`<namespace>:machine.<local>`), from the state-writer
 * census (test/architecture/record-state-writers.test.ts asserts this list is
 * exactly the census's). Capability executors and the posting definer move
 * them, so no guard may be bound to them, whatever generic moves they also
 * declare. Matched by local name in every namespace (fail closed).
 */
export const KERNEL_MOVED_MACHINES: readonly string[] = Object.freeze([
  'bookkeeping_draft_lifecycle',
  'purchase_order_lifecycle',
  'sales_order_lifecycle',
]);

/**
 * X3 A2: the machines a transition guard may bind, by machine ID: active, not
 * moved by a declared block, every transition performed by an active generic
 * operation, and not moved by any kernel writer (KERNEL_MOVED_MACHINES).
 * Decided per exact machine, never per record type, so an admissible sibling
 * machine never vouches for a mixed one.
 */
export function guardableMachineIds(
  revision: MachineSource,
): ReadonlySet<string> {
  const generic = new Set(
    (revision.operations ?? [])
      .filter(
        (operation) =>
          operation.lifecycle !== 'retired' &&
          operation.effect.kind === 'transitionStateEffect',
      )
      .map((operation) => operation.effect.transition?.targetId),
  );
  const moved = blockMovedMachines(revision);
  const result = new Set<string>();
  for (const machine of revision.stateMachines ?? []) {
    if (machine.lifecycle === 'retired' || isBlockMoved(machine, moved))
      continue;
    const local = machine.machineId.slice(
      machine.machineId.indexOf(':machine.') + ':machine.'.length,
    );
    if (
      !machine.machineId.includes(':machine.') ||
      KERNEL_MOVED_MACHINES.includes(local)
    )
      continue;
    if (
      machine.transitions.length > 0 &&
      machine.transitions.every(({ transitionId }) => generic.has(transitionId))
    )
      result.add(machine.machineId);
  }
  return result;
}

/** A subscription needs coverage for every machine edge, including moves
 * the engine binding supplies outside the machine's transition table. */
export function workflowTransitionTargets(
  revision: MachineSource,
  engineMoves: readonly EngineTransitionMove[] = [],
): ReadonlyMap<
  string,
  {
    readonly machineId: string;
    readonly engineMoved: boolean;
    readonly states: ReadonlyMap<
      string,
      { readonly label: string; readonly fromStateIds: readonly string[] }
    >;
  }
> {
  const generic = new Set(
    (revision.operations ?? [])
      .filter(
        (operation) =>
          operation.lifecycle !== 'retired' &&
          operation.effect.kind === 'transitionStateEffect',
      )
      .map((operation) => operation.effect.transition?.targetId),
  );

  const blocks = (revision.operations ?? []).filter(
    (op) => op.lifecycle !== 'retired' && op.documentPosting,
  );
  const result = new Map<
    string,
    {
      machineId: string;
      engineMoved: boolean;
      states: Map<string, { label: string; fromStateIds: string[] }>;
    }
  >();
  for (const machine of revision.stateMachines ?? []) {
    if (machine.lifecycle === 'retired') continue;
    const engine = engineMoves.filter(
      (move) =>
        move.recordTypeId === machine.entity.targetId &&
        move.fieldId === machine.stateField?.fieldId,
    );
    if (
      blocks.some(
        ({ operationId, documentPosting: block }) =>
          block?.state &&
          block.header.entity === machine.entity.targetId &&
          !engine.some(
            (move) =>
              move.operationId === operationId &&
              move.from === block.state?.from &&
              move.to === block.state.to,
          ),
      )
    )
      continue;
    const moves: EngineFactMove[] = [...engine];
    let covered = true;
    for (const transition of machine.transitions) {
      const from = transition.fromState.targetId;
      const to = transition.toState.targetId;
      if (generic.has(transition.transitionId)) {
        moves.push({ from, to, via: 'command' });
      } else if (!engine.some((move) => move.from === from && move.to === to)) {
        covered = false;
        break;
      }
    }
    if (!covered || !moves.length) continue;
    const values = engineFactTriggerValues({
      values: machine.states.map(({ stateId, label }) => ({
        valueId: stateId,
        label,
      })),
      moves,
    });
    const states = new Map(
      [...values].map(([to, { label, fromValueIds }]) => [
        to,
        { label, fromStateIds: [...fromValueIds] },
      ]),
    );
    result.set(machine.entity.targetId, {
      machineId: machine.machineId,
      engineMoved: engine.length > 0,
      states,
    });
  }
  return result;
}

/**
 * ADR-0073 A1 engineFactChanged, WORKFLOW-3 s1b. Per (fact, owner type) an
 * active engine binding of the revision declares, the values a trigger may
 * name: entered by a declared move and by no timer move (E3; a timer move runs
 * under the arming command's older release and would never start a run), each
 * with the values it is entered from.
 */
export function workflowEngineFactTargets(revision: unknown): ReadonlyMap<
  string,
  {
    readonly factId: string;
    readonly recordTypeId: string;
    readonly values: ReturnType<typeof engineFactTriggerValues>;
  }
> {
  return new Map(
    engineFactDeclarations(revision).map((declaration) => [
      `${declaration.factId} ${declaration.ownerTypeId}`,
      {
        factId: declaration.factId,
        recordTypeId: declaration.ownerTypeId,
        values: engineFactTriggerValues(declaration),
      },
    ]),
  );
}

export function assertWorkflowTriggers(
  workflows: readonly WorkflowDefinition[],
  storagePayload: unknown,
  operationsPayload: unknown,
  revision: MachineSource = {},
): number {
  const admitted = workflowTriggerRecordTypes(
    storagePayload,
    operationsPayload,
  );
  const engineMoves = engineTransitionMoves(operationsPayload);
  const transitions = workflowTransitionTargets(revision, engineMoves);
  for (const { trigger } of workflows) {
    if (typeof trigger === 'string') continue;
    if (!admitted.has(trigger.recordTypeId))
      throw new WorkflowTriggerBindingError(trigger.recordTypeId);
    if (trigger.kind === 'scheduledOnField') {
      assertScheduleField(trigger, storagePayload, revision);
      continue;
    }
    if (trigger.kind === 'conditionOnRecord') {
      // X4-CONDITION-TRIGGERS (A8): typed as a validation rule, own stored
      // fields only, nothing whose truth moves without a revision.
      const refusal = conditionTriggerRefusal(
        trigger,
        revision,
        storagePayload,
      );
      if (refusal)
        throw new WorkflowTriggerBindingError(
          trigger.recordTypeId,
          trigger.recordTypeId,
          refusal,
        );
      continue;
    }
    if (trigger.kind === 'engineFactChanged') {
      const declaration = engineFactDeclarations(revision).find(
        (candidate) =>
          candidate.factId === trigger.factId &&
          candidate.ownerTypeId === trigger.recordTypeId,
      );
      if (!declaration)
        throw new WorkflowTriggerBindingError(
          trigger.recordTypeId,
          trigger.factId,
          'Workflow trigger fact is not declared on this record type by an active engine binding.',
        );
      const declared = new Set(
        declaration.values.map(({ valueId }) => valueId),
      );
      for (const value of [trigger.toValueId, trigger.fromValueId])
        if (value !== undefined && !declared.has(value))
          throw new WorkflowTriggerBindingError(
            trigger.recordTypeId,
            value,
            'Workflow trigger value is not declared by the fact.',
          );
      const target = engineFactTriggerValues(declaration).get(
        trigger.toValueId,
      );
      if (!target)
        throw new WorkflowTriggerBindingError(
          trigger.recordTypeId,
          trigger.toValueId,
          declaration.moves.some(
            ({ to, via }) => to === trigger.toValueId && via === 'timer',
          )
            ? 'Workflow trigger value is entered by an engine timer, which runs under an older release (owed: a timer-release ruling).'
            : 'Workflow trigger value is entered by no declared move.',
        );
      if (
        trigger.fromValueId !== undefined &&
        !target.fromValueIds.includes(trigger.fromValueId)
      )
        throw new WorkflowTriggerBindingError(
          trigger.recordTypeId,
          trigger.fromValueId,
          'Workflow trigger from-value has no declared move into its value.',
        );
      continue;
    }
    if (trigger.kind !== 'recordTransitioned') continue;
    const target = transitions.get(trigger.recordTypeId);
    if (!target) {
      const machine = (revision.stateMachines ?? []).find(
        (candidate) =>
          candidate.lifecycle !== 'retired' &&
          candidate.entity.targetId === trigger.recordTypeId,
      );
      throw new WorkflowTriggerBindingError(
        trigger.recordTypeId,
        machine?.machineId ?? trigger.recordTypeId,
        !machine
          ? 'Workflow trigger record type declares no state machine.'
          : 'Workflow trigger machine has a transition no admitted writer performs.',
      );
    }
    const state = target.states.get(trigger.toStateId);
    if (!state)
      throw new WorkflowTriggerBindingError(
        trigger.recordTypeId,
        trigger.toStateId,
        'Workflow trigger state is not entered by an admitted transition.',
      );
    if (
      trigger.fromStateId !== undefined &&
      !state.fromStateIds.includes(trigger.fromStateId)
    )
      throw new WorkflowTriggerBindingError(
        trigger.recordTypeId,
        trigger.fromStateId,
        'Workflow trigger from-state has no admitted transition into its state.',
      );
  }
  return workflowTriggerReaderFloor(
    workflows.map(({ trigger }) => trigger),
    engineMoves,
  );
}

/**
 * ADR-0073 A1 scheduledOnField (X4-DATE-TRIGGERS): the field is a stored date
 * or UTC date-time of the record type, its current contract (logical type and
 * zone source) equals the one the author pinned, and its column is the date or
 * instant the registration sweep reads. A changed contract is refused by name
 * (ADR-0085 INCOMPATIBLE_TYPE), never reinterpreted.
 */
function assertScheduleField(
  trigger: Extract<WorkflowDefinition['trigger'], { kind: 'scheduledOnField' }>,
  storagePayload: unknown,
  revision: unknown,
): void {
  const contract = scheduleFieldContract(
    revision,
    trigger.recordTypeId,
    trigger.fieldId,
  );
  if (!contract)
    throw new WorkflowTriggerBindingError(
      trigger.recordTypeId,
      trigger.fieldId,
      'Workflow trigger field is not a date or UTC date-time field of this record type.',
    );
  if (
    contract.logicalType !== trigger.fieldContract.logicalType ||
    contract.zoneSource !== trigger.fieldContract.zoneSource
  )
    throw new WorkflowTriggerBindingError(
      trigger.recordTypeId,
      trigger.fieldId,
      `Workflow trigger field contract is ${contract.logicalType} with zone source ${contract.zoneSource}, not the pinned ${trigger.fieldContract.logicalType} with ${trigger.fieldContract.zoneSource} (INCOMPATIBLE_TYPE).`,
    );
  const refusal = scheduleOffsetRefusal(trigger);
  if (refusal)
    throw new WorkflowTriggerBindingError(
      trigger.recordTypeId,
      trigger.fieldId,
      refusal,
    );
  const entity = (
    ((storagePayload as { entities?: unknown } | null)?.entities ??
      []) as CatalogEntry[]
  ).find((candidate) => candidate.entityId === trigger.recordTypeId);
  const column = ((entity?.columns ?? []) as CatalogEntry[]).find(
    (candidate) => candidate.canonicalFieldId === trigger.fieldId,
  );
  const stored =
    contract.logicalType === 'date'
      ? column?.postgresqlType === 'date'
      : /^timestamp\([03]\) with time zone$/u.test(
          String(column?.postgresqlType),
        );
  if (!stored)
    throw new WorkflowTriggerBindingError(
      trigger.recordTypeId,
      trigger.fieldId,
      'Workflow trigger field has no stored date or instant column on its record type.',
    );
}

export function workflowSdkBindingDigest(
  grants: WorkflowDefinition['grants'],
  operations: unknown,
  queries: unknown,
): string {
  return hashCanonical('northstar.workflow-sdk-binding/v1', {
    operations: selectGrants(operations, 'operations', grants.operations),
    queries: selectGrants(queries, 'queries', grants.queries),
    ...(grants.proposes && {
      proposes: selectProposed(operations, grants.proposes),
    }),
  }).digest;
}

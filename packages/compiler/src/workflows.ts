import {
  engineTransitionMoves,
  type EngineTransitionMove,
} from '../../canonical-model/src/engine-transition-moves.js';
import type { WorkflowDefinition } from '../../canonical-model/src/schemas.js';
import {
  workflowFileFieldTargets,
  workflowTriggerReaderFloor,
} from '../../canonical-model/src/workflow-trigger-events.js';
import {
  type EngineFactMove,
  engineFactDeclarations,
  engineFactTriggerValues,
} from '../../canonical-model/src/engine-facts.js';
import {
  scheduleFieldContract,
  scheduleOffsetRefusal,
} from '../../canonical-model/src/workflow-schedule.js';
import {
  clockView,
  clockViewProblem,
} from '../../canonical-model/src/clock-start.js';
import { conditionTriggerRefusal } from '../../canonical-model/src/workflow-condition.js';
import { hashCanonical } from './hash.js';
import { PROPOSABLE_EFFECTS } from '../../canonical-model/src/workflow-rests.js';
import { buttonContract } from '../../canonical-model/src/popup-actions.js';
import { preparedEntry } from '../../canonical-model/src/prepared-acts.js';

type CatalogEntry = Record<string, unknown>;

export class WorkflowGrantBindingError extends Error {
  constructor(readonly grantId: string | null) {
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

/** CODE-FLOW-1: the acts a body may propose. Of either tier: the body runs
 * none of them, a person does. */
function selectProposed(payload: unknown, ids: readonly string[]) {
  const values = (payload as Record<string, unknown> | null)?.operations;
  if (!Array.isArray(values)) throw new WorkflowGrantBindingError(null);
  const byId = new Map(
    (values as CatalogEntry[]).map((entry) => [entry.operationId, entry]),
  );
  return ids.map((id) => {
    // STANDING-YES-1: an act of an engine is what its button asks and does.
    const engine = preparedEntry(id);
    if (engine) return { operationId: id, contract: buttonContract(engine) };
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

const entitiesOf = (storagePayload: unknown): readonly CatalogEntry[] => {
  const entities = (storagePayload as { entities?: unknown } | null)?.entities;
  return Array.isArray(entities) ? (entities as CatalogEntry[]) : [];
};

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
    entitiesOf(storagePayload)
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
  for (const { trigger, grants } of workflows) {
    // MAIL-2: an email names no record type of the design.
    if (typeof trigger === 'string' || trigger.kind === 'mail') continue;
    if (trigger.kind === 'clock') {
      if (trigger.each) assertClockView(trigger.each, revision, storagePayload);
      continue;
    }
    if (
      trigger.kind === 'file' &&
      entitiesOf(storagePayload).some(
        ({ entityId, legalEntity }) =>
          entityId === trigger.recordTypeId && !legalEntity,
      )
    )
      throw new WorkflowTriggerBindingError(
        trigger.recordTypeId,
        trigger.recordTypeId,
        'Files of this type belong to no company, so they can start nothing. Choose a type that belongs to a company.',
      );
    if (!admitted.has(trigger.recordTypeId))
      throw new WorkflowTriggerBindingError(trigger.recordTypeId);
    if (trigger.kind === 'scheduledOnField') {
      assertScheduleField(trigger, storagePayload, revision);
      continue;
    }
    if (trigger.kind === 'file') {
      if (
        !workflowFileFieldTargets(revision).some(
          ({ recordTypeId, fieldId }) =>
            recordTypeId === trigger.recordTypeId &&
            fieldId === trigger.fieldId,
        )
      )
        throw new WorkflowTriggerBindingError(
          trigger.recordTypeId,
          trigger.fieldId,
          'Workflow trigger field is not a files field of this record type.',
        );
      if (grants.papers?.some(({ sender }) => sender))
        throw new WorkflowTriggerBindingError(
          trigger.recordTypeId,
          trigger.fieldId,
          'A file that is handed in has no sender to compare. Leave the sender out.',
        );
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

/** START-1: a clock that looks for records asks a saved view of the type, one
 * that finds the same whoever looks: nobody is signed in then. */
function assertClockView(
  {
    recordTypeId,
    viewId,
  }: NonNullable<
    Extract<WorkflowDefinition['trigger'], { kind: 'clock' }>['each']
  >,
  revision: unknown,
  storagePayload: unknown,
): void {
  const refuse = (rule: string) =>
    new WorkflowTriggerBindingError(recordTypeId, viewId, rule);
  const entities = ((storagePayload as { entities?: unknown } | null)
    ?.entities ?? []) as CatalogEntry[];
  if (
    !entities.some(
      (one) =>
        one.entityId === recordTypeId &&
        one.lifecycle === 'active' &&
        (one.legalEntity as { nullable?: unknown } | undefined)?.nullable ===
          false,
    )
  )
    throw new WorkflowTriggerBindingError(recordTypeId);
  const found = clockView(revision, recordTypeId, viewId);
  if (!found)
    throw refuse('Workflow clock names a saved view of this record type.');
  const problem = clockViewProblem(found.view);
  if (problem) throw refuse(problem);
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
    // What each gives is worked out from the live design (`enginesInUse`).
    ...(grants.reads && { reads: grants.reads }),
    // What may be filled stands in the grant itself; the design is asked anew
    // whenever it changes (`workflowRestsBecause`).
    ...(grants.papers && { papers: grants.papers }),
    // RING-1: another statement is another workflow.
    ...(grants.states && { states: grants.states }),
  }).digest;
}

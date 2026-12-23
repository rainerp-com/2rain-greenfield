import { engineFactDeclarations } from '../../canonical-model/src/engine-facts.js';
import type { WorkflowDefinition } from '../../canonical-model/src/schemas.js';

interface Labelled {
  readonly entities: readonly {
    readonly entityId: string;
    readonly label: string;
  }[];
  readonly fields: readonly {
    readonly fieldId: string;
    readonly label: string;
  }[];
  readonly stateMachines?: readonly {
    readonly states: readonly {
      readonly stateId: string;
      readonly label: string;
    }[];
  }[];
}

/**
 * HAPPENED-1: what starts an automation, in the words of the screen, for the
 * person who approves it. A name that cannot be found is shown as its ID,
 * never left out.
 */
export function workflowStartWords(
  trigger: WorkflowDefinition['trigger'],
  revision: unknown,
): string {
  if (typeof trigger === 'string') return 'A posted goods receipt starts it.';
  const { entities, fields, stateMachines = [] } = revision as Labelled;
  const type = `“${
    entities.find((e) => e.entityId === trigger.recordTypeId)?.label ??
    trigger.recordTypeId
  }”`;
  const from = (label: string | undefined) => (label ? ` from “${label}”` : '');
  switch (trigger.kind) {
    case 'recordCreated':
      return `Each new ${type} record starts it.`;
    case 'recordTransitioned': {
      const states = stateMachines.flatMap((m) => m.states);
      const label = (id: string | undefined) =>
        id && (states.find((s) => s.stateId === id)?.label ?? id);
      return `Each ${type} record that moves${from(label(trigger.fromStateId))} to “${label(trigger.toStateId)}” starts it.`;
    }
    case 'engineFactChanged': {
      const values =
        engineFactDeclarations(revision).find(
          (d) =>
            d.factId === trigger.factId &&
            d.ownerTypeId === trigger.recordTypeId,
        )?.values ?? [];
      const label = (id: string | undefined) =>
        id && (values.find((v) => v.valueId === id)?.label ?? id);
      return `Each time “${label(trigger.toValueId)}” is recorded on a ${type} record${from(label(trigger.fromValueId))}, it starts.`;
    }
    case 'scheduledOnField':
      return `The date in “${
        fields.find((f) => f.fieldId === trigger.fieldId)?.label ??
        trigger.fieldId
      }” of a ${type} record starts it.`;
    case 'conditionOnRecord':
      return `A ${type} record starts it when its condition becomes true.`;
  }
}

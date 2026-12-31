import {
  BANK_MATCHED_FACT,
  BANK_MATCHED_VALUES,
} from '../../canonical-model/src/bank-matched.js';
import { engineFactDeclarations } from '../../canonical-model/src/engine-facts.js';
import {
  workflowTriggerRecordType,
  type WorkflowDefinition,
} from '../../canonical-model/src/schemas.js';
import { clockView } from '../../canonical-model/src/clock-start.js';
import {
  preparedEntry,
  preparedOffers,
} from '../../canonical-model/src/prepared-acts.js';
import {
  TIME_CLOCK_STATE_FACT,
  TIME_CLOCK_VALUES,
} from '../../canonical-model/src/time-clock.js';
import { givesOldStart } from '../../canonical-model/src/workflow-trigger-events.js';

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
  if (typeof trigger === 'string')
    return givesOldStart(revision)
      ? 'A posted goods receipt starts it.'
      : 'Nothing here starts it: this version posts no goods receipt of its own.';
  const { entities, fields, stateMachines = [] } = revision as Labelled;
  const typeId = workflowTriggerRecordType(trigger);
  const type = `“${entities.find((e) => e.entityId === typeId)?.label ?? String(typeId)}”`;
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
      // Who may read what it makes learns this, with or without “See time”.
      const told =
        trigger.factId === TIME_CLOCK_STATE_FACT
          ? ` Whoever may read what it makes learns that somebody ${trigger.toValueId === TIME_CLOCK_VALUES.clockedOut ? 'left' : 'began work on'} that record, and when, but not who.`
          : trigger.factId === BANK_MATCHED_FACT
            ? ` Whoever may read what it makes learns that the bank ${trigger.toValueId === BANK_MATCHED_VALUES.matched ? 'showed that record' : 'does not show that record any more'}, and when, but not which line.`
            : '';
      return `Each time “${label(trigger.toValueId)}” is recorded on a ${type} record${from(label(trigger.fromValueId))}, it starts.${told}`;
    }
    case 'scheduledOnField':
      return `The date in “${
        fields.find((f) => f.fieldId === trigger.fieldId)?.label ??
        trigger.fieldId
      }” of a ${type} record starts it.`;
    case 'conditionOnRecord':
      return `A ${type} record starts it when its condition becomes true.`;
    case 'clock':
      return `A clock starts it. Nothing runs until somebody sets the time on the list of clocks, and that needs no new version.${
        trigger.each
          ? ` It then starts one run for each ${type} record that the view “${clockView(revision, trigger.each.recordTypeId, trigger.each.viewId)?.view.label ?? trigger.each.viewId}” finds at that moment, ${trigger.each.again === 'once' ? 'once for a record' : 'every time it is found'}.`
          : ''
      }`;
    case 'file': {
      const { documentFields = [] } = revision as {
        readonly documentFields?: readonly {
          readonly fieldId: string;
          readonly label: string;
        }[];
      };
      const field =
        documentFields.find((one) => one.fieldId === trigger.fieldId)?.label ??
        trigger.fieldId;
      return `A file or a photo that somebody puts in “${field}” of a ${type} record starts it, once for each file. Nothing runs until somebody lets it begin on the list of clocks, and that needs no new version. Whoever may add a file there can start it; it then works with the rights of whose start it is, not with theirs. A file that a workflow, a customer or this program itself puts there starts nothing.`;
    }
    case 'mail': {
      const { where = {}, takes = [] } = trigger;
      const some = (words: readonly string[]) =>
        words.map((one) => `“${one}”`).join(' or ');
      const asks = [
        where.sender && `it says it is from ${some(where.sender)}`,
        where.subject && `its subject has ${some(where.subject)}`,
        where.text && `its text has ${some(where.text)}`,
        where.files &&
          (where.files === 'with'
            ? 'it brings a file that is kept'
            : 'it brings no file that is kept'),
      ].filter((one) => one !== undefined);
      // Anybody can write any name: whoever approves has to know what is asked.
      const also = takes.map((one) => TAKES[one]);
      return [
        `An email that comes to a mailbox of the company starts it, once${asks.length ? `, if ${asks.join(', and ')}` : ''}. Nothing runs until somebody chooses the mailbox on the list of clocks, and that needs no new version.`,
        ...(also.length
          ? [`It also starts by ${also.join(', and by ')}.`]
          : []),
        ...(where.sender
          ? [
              takes.includes('notChecked')
                ? 'Anybody can write the name of a sender, and this workflow takes one that nobody checked.'
                : 'Anybody can write the name of a sender, so it starts only where your mail service checked it.',
            ]
          : ['It does not ask who the sender is, so anybody can start it.']),
        'What stands in an email is what a stranger wrote: this workflow gets it as text, and it gives nobody a right.',
      ].join(' ');
    }
  }
}
const TAKES = {
  failedCheck: 'one whose sender failed the check of your mail service',
  notChecked: 'one whose sender nobody checked',
  automatic: 'one that a machine wrote, or that came back',
  own: 'one that says it is from an address of your own company',
} as const;

type Row = Readonly<Record<string, unknown>>;
/**
 * CODE-FLOW-1: an act a workflow may propose, as its button says it and on
 * which record type, for the person who approves the workflow. A type that
 * cannot be told from the design is left out; the act itself never is.
 */
export function actWords(operationId: string, revision: unknown): string {
  const rows = (key: string): readonly Row[] => {
    const found = (revision as Row)[key];
    return Array.isArray(found) ? (found as readonly Row[]) : [];
  };
  const engine = preparedEntry(operationId);
  if (engine) {
    const on = (preparedOffers(revision).get(operationId) ?? []).map(
      ({ offer }) =>
        `“${String(rows('entities').find((one) => one.entityId === offer.entityId)?.label ?? offer.entityId)}”`,
    );
    return `“${engine.button.label}”${on.length ? ` on ${on.join(' or ')}` : ''}`;
  }
  const target = (value: unknown) =>
    (value as { readonly targetId?: string } | undefined)?.targetId;
  const operation = rows('operations').find(
    (one) => one.operationId === operationId,
  );
  const effect = operation?.effect as Row | undefined;
  const transition = target(effect?.transition);
  const type =
    target(effect?.entity) ??
    (transition &&
      target(
        rows('stateMachines').find((machine) =>
          (machine.transitions as readonly Row[]).some(
            (one) => one.transitionId === transition,
          ),
        )?.entity,
      )) ??
    rows('documentGenerations').find((one) => one.operationId === operationId)
      ?.sourceEntityId;
  const on = rows('entities').find((one) => one.entityId === type)?.label;
  return `“${String(operation?.label ?? operationId)}”${on ? ` on “${String(on)}”` : ''}`;
}

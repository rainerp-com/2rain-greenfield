/**
 * STEPS-1: the words for an action that does a short list of steps, and for a
 * step that may stay undone, for the owner's form, the assistant and whoever
 * approves the design. One place, so none of them can say something else.
 */
import {
  mergedSteps,
  stepsOfMove,
} from '../../canonical-model/src/merged-steps.js';
import {
  issuedFacts,
  linkableAction,
  dateFields,
  settableFields,
  stepTargetOf,
  actionWritesEntry,
  billsItsArrival,
  stepEntryPlanned,
  stepWritesEntry,
  type SettableField,
  type StepFieldValue,
} from '../../canonical-model/src/linked-step.js';
import {
  stepPosts,
  type StepActionKind,
} from '../../canonical-model/src/step-catalog.js';
import { relationLabels } from './relation-labels.js';

type Json = Record<string, unknown>;

export type StepWordsDesign = Design;
interface Design {
  readonly entities: readonly {
    readonly entityId?: unknown;
    readonly label?: unknown;
  }[];
  readonly operations?: readonly Json[] | undefined;
  readonly relations?: readonly Json[] | undefined;
  readonly stateMachines?: readonly Json[] | undefined;
}

const refOf = (value: unknown) =>
  (value as { readonly targetId?: unknown } | undefined)?.targetId;

/** What becomes of the action when the linked record's own rules say no. */
export function goesOnSentence(
  source: string,
  target: string,
  step: string,
): string {
  const lower = target.toLowerCase();
  return `If the ${lower}'s own rules refuse ${step} — it is in another stage, a check refuses, or an approval is missing — the ${source.toLowerCase()} goes on without it, and the page says what did not happen and why. A person who may not do ${step} stops everything: a missing right is never passed over.`;
}

/**
 * What a list says of itself as a whole. A step that may stay undone is not
 * part of “all or none”: every page says the same of it.
 */
export const listWholeness = (mayStayUndone: boolean): string =>
  mayStayUndone
    ? 'Everything else is done together, or none of it.'
    : 'All of it is done together, or none of it.';

/** `“Take” on the Job itself`, or `on the Visit its “Visit” link names`. */
export function stepPlace(
  step: string,
  target: string,
  link: string | null,
): string {
  return link === null
    ? `“${step}” on the ${target} itself`
    : `“${step}” on the ${target} its “${link}” link names`;
}

/** STEPS-2 (a): `today’s date`, `“High”`, `yes`: what a step writes. */
export function fieldValueWords(
  field: SettableField | undefined,
  value: StepFieldValue['value'],
  /** BILL-FIRST-1: what the date it is copied from is called. */
  named: (fieldId: string) => string = () => 'another date',
): string {
  if (value.kind === 'today') return 'the day the person confirms';
  if (value.kind === 'field')
    return `the day in “${named(value.fieldId)}” of the record`;
  if (typeof value.value === 'boolean') return value.value ? 'yes' : 'no';
  return `“${field?.options?.find(({ optionId }) => optionId === value.value)?.label ?? value.value}”`;
}

/** `Set Closed on to the day the person confirms`: the step as an action. */
export function setFieldWords(
  fields: readonly SettableField[],
  set: StepFieldValue,
  named?: (fieldId: string) => string,
): string {
  const field = fields.find(({ fieldId }) => fieldId === set.fieldId);
  return `Set ${field?.label ?? 'a field'} to ${fieldValueWords(field, set.value, named)}`;
}

const MAKES: Readonly<Record<StepActionKind, (who: string) => string>> = {
  setField: () =>
    'It is written first, before the action, with the same checks as editing the record by hand. What stood there is replaced, and the history keeps it.',
  takeStock: () =>
    'It takes the parts of that slip from stock, as Confirm on the slip does, with the same checks, right and postings.',
  issueBill: () =>
    'It issues that invoice, as Issue on the invoice does: with its number, tax and accounts, and with the separate right to issue. Before they confirm, the person reads the customer, the document date and the due date as they stand on the invoice; a due date nobody gave stays blank, and the page says so. An issued invoice can only be voided or credited. Nothing is sent to the customer.',
  moveGoods: () =>
    'It moves the goods of that document in stock, as its own button does, with the same checks, right and postings: what comes in stands in stock and in the books, on the day the document says. If its entry could not stand in the books, nothing of the action happens.',
  moveMade: () =>
    'It moves the new record on, as that button does on its own page, with the same rules and right, and counts what that button counts.',
  copyDay: () =>
    'It copies the day onto the new record, before anything of it is posted. Goods whose item moved since come in right after that movement; the person reads the day before they confirm.',
  makeSlip: (who) =>
    `It prepares a slip for everything still to be taken; nothing leaves stock until a person confirms the slip. When nothing is left to take, nothing of the action happens: a ${who} without parts, or whose parts were all taken by hand, cannot be moved by it, and needs another action without this step.`,
  makeRecord: () => 'It makes the new record as that button does.',
  billLines: (who) =>
    `It bills the lines onto a draft invoice; this step does not issue it. When there is nothing new to bill, nothing of the action happens: a ${who} that was already billed by hand cannot be moved by it, and needs another action without this step.`,
  billTime: () =>
    'It drafts every charge that is due by then, as Generate charges does, onto a draft invoice; this step does not issue it. What is on a draft or an issued invoice already is not charged again. Where charges are limited to stages, the stage this action leads to is one of them from now on. When more was billed than is owed, the person reads which invoice and how much before they confirm; nothing is credited by itself.',
  endLost: (who) =>
    `The booking of the ${who} ends on the day the action asks for, because the one it has booked is lost: what is charged by its use stops with that day, which is still charged. A day before that one went out, or one to come, is refused. Where its hand-over moved stock, a step of the same action must take it out of stock from the place it stands at, or nothing is done. Later bookings of it are named before the person confirms; they keep their hours and stage and are marked as needing another one.`,
  collect: (who) =>
    `It records on the ${who} that what it booked is collected and on its way back, at the moment of the press, with the right and the checks of that button: what is charged by its use stops then at the latest, and nobody else can have it until its return. Where that is recorded already, or it is back, the action goes on and says so.`,
  moveBooked: () =>
    'It moves the one the record has booked, as that button does on its own page, with the same checks and the same right.',
  addLine: () =>
    'It adds one line to the record, filled as chosen here, with the same checks and right as adding it by hand. A field of the booked one that is empty stops the action, and the page says which to fill in; 0.00 is a value.',
  takeBack: () =>
    'It takes back, all of it or none, what the last press of that action did: an issued invoice is made void and keeps its number, what left stock comes back at exactly the cost it left at, both dated the day of this press, a booking that ended goes on, what was moved moves back, and a line that was added is taken off. Each asks the right of its own button. If something relies on it since, such as a payment or a credit, it is refused and named.',
  clockIn: () =>
    'It clocks in the person who confirms, and never anybody else.',
  clockOut: () =>
    'It clocks out the person who confirms, without a note, and never anybody else.',
};

/**
 * STEPS-2, B2: a list that issues into the books without dating the invoice:
 * a new one has no document date, so the list would be refused each time. A
 * warning, not a refusal: a draft may have been dated by hand.
 */
export const undatedIssueWarning = (
  action: string,
  type: string,
  maker: string,
  dateLabel: string,
): string =>
  `No step of “${action}” dates the ${type} it issues, and the books need its ${dateLabel}: a new ${type.toLowerCase()} has none, so “${action}” would be refused. Also add the step “Set ${dateLabel} to the day the person confirms” on the ${type} that “${maker}” makes. Without it, “${action}” can issue only onto a draft that somebody dated by hand before.`;

/**
 * LEDGER-ENTRIES-1: a list that writes two journal entries, one of them of a
 * type the journal takes only by itself (`stepEntryPlanned`). A warning: a
 * company that books only one of the two can do it. Parts at their cost and a
 * customer's invoice go together and are not warned about.
 */
export const twoEntriesWarning = (action: string): string =>
  `“${action}” posts two or more documents, and one of them is a credit or a supplier’s document. The books take such a document only by itself, so in a company that books both, “${action}” is refused each time. For such a company put the two on different actions.`;

/** The same where the action's own posting rule posts its record. */
export const ownRuleEntryWarning = (action: string): string =>
  `“${action}” also posts the record itself into the books, by its posting rule. The books take that entry only by itself, so in a company that books the parts or the invoice too, “${action}” is refused each time. For such a company put them on different actions.`;

/** The same for a stored list; empty when each invoice it issues is dated. */
function undatedIssues(
  design: Design,
  action: string,
  steps: readonly Json[],
): string[] {
  return steps.flatMap((step) => {
    // BILL-FIRST-1: one that is there was dated by whoever entered it.
    if (step.madeBy === undefined || step.setField) return [];
    const facts = issuedFacts(design, String(step.operationId));
    const field = facts?.documentDateFieldId;
    if (
      !facts?.needsDate ||
      !field ||
      steps.some(
        (one) =>
          one.madeBy === step.madeBy &&
          (one.setField as StepFieldValue | undefined)?.fieldId === field,
      )
    )
      return [];
    const label = (rows: unknown, key: string, id: unknown) =>
      String(
        (rows as readonly Json[] | undefined)?.find((row) => row[key] === id)
          ?.label ?? id,
      );
    const maker = steps.find(({ stepId }) => stepId === step.madeBy);
    return [
      undatedIssueWarning(
        action,
        label(
          design.entities,
          'entityId',
          stepTargetOf(design, '', step as never, steps as never),
        ),
        label(design.operations, 'operationId', maker?.operationId),
        label((design as { fields?: unknown }).fields, 'fieldId', field),
      ),
    ];
  });
}

/** `“Issue” on the Invoice that “Bill lines” makes`. */
export const madePlace = (step: string, made: string, maker: string): string =>
  `“${step}” on the ${made} that “${maker}” makes`;

/** Where a stored step is done, whichever way it finds its record. */
export function storedStepPlace(
  design: Design,
  ownEntityId: string,
  step: Json,
  steps: readonly Json[],
): string {
  const label = (id: unknown) =>
    String(design.entities.find((row) => row.entityId === id)?.label ?? id);
  const target = String(
    stepTargetOf(design, ownEntityId, step as never, steps as never),
  );
  const words = stepLabel(design, step, target);
  const maker = steps.find(({ stepId }) => stepId === step.madeBy);
  return maker
    ? madePlace(
        words,
        label(target),
        stepLabel(
          design,
          maker,
          String(
            stepTargetOf(design, ownEntityId, maker as never, steps as never),
          ),
        ),
      )
    : stepPlace(
        words,
        label(target),
        step.relationId
          ? relationLabels(design as never)(String(step.relationId))
          : null,
      );
}

const BILLS_OR_GOES_ON =
  'It bills what is still to bill onto a draft invoice; this step does not issue it, and nothing is sent. When there is nothing new to bill, the action goes on, and the page says what was left out and why. Only a person on the page can confirm the action: an automation, an import or the assistant that presses it today is refused from then on.';

/** What an engine action's step does, for the owner and the approver alike. */
export function actionStepSentence(
  source: string,
  action: string,
  place: string,
  kind: StepActionKind,
  /** STEPS-2: on a record the list makes itself. */
  made = false,
  /** STAGE-BILLS-1: with nothing to bill the action goes on. */
  goesOn = false,
): string {
  const draft =
    kind === 'clockIn' || kind === 'clockOut'
      ? ''
      : kind === 'setField' || kind === 'copyDay'
        ? ' The person reads the value before they confirm.'
        : stepPosts(kind)
          ? ' The person reads the same figures as before that button, and exactly those are posted: if one changed since, nothing happens and they read them again. An automation never does it.'
          : ' The person reads what it drafts before they confirm.';
  return `When a person confirms “${action}” on a ${source}, the same confirmation also does ${place}. ${made && kind === 'setField' ? 'It is written on the new record, before anything of it is posted, with the same checks as editing it by hand.' : goesOn && kind === 'billLines' ? BILLS_OR_GOES_ON : MAKES[kind](source)}${draft} The person needs the right to do it themselves; if they may not, or it is refused, nothing of the action happens.`;
}

/** The list one action does now, numbered in the order the steps run. */
export function stepListSentence(
  source: string,
  action: string,
  steps: readonly { readonly words: string; readonly mayStayUndone: boolean }[],
): string {
  return `“${action}” on a ${source} does ${String(steps.length)} steps in this order: ${steps.map(({ words, mayStayUndone }, at) => `${String(at + 1)}. ${words}${mayStayUndone ? ' (may stay undone)' : ''}`).join('; ')}. ${listWholeness(steps.some((step) => step.mayStayUndone))}`;
}

/** What a stored step is called: its button, or the field it sets. */
export function stepLabel(design: Design, step: Json, target: string): string {
  return step.setField
    ? setFieldWords(
        (step.setField as StepFieldValue).value.kind === 'field'
          ? dateFields(design, target, true)
          : settableFields(design, target),
        step.setField as StepFieldValue,
        (id) =>
          String(
            (design as { fields?: readonly Json[] }).fields?.find(
              ({ fieldId }) => fieldId === id,
            )?.label ?? id,
          ),
      )
    : String(
        design.operations?.find((row) => row.operationId === step.operationId)
          ?.label ?? step.operationId,
      );
}

/** What a stored step does, or null for no engine action. */
const storedKind = (
  design: Design,
  own: string,
  step: Json,
  steps: readonly Json[],
) =>
  linkableAction(
    design as unknown as Parameters<typeof linkableAction>[0],
    String(step.operationId),
    String(stepTargetOf(design, own, step as never, steps as never)),
    step as never,
  )?.kind ?? null;

/** The sentence for one stored action step, or null for another kind. */
export function storedActionSentence(
  design: Design,
  machine: Json,
  transition: Json,
  step: Json,
): string | null {
  if (step.operationKind !== 'action') return null;
  const own = String(refOf(machine.entity));
  const steps = stepsOfMove(
    mergedSteps(design),
    transition,
  ) as unknown as Json[];
  const act = { kind: storedKind(design, own, step, steps) };
  if (!act.kind) return null;
  return actionStepSentence(
    String(design.entities.find((row) => row.entityId === own)?.label ?? own),
    String(transition.label),
    storedStepPlace(design, own, step, steps),
    act.kind,
    step.madeBy !== undefined,
    step.whenNothing === 'goOn',
  );
}

/** Two journal entries, and one of them never stands beside another. */
function entryWarnings(
  design: Design,
  own: string,
  transition: Json,
  steps: readonly Json[],
): readonly string[] {
  const action = String(transition.label);
  const entries = steps.filter(
    (step) =>
      step.operationKind === 'action' &&
      !step.setField &&
      stepWritesEntry(design, String(step.operationId)),
  );
  const named = steps.map((step) => ({
    stepId: String(step.stepId),
    madeBy: step.madeBy as string | undefined,
    acts: storedKind(design, own, step, steps),
  }));
  return [
    ...(entries.length > 1 &&
    entries.some(
      (step) =>
        !stepEntryPlanned(
          design,
          String(step.operationId),
          billsItsArrival(named, { madeBy: step.madeBy as string | undefined }),
        ),
    )
      ? [twoEntriesWarning(action)]
      : []),
    ...(entries.length &&
    actionWritesEntry(design, String(transition.transitionId))
      ? [ownRuleEntryWarning(action)]
      : []),
  ];
}

/** COMPANY-RULES-1: beside a step that runs only when a rule says yes to it. */
export const ruleDecides = (design: unknown, step: unknown): string => {
  const rule = (step as { readonly rule?: { logicBlockId: string } }).rule;
  const blocks = (
    design as {
      readonly logicBlocks?: readonly {
        readonly logicBlockId: string;
        readonly label: string;
      }[];
    }
  ).logicBlocks;
  return rule
    ? ` (only when the company rule “${blocks?.find((one) => one.logicBlockId === rule.logicBlockId)?.label ?? rule.logicBlockId}” says yes)`
    : '';
};

/** Each action whose list of two or more steps is new or changed. */
export function stepListSentences(from: Design, to: Design): string[] {
  const lists = (stored: Design) => {
    const design = mergedSteps(stored);
    const labelOf = (
      rows: readonly Json[] | undefined,
      key: string,
      id: unknown,
    ) => String(rows?.find((row) => row[key] === id)?.label ?? id);
    const entity = (id: unknown) =>
      labelOf(design.entities as readonly Json[], 'entityId', id);
    return new Map(
      (design.stateMachines ?? [])
        .filter((machine) => machine.lifecycle !== 'retired')
        .flatMap((machine) =>
          ((machine.transitions ?? []) as Json[]).flatMap((transition) => {
            const steps = stepsOfMove(design, transition) as unknown as Json[];
            if (steps.length < 2) return [];
            return [
              [
                String(transition.transitionId),
                [
                  stepListSentence(
                    entity(refOf(machine.entity)),
                    String(transition.label),
                    steps.map((step) => {
                      return {
                        words: `${storedStepPlace(
                          design,
                          String(refOf(machine.entity)),
                          step,
                          steps,
                        )}${ruleDecides(design, step)}`,
                        mayStayUndone: step.whenRefused !== undefined,
                      };
                    }),
                  ),
                  ...undatedIssues(design, String(transition.label), steps),
                  ...entryWarnings(
                    design,
                    String(refOf(machine.entity)),
                    transition,
                    steps,
                  ),
                ].join(' '),
              ] as const,
            ];
          }),
        ),
    );
  };
  const before = lists(from);
  return [...lists(to)]
    .filter(([id, sentence]) => before.get(id) !== sentence)
    .map(([, sentence]) => sentence);
}

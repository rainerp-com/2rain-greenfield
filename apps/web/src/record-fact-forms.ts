/**
 * FACTS-1: the forms for what an action waits for beyond the record itself:
 * the records that link to it, and a count of its lines. FORM-GAPS-1: and for a
 * text one action asks for, such as a reason.
 */
import type { GuardMoveTarget } from '../../../packages/customization/src/guard-move.js';
import {
  NUMBER_GIVEN_WORDS,
  TEXT_GIVEN_WORDS,
  type RecordFactRequirement,
} from '../../../packages/customization/src/record-fact-draft.js';

/** What was chosen on one of the forms, or null when it is not on offer. */
export function recordFactSubmission(
  target: GuardMoveTarget,
  form: Readonly<Record<string, unknown>>,
): RecordFactRequirement | null {
  if (form.requires === 'countedInFull') {
    const count = target.counts?.find((one) => one.measureId === form.count);
    return count ? { kind: 'countedInFull', count: count.measureId } : null;
  }
  if (form.requires === 'textGiven') {
    const text = target.texts?.find((one) => one.fieldId === form.text);
    return text ? { kind: 'textGiven', field: text.fieldId } : null;
  }
  if (form.requires === 'numberGiven') {
    const number = target.numbers?.find((one) => one.fieldId === form.number);
    return number ? { kind: 'numberGiven', field: number.fieldId } : null;
  }
  if (form.requires === 'hasLine') {
    const list = target.lists?.find((one) => one.relationId === form.list);
    return list ? { kind: 'hasLine', lines: list.relationId } : null;
  }
  const from =
    form.requires === 'linkedHereIn'
      ? target.linkedHere?.find((one) => one.relationId === form.linkedHere)
      : undefined;
  const states = (from?.states ?? []).filter(
    (state) => form[`stage:${state.id}`] !== undefined,
  );
  return from && states.length
    ? {
        kind: 'linkedHereIn',
        link: from.relationId,
        states: states.map((state) => state.label),
        ...(form.whenNone === 'allow' ? { whenNone: 'allow' as const } : {}),
        ...(from.stays && form.stays === 'yes' ? { stays: true as const } : {}),
      }
    : null;
}

/** EVERY-LINKED-1: the same tick for linked records and for lines. */
export const staysLabel = (type: string, linked: string) =>
  `Keep it so: once a ${type} is finished by this action, no unfinished ${linked} record can be added or reopened on it (only when the action is refused, not when it warns)`;

/** One form in words and fields; `customize-screen.ts` draws it. */
export interface RecordFactForm {
  readonly legend: string;
  readonly about: string;
  readonly requires: RecordFactRequirement['kind'];
  readonly given: readonly [name: string, value: string];
  /** What is ticked, after the sentence that asks for it. */
  readonly ask?: string;
  /** Asked by its one action, never by the others into the same stage, and
   * never as a warning. */
  readonly alone?: true;
  readonly boxes: readonly {
    readonly name: string;
    readonly value?: string;
    readonly label: string;
  }[];
}
export function recordFactForms(target: GuardMoveTarget): RecordFactForm[] {
  return [
    ...(target.linkedHere ?? []).map((from): RecordFactForm => ({
      legend: `${target.label} waits for every ${from.label} record`,
      about: `Before an action on ${target.label}, every ${from.label} record that links to it is looked at. The ones in another stage are named only to a person who may read them.`,
      requires: 'linkedHereIn',
      given: ['linkedHere', from.relationId],
      ask: `Every ${from.label} record must be:`,
      boxes: [
        ...from.states.map((state) => ({
          name: `stage:${state.id}`,
          label: state.label,
        })),
        {
          name: 'whenNone',
          value: 'allow',
          label: `A ${target.label} without any ${from.label} record may still go ahead`,
        },
        ...(from.stays
          ? [
              {
                name: 'stays',
                value: 'yes',
                label: staysLabel(target.label, from.label),
              },
            ]
          : []),
      ],
    })),
    ...(target.counts ?? []).map((count): RecordFactForm => ({
      legend: `${target.label} waits until its ${count.linesLabel} are counted in full`,
      about: `Before an action on ${target.label}, what is left on each line is looked at, as counted by ${count.countedBy}. What is left is named only to a person who may read all that decides it; for anybody else it counts as not finished.`,
      requires: 'countedInFull',
      given: ['count', count.measureId],
      boxes: [],
    })),
    ...(target.texts ?? []).map((text): RecordFactForm => ({
      legend: `an action on ${target.label} needs “${text.label}”`,
      about: `The action is refused while “${text.label}” on the record is empty. Use it for a reason. ${TEXT_GIVEN_WORDS}`,
      requires: 'textGiven',
      given: ['text', text.fieldId],
      alone: true,
      boxes: [],
    })),
    ...(target.numbers ?? []).map((number): RecordFactForm => ({
      legend: `an action on ${target.label} needs “${number.label}”`,
      about: `The action is refused while “${number.label}” on the record is empty. ${NUMBER_GIVEN_WORDS}`,
      requires: 'numberGiven',
      given: ['number', number.fieldId],
      alone: true,
      boxes: [],
    })),
    ...(target.lists ?? []).map((list): RecordFactForm => ({
      legend: `an action on ${target.label} needs a line under “${list.label}”`,
      about: `Before an action on ${target.label}, it is looked at whether “${list.label}” has at least one line that is not archived.`,
      requires: 'hasLine',
      given: ['list', list.relationId],
      boxes: [],
    })),
  ];
}

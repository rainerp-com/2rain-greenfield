/**
 * FACTS-1: the forms for what an action waits for beyond the record itself:
 * the records that link to it, and a count of its lines. FORM-GAPS-1: and for a
 * text one action asks for, such as a reason.
 */
import type { GuardMoveTarget } from '../../../packages/customization/src/guard-move.js';
import { MOST_DAYS_UNCHANGED } from '../../../packages/canonical-model/src/move-condition.js';
import { agreeKey } from '../../../packages/canonical-model/src/linked-record-facts.js';
import { linkedHasForm, linkedHasSubmission } from './linked-has-forms.js';
import {
  agreeWords,
  NUMBER_GIVEN_WORDS,
  PLAN_HOLDS_WORDS,
  TEXT_GIVEN_WORDS,
  UNCHANGED_WORDS,
  type RecordFactRequirement,
} from '../../../packages/customization/src/record-fact-draft.js';

import {
  WORDS_AGREED_WORDS,
  wordsRequirement,
  type WordsAgreedRequirement,
} from '../../../packages/customization/src/words-agreed-draft.js';
import { CONSENT_LOCALES } from '../../../packages/customization/src/signature-slot-draft.js';

/** What was chosen on one of the forms, or null when it is not on offer. */
export function recordFactSubmission(
  target: GuardMoveTarget,
  form: Readonly<Record<string, unknown>>,
): RecordFactRequirement | WordsAgreedRequirement | null {
  // OUTSIDE-1-A4: throws the sentence that says what is wrong with the words.
  if (form.requires === 'wordsAgreed')
    return wordsRequirement({
      title: form.wordsTitle,
      text: form.wordsText,
      locale: form.wordsLocale,
    });
  if (form.requires === 'linkedHas') return linkedHasSubmission(target, form);
  if (form.requires === 'countedInFull') {
    const count = target.counts?.find((one) => one.measureId === form.count);
    return count ? { kind: 'countedInFull', count: count.measureId } : null;
  }
  if (form.requires === 'textGiven') {
    const text = target.texts?.find((one) => one.fieldId === form.text);
    return text ? { kind: 'textGiven', field: text.fieldId } : null;
  }
  // SMALL-GAPS-275: the linked record is still there; two links agree.
  if (form.requires === 'linkedActive') {
    const link = target.activeLinks?.find(
      (one) => one.relationId === form.activeLink,
    );
    if (!link) return null;
    const asked = link.lines.flatMap((table) => {
      const answers = table.choices.flatMap((choice) => {
        const answer = choice.options.find(
          (option) => option.id === form[`line:${choice.fieldId}`],
        );
        return answer ? [{ field: choice.fieldId, answer: answer.label }] : [];
      });
      return answers.length ? [{ lines: table.relationId, answers }] : [];
    });
    // One line answers for the record; two tables are two rules.
    if (asked.length > 1) return null;
    return {
      kind: 'linkedActive',
      link: link.relationId,
      ...(asked[0] ? { line: asked[0] } : {}),
    };
  }
  if (form.requires === 'linksAgree') {
    const links = target.agreeing?.find(
      (one) => agreeKey(one) === form.compare,
    );
    return links
      ? {
          kind: 'linksAgree',
          link: links.through.relationId,
          theirs: links.theirs.relationId,
          own: links.own.relationId,
          ...(form.saves === 'yes' ? { saves: true as const } : {}),
        }
      : null;
  }
  if (form.requires === 'numberGiven') {
    const number = target.numbers?.find((one) => one.fieldId === form.number);
    return number ? { kind: 'numberGiven', field: number.fieldId } : null;
  }
  if (form.requires === 'noOther') {
    const chosen = (of: readonly { readonly id: string }[], prefix: string) =>
      of.filter((one) => form[`${prefix}:${one.id}`] !== undefined);
    const known = target.sameable;
    const same = chosen(known?.parts ?? [], 'same').map((one) => one.id);
    const states = (known?.states ?? []).filter(
      (one) => form[`stage:${one.id}`] !== undefined,
    );
    return same.length && states.length
      ? { kind: 'noOther', same, states: states.map((one) => one.label) }
      : null;
  }
  if (form.requires === 'bankMatched') {
    const link = target.banked?.find((one) => one.relationId === form.banked);
    return link ? { kind: 'bankMatched', link: link.relationId } : null;
  }
  if (form.requires === 'unchangedFor') {
    const place = target.changeable?.find(
      (one) => (one.relationId ?? 'own') === form.changedOn,
    );
    const field = place?.fields.find(
      (one) => one.fieldId === form.changedField,
    );
    const days = Number(form.days);
    return place &&
      field &&
      Number.isInteger(days) &&
      days >= 1 &&
      days <= MOST_DAYS_UNCHANGED
      ? {
          kind: 'unchangedFor',
          ...(place.relationId ? { link: place.relationId } : {}),
          field: field.fieldId,
          days,
        }
      : null;
  }
  if (form.requires === 'hasLine') {
    const list = target.lists?.find((one) => one.relationId === form.list);
    return list ? { kind: 'hasLine', lines: list.relationId } : null;
  }
  if (form.requires === 'planHolds') {
    const plan = target.plans?.find((one) => one.entityId === form.plan);
    return plan ? { kind: 'planHolds', plan: plan.entityId } : null;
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
        ...(from.throughLines && { throughLines: true as const }),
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
  readonly requires: RecordFactRequirement['kind'] | 'wordsAgreed';
  readonly given: readonly [name: string, value: string];
  /** OUTSIDE-1-A4: a text of the design that is typed here. */
  readonly words?: { readonly languages: readonly string[] };
  /** What is ticked, after the sentence that asks for it. */
  readonly ask?: string;
  /** Asked by its one action, never by the others into the same stage, and
   * never as a warning. */
  readonly alone?: true;
  /** PAY-FILE-1: a whole number that is typed. */
  readonly number?: {
    readonly name: string;
    readonly label: string;
    readonly value: number;
    readonly most: number;
  };
  /** SMALL-GAPS-275: answers of a line of the linked record. */
  readonly choices?: readonly {
    readonly ask: string;
    readonly selects: readonly {
      /** One of them has to be chosen. */
      readonly required?: true;
      readonly name: string;
      readonly label: string;
      readonly options: readonly {
        readonly id: string;
        readonly label: string;
      }[];
    }[];
  }[];
  readonly boxes: readonly {
    readonly name: string;
    readonly value?: string;
    readonly label: string;
  }[];
}
export function recordFactForms(target: GuardMoveTarget): RecordFactForm[] {
  return [
    ...linkedHasForm(target),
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
    ...(target.activeLinks ?? []).map((link): RecordFactForm => ({
      legend: `${target.label}: its ${link.label} is still active`,
      about: `Before an action on ${target.label}, it is looked at whether what its ${link.label} leads to was archived or merged into another record. A ${target.label} that links to none is not affected.`,
      requires: 'linkedActive',
      given: ['activeLink', link.relationId],
      choices: link.lines.map((table) => ({
        ask: `It must also have a line of ${table.label} with these answers (choose none to leave that out):`,
        selects: table.choices.map((choice) => ({
          name: `line:${choice.fieldId}`,
          label: choice.label,
          options: choice.options,
        })),
      })),
      boxes: [],
    })),
    ...(target.agreeing ?? []).map((links): RecordFactForm => ({
      legend: `${target.label}: ${agreeWords('', links)}`,
      about: `Two links are compared: the ${links.theirs.label} of its ${links.through.label}, and its own ${links.own.label}. A ${target.label} without a ${links.own.label} (work for yourselves), or without a ${links.through.label}, is not affected. One whose ${links.through.label} has no ${links.theirs.label} is.`,
      requires: 'linksAgree',
      given: ['compare', agreeKey(links)],
      boxes: [
        {
          name: 'saves',
          value: 'yes',
          label: `Also refuse to save a ${target.label} where the two differ (only when the action is refused, not when it warns)`,
        },
      ],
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
    ...(target.sameable
      ? [
          {
            legend: `${target.label}: the same one is never dealt with twice`,
            about: `An action on ${target.label} is refused while another one of the same company says the same and is in one of the stages you tick. Tick every stage in which that other one was dealt with, also one for a record that was made void or done by hand. Two people at the same moment cannot both pass.`,
            requires: 'noOther' as const,
            given: ['noOther', 'yes'] as const,
            ask: 'What says that it is the same, and in which stages another one counts:',
            boxes: [
              ...target.sameable.parts.map((one) => ({
                name: `same:${one.id}`,
                label: `The same ${one.label}`,
              })),
              ...target.sameable.states.map((one) => ({
                name: `stage:${one.id}`,
                label: `The other one is ${one.label}`,
              })),
            ],
          },
        ]
      : []),
    ...(target.banked ?? []).map((link): RecordFactForm => ({
      legend: `an action on ${target.label} waits until the bank shows the money of ${link.label}`,
      about: `Before an action on ${target.label}, it is looked at whether what ${link.here ? `every ${link.label} that links to it` : `its ${link.label}`} booked is matched with lines of the bank.`,
      requires: 'bankMatched',
      given: ['banked', link.relationId],
      boxes: [],
    })),
    ...(target.changeable ?? []).map((place): RecordFactForm => ({
      legend: place.relationId
        ? `${target.label}: a field of its ${place.label} was changed lately`
        : `${target.label}: a field of its own was changed lately`,
      about: `Before an action on ${target.label}, it is looked at whether the field was changed in the last days. Use it for a bank account, a price or an address. ${UNCHANGED_WORDS}`,
      requires: 'unchangedFor',
      given: ['changedOn', place.relationId ?? 'own'],
      choices: [
        {
          ask: 'Which field, and in how many days:',
          selects: [
            {
              name: 'changedField',
              label: 'Field',
              required: true,
              options: place.fields.map((one) => ({
                id: one.fieldId,
                label: one.label,
              })),
            },
          ],
        },
      ],
      number: {
        name: 'days',
        label: 'Changed in the last (days)',
        value: 14,
        most: MOST_DAYS_UNCHANGED,
      },
      boxes: [],
    })),
    // Not of an act by which the books issue a document: there nobody asks it.
    ...(target.askedBy
      ? [
          {
            legend: `an action on ${target.label} asks to agree to your words`,
            about: `For example your terms. ${WORDS_AGREED_WORDS} To change the words, give the same title again with the new text.`,
            requires: 'wordsAgreed',
            given: ['words', 'yes'],
            alone: true,
            words: { languages: CONSENT_LOCALES },
            boxes: [],
          } satisfies RecordFactForm,
        ]
      : []),
    ...(target.lists ?? []).map((list): RecordFactForm => ({
      legend: `an action on ${target.label} needs a line under “${list.label}”`,
      about: `Before an action on ${target.label}, it is looked at whether “${list.label}” has at least one line that is not archived.`,
      requires: 'hasLine',
      given: ['list', list.relationId],
      boxes: [],
    })),
    ...(target.plans ?? []).map((plan): RecordFactForm => ({
      legend: `an action on ${target.label} waits until “${plan.label}” holds`,
      about: `Before an action on ${target.label}, it is worked out whether every ${plan.label} can be done in its order, in time and within what fits. ${PLAN_HOLDS_WORDS}`,
      requires: 'planHolds',
      given: ['plan', plan.entityId],
      boxes: [],
    })),
  ];
}

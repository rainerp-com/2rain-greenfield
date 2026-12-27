/**
 * FACTS-OF-DATES-1: "When …, then …" in two trades. An office's quotes are for
 * a customer or for ourselves; a workshop's visits are for a job in the right
 * stage, or for none. Drafts only, by the functions of Customize's forms; test
 * cases only (rule 17).
 */
import assert from 'node:assert/strict';

import {
  customizationTargets,
  factLines,
  factOfLines,
} from '../../packages/customization/src/index.js';
import { whenThenValidationDraft } from '../../packages/customization/src/validation-draft.js';
import { draftButtonCondition } from '../../packages/customization/src/button-condition-draft.js';
import { draftDocumentGenerationFromInput } from '../../packages/customization/src/document-generation-draft.js';
import { entity, field, relation } from './proof-names.js';
import {
  link,
  normalized,
  recordType,
  set,
  type Step,
} from './three-in-one-setup.js';

export const QUOTE = 'custom_quotes';
export const VISIT = 'custom_visits';
export const JOB = 'custom_works';

/** The lines a person picks from the two lists, by the words shown there. */
const picked = (
  lines: readonly { value: string; label: string }[],
  words: readonly string[],
) => {
  const fact = factOfLines(
    words.map((one) => {
      const line = lines.find(({ label }) => label === one);
      assert.ok(
        line,
        `${one} is not offered: ${lines.map((l) => l.label).join(' | ')}`,
      );
      return line.value;
    }),
  );
  assert.ok(fact, words.join(' + '));
  return fact;
};

/** One rule before a save, drafted as the form drafts it. */
export const rule = (
  local: string,
  then: readonly string[],
  when: readonly string[] = [],
  message?: string,
): Step => ({
  name: `${local}: when ${when.join(' or ') || 'always'}, then ${then.join(' or ')}`,
  draft: (authored) => {
    const target = customizationTargets(
      normalized(authored) as never,
    ).validationTargets!.find(({ entityId }) => entityId === entity(local))!;
    const lines = factLines(target.facts!, 'save');
    return whenThenValidationDraft(target, {
      rule: {
        ...(when.length ? { when: picked(lines, when) } : {}),
        then: picked(lines, then),
      },
      ...(message ? { message } : {}),
    });
  },
});

/** The same before an action, by its label. */
export const before = (
  local: string,
  action: string,
  then: readonly string[],
  when: readonly string[] = [],
): Step => ({
  name: `${action} on ${local} waits`,
  draft: (authored) => {
    const target = customizationTargets(
      normalized(authored) as never,
    ).guardMoves!.find(({ entityId }) => entityId === entity(local))!;
    const lines = factLines(target.facts!, 'action');
    return {
      kind: 'guardMove',
      entity: entity(local),
      action,
      requires: {
        kind: 'whenThen',
        ...(when.length ? { when: picked(lines, when) } : {}),
        then: picked(lines, then),
      },
    };
  },
});

const stages = (
  local: string,
  states: readonly string[],
  transitions: readonly { label: string; from: string; to: string }[],
): Step => ({
  name: `Stages of ${local}`,
  draft: () => ({
    kind: 'declareLifecycle',
    entity: entity(local),
    initial: states[0],
    states: states.map((label) => ({ label })),
    transitions,
  }),
});

export const RECORD_STEPS: readonly Step[] = [
  {
    name: 'Quotes, visits and works',
    draft: () =>
      set([
        recordType('Quotes', [
          { label: 'Name', type: 'text', required: true },
          { label: 'For', type: 'choice', options: ['Customer', 'Ourselves'] },
          { label: 'Reason', type: 'text' },
        ]),
        link(entity(QUOTE), 'Customer', entity('party'), false),
        recordType('Works', [
          { label: 'Name', type: 'text', required: true },
          { label: 'Checked', type: 'yesNo' },
        ]),
        recordType('Visits', [
          { label: 'Name', type: 'text', required: true },
          {
            label: 'Kind',
            type: 'choice',
            options: ['Repair', 'Advice', 'Test'],
          },
        ]),
        link(entity(VISIT), 'Work', entity(JOB), false),
        link(entity(JOB), 'Quote', entity(QUOTE), false),
      ]),
  },
  stages(
    JOB,
    ['Asked', 'Open', 'Done'],
    [
      { label: 'Agree', from: 'Asked', to: 'Open' },
      { label: 'Finish', from: 'Open', to: 'Done' },
    ],
  ),
  stages(
    QUOTE,
    ['Draft', 'Sent'],
    [{ label: 'Send', from: 'Draft', to: 'Sent' }],
  ),
  stages(
    VISIT,
    ['Planned', 'Gone'],
    [{ label: 'Go', from: 'Planned', to: 'Gone' }],
  ),
];

export const RULE_STEPS: readonly Step[] = [
  rule(QUOTE, ['“Customer” is filled in'], ['“For” is “Customer”']),
  rule(QUOTE, ['“Customer” is empty'], ['“For” is “Ourselves”']),
  rule(QUOTE, ['“Reason” is filled in'], ['“For” is “Ourselves”']),
  rule(
    VISIT,
    ['the record behind “Work” is in “Open”'],
    ['“Kind” is “Repair”', '“Kind” is “Test”'],
  ),
  before(QUOTE, 'Send', ['“For” is “Customer”', '“For” is “Ourselves”']),
  before(
    VISIT,
    'Go',
    ['“Checked” is yes on the record behind “Work”'],
    ['“Work” is filled in'],
  ),
];

/** A button that makes a work of a quote, there only for a named customer. */
export const BUTTON_STEPS: readonly Step[] = [
  {
    name: 'Make work',
    draft: (authored) =>
      draftDocumentGenerationFromInput(
        customizationTargets(normalized(authored) as never),
        {
          kind: 'declareDocumentGeneration',
          label: 'Make work',
          raiseFrom: entity(QUOTE),
          creates: entity(JOB),
          backLink: relation(`${JOB}_quote`),
          copy: [{ from: field(`${QUOTE}_name`), to: field(`${JOB}_name`) }],
          repeat: 'eachPress',
        },
      ),
  },
  {
    name: 'Make work is there only for a customer who is named',
    draft: (authored) => {
      const buttons = customizationTargets(
        normalized(authored) as never,
      ).conditionButtons!;
      const [button] = buttons;
      const lines = factLines(button!.facts, 'action');
      return draftButtonCondition(buttons, {
        button: button!.button,
        facts: [
          picked(lines, ['“For” is “Customer”']),
          picked(lines, ['“Customer” is filled in']),
        ],
      });
    },
  },
];
export const WHEN_THEN_STEPS = [
  ...RECORD_STEPS,
  ...RULE_STEPS,
  ...BUTTON_STEPS,
];

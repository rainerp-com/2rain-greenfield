/**
 * FACTS-OF-DATES-1: "When …, then …" about a choice, a link and the record
 * behind it: the design compiles, reads in words, and refuses what has no
 * meaning.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  declaresLinkConditions,
  LINK_CONDITION_OPERATION_READER,
} from '../../packages/canonical-model/src/formula-validation-bindings.js';
import { inspectValidation } from '../../packages/canonical-model/src/formula-validation.js';
import { recordConditionHolds } from '../../packages/canonical-model/src/record-condition.js';
import { statedOn } from '../../apps/web/src/surface-composition.js';
import { NOT_VISIBLE_TO_YOU } from '../../packages/canonical-model/src/role-reads.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  customizationTargets,
  factOffers,
  factOfLines,
  factPredicate,
  readWhenThen,
  renderReleaseDiff,
  whenThenPredicate,
  type RecordFact,
  type WhenThen,
} from '../../packages/customization/src/index.js';
import { whenThenValidationDraft } from '../../packages/customization/src/validation-draft.js';
import { entity, field, N, relation } from '../helpers/proof-names.js';
import {
  composeSteps,
  initialOf,
  normalized,
} from '../helpers/three-in-one-setup.js';
import {
  JOB,
  QUOTE,
  RECORD_STEPS,
  VISIT,
  WHEN_THEN_STEPS,
} from '../helpers/when-then-steps.js';

const made = composeSteps(WHEN_THEN_STEPS);
const design = normalized(made.authored);

test('two trades compile, and the approver reads each rule in words', () => {
  assert.ok(initialOf(made).compiled);
  const { text } = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalized(composeSteps(RECORD_STEPS).authored) as never,
    to: design as never,
    storage: [],
  });
  for (const one of [
    'When “For” is “Customer”, “Customer” must be filled in.',
    'When “For” is “Ourselves”, “Customer” must be empty.',
    'When “For” is “Ourselves”, “Reason” must be filled in.',
    'When “Kind” is “Repair” or “Test”, the record behind “Work” must be in “Open”.',
    'Without a record behind “Work” that is not so.',
    'Send on Quotes is refused unless this holds: “For” must be “Customer” or “Ourselves”.',
    '“Make work”',
    'only while “For” is “Customer” and “Customer” is filled in; the page leaves it out otherwise',
    'Go on Visits is refused unless this holds: When “Work” is filled in, “Checked” must be yes on the record behind “Work”.',
  ])
    assert.ok(text.includes(one), `${one}\n${text}`);
  assert.doesNotMatch(text, /A record with no linked record passes/u);
});

test('an older runtime refuses the release; one without such a rule keeps its floor', () => {
  assert.equal(declaresLinkConditions(design), true);
  assert.ok(
    postingOperationReaderFloors(design as never, 0).includes(
      LINK_CONDITION_OPERATION_READER,
    ),
  );
  const before = normalized(composeSteps(RECORD_STEPS).authored);
  assert.equal(declaresLinkConditions(before), false);
});

test('a condition is always so or not so, also on an empty link', () => {
  const offers = factOffers(design as never, entity(VISIT));
  const link = relation(`${VISIT}_work`);
  const checked = field(`${JOB}_checked`);
  const kind = offers.choices[0]!;
  const read = (
    fact: RecordFact,
    record: { link?: true; kind?: string; stage?: string; checked?: boolean },
  ) => {
    const found = inspectValidation(factPredicate(offers, fact), (operand) =>
      operand.kind === 'link'
        ? record.link
          ? { status: 'present', scalar: { kind: 'boolean', value: true } }
          : { status: 'absent' }
        : operand.kind === 'path'
          ? operand.fieldId === checked
            ? record.checked === undefined
              ? { status: 'absent' }
              : {
                  status: 'present',
                  scalar: { kind: 'boolean', value: record.checked },
                }
            : record.stage
              ? {
                  status: 'present',
                  scalar: { kind: 'text', value: record.stage },
                }
              : { status: 'absent' }
          : record.kind
            ? {
                status: 'present',
                scalar: { kind: 'text', value: record.kind },
              }
            : { status: 'absent' },
    );
    return found.status === 'evaluated' ? found.value : found.code;
  };
  const stages = offers.links.find((one) => one.id === link)!.stages;
  const open: RecordFact = {
    kind: 'linkedStage',
    link,
    stages: [stages[1]!.id],
  };
  assert.equal(read(open, {}), 'false');
  assert.equal(read(open, { link: true, stage: stages[1]!.id }), 'true');
  assert.equal(read(open, { link: true, stage: stages[0]!.id }), 'false');
  const yes: RecordFact = { kind: 'yes', field: checked, link };
  assert.equal(read(yes, {}), 'false');
  assert.equal(read(yes, { link: true, checked: true }), 'true');
  const choice: RecordFact = {
    kind: 'choice',
    field: kind.id,
    options: [kind.options[0]!.id],
  };
  assert.equal(read(choice, {}), 'false');
  assert.equal(read(choice, { kind: kind.options[1]!.id }), 'false');
  assert.equal(read({ kind: 'link', link, is: 'empty' }, {}), 'true');
  // Every shape written here is read back as itself.
  for (const then of [
    open,
    yes,
    choice,
    { ...choice, options: kind.options.map((one) => one.id) },
    { kind: 'link', link, is: 'empty' },
    { kind: 'link', link, is: 'filled' },
    { kind: 'field', field: field(`${VISIT}_name`), is: 'filled' },
  ] satisfies RecordFact[]) {
    assert.deepEqual(readWhenThen(whenThenPredicate(offers, { then })), {
      then,
    });
    const both: WhenThen = { when: choice, then };
    assert.deepEqual(readWhenThen(whenThenPredicate(offers, both)), both);
  }
});

test('a link to a record somebody may not see counts as filled in on the page', () => {
  const link = relation(`${QUOTE}_customer`);
  const page = (label: string | null, recordId: string | null) =>
    statedOn({
      values: { [field(`${QUOTE}_name`)]: 'Quote' },
      relationLabels: { [link]: { label, recordId } },
    } as never);
  const holds = (is: 'filled' | 'empty', read: (id: string) => unknown) =>
    recordConditionHolds(
      { facts: [{ kind: 'link', link, is }], message: 'x' },
      read,
    );
  const hidden = page(NOT_VISIBLE_TO_YOU, null);
  assert.equal(holds('filled', hidden), true, 'a colleague’s customer is one');
  assert.equal(holds('empty', hidden), false);
  assert.equal(holds('filled', page(null, null)), false);
  assert.equal(holds('empty', page(null, null)), true);
  assert.equal(holds('filled', page(null, 'some-record')), true);
  // A link the page does not state is not judged: the press asks.
  assert.equal(holds('filled', statedOn({ values: {} } as never)), undefined);
});

test('what has no meaning is refused in words', () => {
  const quote = customizationTargets(design as never).validationTargets!.find(
    ({ entityId }) => entityId === entity(QUOTE),
  )!;
  const [customer, ourselves] = quote.facts!.choices[0]!.options;
  const choice = quote.facts!.choices[0]!.id;
  assert.equal(
    factOfLines([
      JSON.stringify({
        kind: 'choice',
        field: choice,
        options: [customer!.id],
      }),
      JSON.stringify({ kind: 'link', link: 'x', is: 'filled' }),
    ]),
    null,
  );
  assert.deepEqual(
    factOfLines(
      [customer, ourselves].map((one) =>
        JSON.stringify({ kind: 'choice', field: choice, options: [one!.id] }),
      ),
    ),
    { kind: 'choice', field: choice, options: [customer!.id, ourselves!.id] },
  );
  // A change that asks about a link says so, or nobody who admits it would see.
  const { whenThen, ...unsaid } = whenThenValidationDraft(quote, {
    rule: {
      then: { kind: 'link', link: relation(`${QUOTE}_customer`), is: 'filled' },
    },
  });
  assert.equal(whenThen, true);
  const result = applyCustomizationPatches(structuredClone(made.authored), [
    unsaid,
  ]);
  assert.match(JSON.stringify(result), /is written with “When …, then …”/u);
  const refused = (requires: Record<string, unknown>, more = {}) => {
    const result = applyCustomizationPatches(structuredClone(made.authored), [
      CustomizationPatchSchema.parse({
        kind: 'guardMove',
        entity: entity(QUOTE),
        action: 'Send',
        requires: { kind: 'whenThen', ...requires },
        ...more,
      }),
    ]);
    assert.notEqual(result.status, 'applied');
    return JSON.stringify(result);
  };
  const filled = {
    kind: 'link',
    link: relation(`${QUOTE}_customer`),
    is: 'filled',
  };
  assert.match(
    refused({ then: { ...filled, link: `${N}relation.nothing` } }),
    /Choose a link of this record type/u,
  );
  assert.match(
    refused({ then: { kind: 'choice', field: choice, options: ['nobody'] } }),
    /has other options/u,
  );
  assert.match(
    refused({ when: filled, then: filled }),
    /would never refuse anything/u,
  );
  assert.match(
    refused({ then: filled }, { otherwise: 'warn' }),
    /A warning cannot ask for it/u,
  );
});

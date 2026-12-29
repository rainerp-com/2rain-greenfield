import assert from 'node:assert/strict';
import test from 'node:test';

import { renderApprovalSlot } from '../../apps/web/src/component-registry.js';
import {
  previewApproval,
  STAFF_APPROVAL_LINES,
} from '../../apps/web/src/staff-approval-screen.js';
import {
  compiledApprovalLines,
  lineLimitOffers,
  normalizeApplicationPackage,
  overLimit,
  unitWords,
} from '../../packages/canonical-model/src/index.js';
import { moveApprovalProblem } from '../../packages/compiler/src/move-approvals.js';
import {
  approvalStepsAsked,
  approvalStepsProblem,
} from '../../packages/canonical-model/src/approval-amount.js';
import {
  composeMoveApproval,
  moveApprovalTargets,
  savedMoveApproval,
} from '../../packages/customization/src/move-approval-draft.js';
import {
  mayLoosenApproval,
  partWaits,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import {
  agreements,
  BILL,
  BILL_LINES,
  changed,
  checks,
  COUNTED_IN,
  field,
  limits,
  LOOM,
  NAMES_AGREED,
  plainApproval,
  relation,
  roles,
  units,
} from '../helpers/bill-control-designs.js';
import {
  booksAuthored,
  supplierTypes,
  type Json,
} from '../helpers/monthly-books-designs.js';

// BILL-CONTROL-1, points 1 and 2: the form and the design of an approval that is
// asked because of a line. Loom agreements are a company's own type.
const authored = booksAuthored([
  supplierTypes(),
  ...agreements(),
  plainApproval(),
  ...roles(),
]);
const definition = normalizeApplicationPackage(authored) as never;
const PARENT = relation('custom_office_bill_lines_parent');
const line = (local: string) => field(`custom_office_bill_lines_${local}`);
const agreed = (local: string) => field(`custom_loom_agreement_${local}`);

test('over is over by more than either limit, exactly, whatever the spelling', () => {
  const both = { percent: '5', amount: '0.5' };
  for (const [value, over] of [
    ['10.5', false],
    ['10.500000', false],
    ['10.500000001', true],
    ['10', false],
    ['9', false],
    ['10.51', true],
  ] as const)
    assert.equal(overLimit(value, '10', both), over, value);
  // The one that is reached first decides.
  assert.equal(overLimit('100.6', '100', both), true);
  assert.equal(overLimit('2.11', '2', both), true);
  assert.equal(overLimit('2.11', '2', { amount: '0.5' }), false);
  assert.equal(overLimit('0.01', '0', { percent: '5' }), true);
  assert.equal(overLimit('7', '6', { percent: '0' }), true);
  assert.equal(overLimit('x', '6', { percent: '0' }), null);
});

test('any number of a line is compared with any of its kind on the record it names, and nothing else', () => {
  const [offer] = lineLimitOffers(definition, BILL);
  assert.equal(offer?.relationId, PARENT);
  assert.deepEqual(
    offer.against
      .filter(({ through }) => through[0] === NAMES_AGREED)
      .map(({ fieldId }) => fieldId)
      .sort(),
    [agreed('agreed_price'), agreed('came')],
  );
  const refused = (check: Json) =>
    changed(authored, {
      ...limits(),
      lines: { ...(limits().lines as Json), checks: [check] },
    });
  const [price] = checks();
  for (const [why, bad] of [
    ['money with a plain number', { ...price, againstFieldId: agreed('came') }],
    ['a text', { ...price, fieldId: line('item') }],
    ['no limit at all', { ...price, percent: undefined, amount: undefined }],
    ['another type’s link', { ...price, through: [PARENT] }],
  ] as const) {
    const result = refused(JSON.parse(JSON.stringify(bad)) as Json);
    const problem =
      result.status === 'applied'
        ? moveApprovalProblem(
            normalizeApplicationPackage(result.authored as never),
          )
        : result.status;
    assert.ok(problem, why);
  }
});

test('only Issue of a document of the books waits for a yes, never edits of one that is issued', () => {
  // POSTED-FREEZE-1, door 2: such a yes would let an issued line be changed.
  const problemOf = (patch: Json) => {
    const result = changed(authored, patch);
    assert.equal(result.status, 'applied', JSON.stringify(result));
    return moveApprovalProblem(
      normalizeApplicationPackage(
        (result as { authored: unknown }).authored as never,
      ),
    );
  };
  assert.equal(problemOf(limits()), null);
  for (const entity of [BILL, BILL_LINES])
    assert.match(
      problemOf({
        kind: 'requireApproval',
        entity,
        changes: true,
        whileIn: ['Open'],
      })?.rule ?? `an approval of edits of ${entity} was admitted`,
      /no other writer moves undeclared/u,
    );
});

const counted = booksAuthored([
  supplierTypes(),
  ...agreements(),
  ...units(),
  plainApproval(),
  ...roles(),
]);
const unitsOf = (design: Json, check: Json) => {
  const model = normalizeApplicationPackage(design as never);
  const compiled = compiledApprovalLines(
    model,
    BILL,
    { relationId: PARENT, checks: [check as never] },
    'x',
  );
  assert.ok('checks' in compiled, JSON.stringify(compiled));
  return {
    units: compiled.checks[0]!.units,
    said: unitWords(model, check as never),
  };
};

test('a unit is found in the design or named by the author; one side alone asks; none is said', () => {
  const [price, came] = checks();
  assert.equal(unitsOf(counted, price!).units, undefined);
  assert.match(unitsOf(counted, price!).said, /units are not compared/u);
  const both = unitsOf(counted, { ...price, ...COUNTED_IN });
  assert.deepEqual(both.units, {
    own: { fieldId: COUNTED_IN.unitFieldId },
    theirs: { fieldId: COUNTED_IN.againstUnitFieldId },
  });
  assert.match(both.said, /in another unit, or without one, needs it too/u);
  const one = unitsOf(counted, {
    ...price,
    unitFieldId: COUNTED_IN.unitFieldId,
  });
  assert.deepEqual(Object.keys(one.units!), ['own']);
  assert.match(one.said, /only one of the two figures names a unit/u);
  // The design says it where another block pairs a figure with its unit.
  const paired = {
    ...counted,
    orderedCosts: [
      {
        quantity: {
          fieldId: came!.fieldId,
          unitFieldId: COUNTED_IN.unitFieldId,
          billed: [
            {
              fieldId: came!.againstFieldId,
              unitFieldId: COUNTED_IN.againstUnitFieldId,
            },
          ],
        },
      },
    ],
  };
  const words = lineLimitOffers(paired, BILL)[0]!;
  assert.deepEqual(
    words.figures.filter(({ unit }) => unit).map(({ fieldId }) => fieldId),
    [came!.fieldId],
  );
  assert.deepEqual(
    words.against.filter(({ unit }) => unit).map(({ fieldId }) => fieldId),
    [came!.againstFieldId],
  );
  // A unit of another record, or a number, is none.
  for (const bad of [
    { unitFieldId: COUNTED_IN.againstUnitFieldId },
    { unitFieldId: line('quantity') },
    { againstUnitFieldId: COUNTED_IN.unitFieldId },
  ])
    assert.match(
      JSON.stringify(
        compiledApprovalLines(
          normalizeApplicationPackage(counted as never),
          BILL,
          { relationId: PARENT, checks: [{ ...price, ...bad } as never] },
          'x',
        ),
      ),
      /A unit is a text/u,
    );
});

test('the form keeps the units it was given', () => {
  const choice = previewApproval({
    ...posted,
    [names(0).unit]: COUNTED_IN.unitFieldId,
    [names(0).unitThere]: `${NAMES_AGREED}|${COUNTED_IN.againstUnitFieldId}`,
  });
  assert.ok(choice);
  const composed = composeMoveApproval(
    normalizeApplicationPackage(counted as never) as never,
    counted,
    choice as never,
  );
  assert.ok(composed.status === 'proposed', JSON.stringify(composed));
  const [first] = savedMoveApproval(composed.change)!.byLines!.checks;
  assert.equal(first!.unitFieldId, COUNTED_IN.unitFieldId);
  assert.equal(first!.againstUnitFieldId, COUNTED_IN.againstUnitFieldId);
  assert.match(composed.sentences.join(' '), /typed apart from its price/u);
});

const names = (at: number) => STAFF_APPROVAL_LINES[at]!;
const posted: Record<string, string> = {
  previewApprovalMove: `${BILL}|Issue`,
  previewApprovalNeed: 'yes',
  previewApprovalRole: '',
  previewApprovalThrough: 'checker',
  [names(0).figure]: `${BILL}|${PARENT}|${line('unit_price')}`,
  [names(0).against]: `${NAMES_AGREED}|${agreed('agreed_price')}`,
  [names(0).percent]: '5',
  [names(0).amount]: '0.50',
  [names(1).figure]: `${BILL}|${PARENT}|${line('quantity')}`,
  [names(1).against]: `${NAMES_AGREED}|${agreed('came')}`,
  [names(1).percent]: '0',
};

test('the form posts what is compared, says it in words, and fills itself in again', () => {
  const choice = previewApproval(posted);
  assert.ok(choice);
  const composed = composeMoveApproval(definition, authored, choice as never);
  assert.ok(composed.status === 'proposed', JSON.stringify(composed));
  const change = composed.change as unknown as {
    lines: { checks: Json[]; approver: Json };
  };
  // Amounts line by line, quantities together: nobody has to know.
  assert.deepEqual(
    change.lines.checks.map((one) => one.together ?? false),
    [false, true],
  );
  assert.deepEqual(change.lines.approver, { kind: 'role', roleKey: 'checker' });
  const said = composed.sentences.join(' ');
  assert.match(said, /Unit price/u);
  assert.match(said, /5 % or 0\.5/u);
  assert.match(said, /Checker/u);
  assert.ok(savedMoveApproval(composed.change)?.byLines);
  // What Save and Send post back is what was read, also where the counting was
  // left as usual: another choice would be another change.
  const page = renderApprovalSlot('properties', 'base', {
    types: moveApprovalTargets(definition),
    roles: [{ roleKey: 'checker', label: 'Checker' }],
    blind: [],
    request: choice,
    sentences: composed.sentences,
    offer: 'f'.repeat(64),
  } as never)!;
  const save = [...page.matchAll(/<form method="post">([\s\S]*?)<\/form>/gu)]
    .map(([, body]) => body!)
    .find((body) => body.includes('Save draft'))!;
  assert.deepEqual(
    previewApproval(
      Object.fromEntries(
        [
          ...save.matchAll(/type="hidden" name="([^"]*)" value="([^"]*)"/gu),
        ].map(([, name, value]) => [name!, value!.replaceAll('&amp;', '&')]),
      ),
    ),
    choice,
    'BILL-CONTROL-1 form: what is saved is not what was previewed',
  );
  // Closed until it is opened by its own name, and the owner's to write.
  assert.equal(partWaits(composed.change, new Set(['approvalAmount'])), true);
  assert.equal(partWaits(composed.change, new Set(['approvalLines'])), false);
  assert.equal(mayLoosenApproval(composed.change, definition), true);
  const refusal = (over: Record<string, string>) => {
    const other = previewApproval({ ...posted, ...over });
    if (!other) return 'unread';
    const outcome = composeMoveApproval(definition, authored, other as never);
    return outcome.status;
  };
  assert.notEqual(refusal({ previewApprovalThrough: '' }), 'proposed');
  assert.notEqual(refusal({ [names(0).percent]: '-5' }), 'proposed');
  assert.notEqual(
    refusal({ [names(0).percent]: '', [names(0).amount]: '' }),
    'proposed',
  );
  assert.notEqual(
    refusal({ [names(0).against]: `${NAMES_AGREED}|${LOOM}` }),
    'proposed',
  );
  assert.notEqual(
    refusal({ [names(0).figure]: `${BILL_LINES}|x|y` }),
    'proposed',
  );
});

test('the yes to the lines comes first, the amounts after it, and the same person is asked once', () => {
  const lines = { lines: true as const, approver: { kind: 'owner' as const } };
  const head = {
    above: '1000.00',
    approver: { kind: 'role' as const, roleKey: 'head' },
  };
  const top = { above: '5000.00', approver: { kind: 'owner' as const } };
  assert.equal(approvalStepsProblem([lines, head, top]), null);
  assert.notEqual(approvalStepsProblem([head, lines]), null);
  const asked = (amount: string, over: number) =>
    approvalStepsAsked(
      {
        amount: { currencyCode: 'CAD' },
        lines: {},
        steps: [lines, head, top],
      } as never,
      { amount, currency: 'CAD', over: Array.from({ length: over }) } as never,
    );
  assert.deepEqual(asked('10', 0), []);
  assert.deepEqual(asked('10', 1), [1]);
  assert.deepEqual(asked('1000.01', 0), [2]);
  assert.deepEqual(asked('1000.01', 1), [1, 2]);
  // The owner is asked for the amount already.
  assert.deepEqual(asked('6000', 1), [2, 3]);
});

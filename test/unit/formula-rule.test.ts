/**
 * FORMULAS-1: a formula in a rule, in the form of Customize and in the words of
 * the assistant, on types a company made up. No database.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { bindLiteralValidation } from '../../packages/canonical-model/src/formula-validation-bindings.js';
import { declaresFunctions } from '../../packages/canonical-model/src/derived-calculation.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  bindLineTotals,
  ROUNDED_QUOTIENT_SENTENCE,
} from '../../packages/canonical-model/src/line-totals.js';
import { TODAY_IN_STORED } from '../../packages/canonical-model/src/formula-types.js';
import { compileLiteralFormulaRules } from '../../packages/compiler/src/formula-validation-plan.js';
import {
  applyCustomizationPatches,
  customizationTargets,
  draftPatchFromRequest,
  DRAFT_CUSTOMIZATION_TOOL,
  renderReleaseDiff,
  type CustomizationPatch,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import { CHOOSE_CUSTOMIZATION_KINDS_TOOL } from '../../packages/customization/src/ai-draft.js';
import { formulaValidationDraft } from '../../packages/customization/src/validation-draft.js';
import { observeValidationRefusals } from '../../packages/runtime/src/formula-validation.js';
import {
  formulaForm,
  formulaSubmission,
} from '../../apps/web/src/customize-screen.js';
import {
  formulaFields,
  NEW_VALUE,
} from '../../apps/web/src/customize-formula.js';
import { displayFieldValue } from '../../apps/web/src/field-value-format.js';
import { RECORD, TABLE_DAY } from '../helpers/formula-table.js';
import {
  CASES,
  FIRST,
  heapField,
  heapTypes,
  targetsOf,
} from '../helpers/formula-world.js';
import { shop } from '../helpers/role-reads-fixture.js';

type Row = Record<string, unknown>;
const { authored, said } = shop(
  { kind: 'changeSet', patches: heapTypes.slice(0, 8) },
  heapTypes.at(-1),
);
assert.equal(said, null);
const target = targetsOf(authored)!.find(({ entityId }) =>
  entityId.endsWith(FIRST),
)!;
const id = (label: string) => heapField(FIRST, label);
const optionOf = (label: string) =>
  (target.otherKinds ?? [])
    .flatMap(({ options }) => options ?? [])
    .find((option) => option.label === label)!.id;
const VALUES = Object.fromEntries(
  Object.entries(RECORD).map(([label, value]) => [
    id(label),
    label === 'Grade' ? optionOf(String(value)) : value,
  ]),
);
/** The design with one rule more, as Save writes it. */
function withRule(formula: string, more: Row = {}): Row {
  const patch = formulaValidationDraft(target, {
    formula,
    message: 'This may not be.',
    ...more,
  });
  const done = applyCustomizationPatches(authored, [patch]);
  assert.ok(done.status === 'applied', JSON.stringify(done).slice(0, 900));
  return done.authored as Row;
}
function bound(formula: string) {
  const revision = normalizeApplicationPackage(withRule(formula)) as never as {
    formulaRules: { ruleId: string }[];
  };
  const rule = revision.formulaRules.find(({ ruleId }) =>
    ruleId.includes('_formula_'),
  )!;
  return bindLiteralValidation(rule as never, revision as never);
}
/** Whether a new record with these values is saved. */
function saves(formula: string, values: Row = VALUES, day = TABLE_DAY) {
  const result = bound(formula);
  assert.ok(result.status === 'bound', `${formula}: ${JSON.stringify(result)}`);
  const refusals = observeValidationRefusals([result.binding], {
    operationId: result.binding.rule.boundOperationIds[0]!,
    businessDate: day,
    values,
  });
  return refusals.length === 0;
}

test('every function of the table in a rule: it holds for its answer and for no other', () => {
  let tried = 0;
  for (const { formula, answer, gives, looked, name } of CASES) {
    // A total stands on the record first; the rule then reads it by its name.
    if (looked && name !== 'TODAY') continue;
    // Some formulas read no field: a rule reads the record.
    const of = (text: string) => `and([Count] = 7.5, ${text})`;
    const [yes, no] =
      answer === null
        ? [
            `isblank(iferror(${formula}, ""))`,
            `not(isblank(iferror(${formula}, "")))`,
          ]
        : gives === 'yesNo'
          ? answer
            ? [formula, `not(${formula})`]
            : [`not(${formula})`, formula]
          : gives === 'number'
            ? [
                `round(${formula}, 2) = ${String(answer)}`,
                `round(${formula}, 2) = ${String(answer)} + 1`,
              ]
            : gives === 'date'
              ? [
                  `(${formula}) = date(${String(answer).split('-').map(Number).join(', ')})`,
                  `(${formula}) < date(2000, 1, 1)`,
                ]
              : [
                  `(${formula}) = "${String(answer)}"`,
                  `(${formula}) = "something else"`,
                ];
    assert.equal(saves(of(yes)), true, `${name}: ${yes}`);
    assert.equal(saves(of(no)), false, `${name}: ${no}`);
    tried += 1;
  }
  assert.equal(tried, 41 * 3);
});

test('what is empty, wrong or not to be read is no yes', () => {
  assert.equal(saves('[Unknown] > 1'), false);
  assert.equal(saves('[Count] / [Nought] > 1'), false);
  assert.equal(saves('[Someday] < today()'), false);
  const result = bound('[Count] > 1');
  assert.ok(result.status === 'bound');
  const without = { ...VALUES };
  delete without[id('Count')];
  assert.equal(
    observeValidationRefusals([result.binding], {
      operationId: result.binding.rule.boundOperationIds[0]!,
      businessDate: null,
      values: without,
    })[0]?.code,
    'MODULE_VALIDATION_OPERAND_UNREADABLE',
  );
});

test('today is the day the server says, on its last day and the day after', () => {
  const rule = '[Until] >= today()';
  assert.equal(saves(rule, VALUES, '2026-03-15'), true);
  assert.equal(saves(rule, VALUES, '2026-03-16'), false);
});

test('a rule that cannot be is refused with a sentence', () => {
  const refused = (formula: string) => {
    try {
      const result = bound(formula);
      return result.status === 'refused' ? result.message : 'bound';
    } catch (error) {
      return (error as Error).message;
    }
  };
  assert.match(refused('[Count] + 1'), /answers yes or no/u);
  assert.match(
    refused('today() = date(2026, 1, 1)'),
    /at least one field of the record/u,
  );
  assert.match(
    refused('sum([Pebbles].[Weight]) > 3'),
    /Add this total to the record first/u,
  );
  assert.match(refused('left([Count], 1) = "7"'), /LEFT takes a text/u);
});

test('the release is tried with examples: found, given, and given wrongly', () => {
  const plan = (formula: string, more: Row = {}) =>
    compileLiteralFormulaRules(
      normalizeApplicationPackage(withRule(formula, more)) as never,
    );
  for (const formula of [
    '[Count] > 5',
    'len([Code]) = 8',
    'or([Grade] = "Fine", [Ready])',
    '[Until] > today() + 14',
    'upper(left([Code], 2)) = "AB"',
    'and([Start] < [Until], [Count] * 2 > 10)',
  ]) {
    const made = plan(formula);
    assert.equal(
      made.status,
      'compiled',
      `${formula}: ${JSON.stringify(made).slice(0, 400)}`,
    );
  }
  // Nobody guesses a number whose digits add up like this.
  const odd = 'and(mod([Count], 97) = 45 - 3, mod([Rest] * 7, 89) = 71 - 30)';
  const none = plan(odd);
  assert.ok(none.status === 'refused');
  assert.match(none.message, /No example was found .* Give one of each/u);
  const passes = { [id('Count')]: '139', [id('Rest')]: '44' };
  const refused = { [id('Count')]: '1', [id('Rest')]: '1' };
  assert.equal(plan(odd, { passes, refused }).status, 'compiled');
  const wrong = plan(odd, { passes: refused, refused: passes });
  assert.ok(wrong.status === 'refused');
  assert.equal(
    wrong.message,
    'The formula refuses the example that should pass.',
  );
});

// ------------------------------------------------------------ by hand

const submit = (input: Record<string, string>) =>
  formulaSubmission(target, { entity: target.entityId, ...input });
const sample = (label: string) => `sample:${id(label)}`;
/** Drafted, applied, and what the approver reads. */
function drafted(input: Record<string, string>) {
  const result = submit({ ...input, step: 'draft' });
  assert.ok(
    result.status === 'draft',
    result.status === 'form'
      ? result.html.match(/data-formula-refusal>[^<]*/u)?.[0]
      : '',
  );
  const done = applyCustomizationPatches(authored, [
    result.member as CustomizationPatch,
  ]);
  assert.ok(done.status === 'applied', JSON.stringify(done).slice(0, 900));
  normalizeApplicationPackage(done.authored);
  const words = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: authored as never,
    storage: [],
    to: done.authored as never,
  }).text;
  return { ...result, words, authored: done.authored as Row };
}

test('by hand: a full name from two texts, overdue as yes/no, end of month plus 30 days', () => {
  const page = formulaForm(target);
  for (const words of [
    '[Code]',
    '[Grade]',
    'Empty numbers count as 0',
    'xlookup',
  ])
    assert.ok(page.includes(words), words);
  const name = {
    fieldId: id('Note'),
    formula: '=TRIM(CONCAT([Code]; " "; [Digits]))',
  };
  const seen = submit({
    ...name,
    step: 'check',
    [sample('Code')]: 'Ada',
    [sample('Digits')]: 'Example',
  });
  assert.ok(seen.status === 'form');
  assert.match(seen.html, /With these samples, Note is Ada Example\./u);
  const full = drafted(name);
  assert.match(
    full.preview,
    /Note = =TRIM\(CONCAT\(\[Code\]; &quot; &quot;; \[Digits\]\)\)/u,
  );
  assert.match(
    full.words,
    /Computes “Note” .* as TRIM\(CONCAT\(“Code”, “ ”, “Digits”\)\)/u,
  );

  // About the day somebody looks, so it is a new value of the record.
  const late = '[Until] < today()';
  const stored = submit({ fieldId: id('Ready'), formula: late, step: 'draft' });
  assert.ok(stored.status === 'form' && stored.html.includes(TODAY_IN_STORED));
  const overdue = drafted({
    fieldId: NEW_VALUE,
    newLabel: 'Overdue',
    newScale: '0',
    formula: late,
  });
  const [shown] = (overdue.authored.derivedTotals as Row[]).filter(
    ({ label }) => label === 'Overdue',
  );
  assert.equal(shown?.gives, 'yesNo');
  assert.match(
    overdue.words,
    /Shows “Overdue” .* worked out when somebody looks/u,
  );

  const due = drafted({
    fieldId: id('Someday'),
    formula: 'eomonth([Start], 0) + 30',
  });
  assert.match(due.words, /EOMONTH\(“Start”, 0\) \+ 30 calendar days/u);
});

/** What the compiler answers where a new value or a field has this formula. */
function bind(formula: string, fieldId: string = NEW_VALUE, scale = '2') {
  const done = drafted({
    fieldId,
    ...(fieldId === NEW_VALUE
      ? { newLabel: 'Told anew', newScale: scale }
      : {}),
    formula,
  });
  const result = bindLineTotals(
    normalizeApplicationPackage(done.authored) as never,
  );
  return { ...done, result };
}

test('a new value that gives a text is made, with TODAY and without', () => {
  for (const formula of [
    'if([Until] < today(); "late"; "")',
    'concat([Code], " ", round([Count], 1))',
  ]) {
    const { authored: design, result } = bind(formula);
    assert.ok(result.status === 'bound', JSON.stringify(result));
    const [declared] = (design.derivedTotals as Row[]).filter(
      ({ label }) => label === 'Told anew',
    );
    assert.deepEqual(
      [declared?.gives, declared?.precision, declared?.scale],
      ['text', 400, 0],
    );
    const compiled = result.binding.derivedTotals
      .get(target.entityId)!
      .find(({ fieldId }) => fieldId === declared!.fieldId)!;
    assert.equal(compiled.valueType, 'text');
    // Only a text counts letters: a number still has 38 digits at most.
    for (const [change, fits] of [
      [{ precision: 401 }, false],
      [{ gives: 'yesNo', precision: 39 }, false],
      [{ gives: undefined, precision: 39 }, false],
      [{}, true],
    ] as const) {
      const changed = structuredClone(design);
      const one = (changed.derivedTotals as Row[]).find(
        ({ label }) => label === 'Told anew',
      )!;
      for (const [key, value] of Object.entries(change))
        if (value === undefined) delete one[key];
        else one[key] = value;
      const normalized = () => normalizeApplicationPackage(changed);
      if (fits) normalized();
      else assert.throws(normalized, JSON.stringify(change));
    }
  }
});

test('what has no exact value to round is refused, the rest is made', () => {
  for (const formula of [
    'round([Count] / 12 * 3, 2, half_even)',
    'rounddown(average([Count], [Rest]) * 3, 2)',
    'int([Count] / 12 * 3)',
    'rounddown(sqrt([Count]), 2)',
    'roundup(iferror([Count] ^ 0.5, 0), 2)',
    'round([Count] * power(1.01 + [Rest], year([Start]) - 2020), 2)',
    'round([Count] * [Rest] ^ 2, 2)',
    // A text is written, not worked on: nothing is rounded a second time.
    'len(text(sqrt([Count]) * 3, "0.00"))',
  ]) {
    const { result } = bind(formula, id('Nought'));
    assert.ok(
      result.status === 'bound',
      `${formula}: ${JSON.stringify(result)}`,
    );
  }
  for (const formula of [
    'rounddown(sqrt([Count]) * 3, 2)',
    'int([Count] ^ 0.5 + 1)',
    'round([Count] * power(2, [Rest]), 2)',
    'roundup(divide([Count], 12, 4) * 3, 2)',
    'int(divide([Count], 12, 4) * 3)',
  ]) {
    const { result } = bind(formula, id('Nought'));
    assert.deepEqual(
      result.status === 'refused' && result.message,
      ROUNDED_QUOTIENT_SENTENCE,
      formula,
    );
  }
  // The same at the look, where the exponent is told by its field as well.
  const fine = 'round(count([Pebbles]) * 2 ^ year(today()), 2)';
  const looked = bind(fine).result;
  assert.equal(looked.status, 'bound', JSON.stringify(looked));
});

test('a design that says something new names its reader', () => {
  const asks = (formula: string) =>
    declaresFunctions(bind(formula, id('Nought')).authored, 'derivedDecimals');
  assert.equal(asks('[Rest] + 5'), false);
  assert.equal(asks('round([Rest] / 8, 2)'), false);
  // Kept as it was typed; and a fraction that an older reader would round.
  assert.equal(asks('=[Rest]+5'), true);
  assert.equal(asks('round([Rest] / 8 * 3, 2)'), true);
});

test('the approver reads what is exact and what is rounded', () => {
  const said = (formula: string) => bind(formula, id('Nought')).words;
  assert.match(said('int([Count] / 12 * 3)'), /kept exact/u);
  assert.doesNotMatch(
    said('average([Count], [Rest]) * 3'),
    /AVERAGE\([^)]*\),? (?:rounded|to \d)/u,
  );
  assert.match(
    said('sqrt([Count]) * 3'),
    /SQRT\(“Count”\), to 14 decimal places where it does not end/u,
  );
  assert.doesNotMatch(
    said('rounddown(sqrt([Count]), 2)'),
    /where it does not end/u,
  );
});

test('a figure that is too large leaves its place empty and says so', () => {
  const [fieldId, amount] = ['demo.stones:field.big', 'demo.stones:field.n'];
  const figure = {
    fieldId,
    precision: 38,
    scale: 2,
    rounding: 'halfAwayFromZero',
    expression: {
      kind: 'call',
      name: 'power',
      args: [
        { kind: 'decimalLiteral', value: '10' },
        { kind: 'field', fieldId: amount },
      ],
      scale: 2,
    },
  };
  const view = {
    projections: {
      operation: { payload: {} },
      query: { payload: { queries: [{ derivedTotals: [figure] }] } },
    },
  };
  assert.equal(
    displayFieldValue(
      view as never,
      { values: { [amount]: '37', [fieldId]: null } } as never,
      fieldId,
      null,
    ),
    'Cannot be worked out. A number in it is too large.',
  );
});

test('a linked text is offered to a rule, and not to a value that cannot read it', () => {
  const linked = {
    ...target,
    otherKinds: [
      ...(target.otherKinds ?? []),
      {
        fieldId: 'northstar.app:field.other_name',
        label: 'Other name',
        holds: 'text' as const,
        relationId: 'northstar.app:relation.other',
        link: 'Other',
      },
    ],
  };
  assert.ok(!formulaForm(linked).includes('Other name'));
  assert.ok(formulaForm(linked).includes('[Code]'));
  const labels = (asks: 'value' | 'rule') =>
    formulaFields(linked, asks).picker.map(({ label }) => label);
  assert.ok(labels('rule').includes('Other name'));
  assert.ok(!labels('value').includes('Other name'));
});

test('a sample that asks TODAY has the day of the company', () => {
  const late = (day: string) => {
    const result = formulaSubmission(
      target,
      {
        entity: target.entityId,
        fieldId: NEW_VALUE,
        newLabel: 'State',
        newScale: '0',
        formula: 'if([Until] < today(), "late", "in time")',
        [sample('Until')]: '2026-02-10',
        step: 'check',
      },
      day,
    );
    assert.ok(result.status === 'form');
    return /data-formula-sample="([^"]*)"/u.exec(result.html)?.[1];
  };
  assert.deepEqual(
    [late('2026-02-10'), late('2026-02-11')],
    ['in time', 'late'],
  );
});

test('by hand: what does not fit the field is said before it is drafted', () => {
  const refusal = (input: Record<string, string>) => {
    const result = submit({ ...input, step: 'check' });
    assert.ok(result.status === 'form');
    return /data-formula-refusal>([^<]*)/u.exec(result.html)?.[1] ?? '';
  };
  assert.match(
    refusal({ fieldId: id('Count'), formula: 'upper([Code])' }),
    /A text is not a number/u,
  );
  assert.match(
    refusal({ fieldId: id('Note'), formula: '[Count] + 1' }),
    /make a text of the answer with TEXT/u,
  );
  assert.match(
    refusal({ fieldId: id('Ready'), formula: '[Count] + 1' }),
    /fill it with a condition/u,
  );
  const why = submit({
    fieldId: id('Count'),
    formula: '[Rest] / [Nought]',
    step: 'check',
    [sample('Rest')]: '1',
    [sample('Nought')]: '0',
  });
  assert.ok(why.status === 'form');
  assert.match(why.html, /stays empty\. It divides by nothing\./u);
});

test('by hand: the tick "Empty numbers count as 0" is kept in the design', () => {
  const input = { fieldId: id('Count'), formula: '[Rest] + 5' };
  const plain = drafted(input);
  const ticked = drafted({ ...input, emptyZero: 'yes' });
  const of = ({ authored: design }: { authored: Row }) =>
    (design.derivedDecimals as Row[]).find(
      ({ fieldId }) => fieldId === id('Count'),
    )!;
  assert.equal(of(plain).absentAs, undefined);
  assert.deepEqual(of(ticked).absentAs, [{ fieldId: id('Rest'), value: '0' }]);
  assert.match(ticked.words, /A missing “Rest” counts as 0\./u);
});

test('the assistant writes the same formula as text, and gets the same member', async () => {
  const answers = (input: unknown, kind: string): DraftingModel => {
    const calls = [
      { name: CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: [kind] } },
      { name: DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    let at = 0;
    return {
      modelId: 'scripted',
      next: () => {
        const call = calls[at++];
        return Promise.resolve({
          text: call ? '' : 'no tool',
          toolCalls: call ? [{ id: `c${String(at)}`, ...call }] : [],
        });
      },
    };
  };
  const targets = customizationTargets(
    normalizeApplicationPackage(authored) as never,
  );
  const formula = '=IF([Count] > 5; "large"; "small")';
  const result = await draftPatchFromRequest(
    answers(
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: target.entityId,
        value: {
          kind: 'derived',
          fieldId: id('Told'),
          expression: { kind: 'textLiteral', value: formula },
        },
      },
      'addDerivedValue',
    ),
    'Tell large from small',
    targets,
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 600),
  );
  const byHand = submit({ fieldId: id('Told'), formula, step: 'draft' });
  assert.ok(byHand.status === 'draft');
  assert.deepEqual(result.patch, byHand.member);

  const rule = await draftPatchFromRequest(
    answers(
      {
        kind: 'addValidation',
        entity: target.entityId,
        validation: {
          check: 'formula',
          formula: 'len([Code]) = 8',
          message: 'Eight letters.',
        },
      },
      'addValidation',
    ),
    'A code has eight letters',
    targets,
  );
  assert.ok(
    'status' in rule && rule.status === 'parsed',
    JSON.stringify(rule).slice(0, 600),
  );
  assert.deepEqual(
    rule.patch,
    formulaValidationDraft(target, {
      formula: 'len([Code]) = 8',
      message: 'Eight letters.',
    }),
  );

  // BATCH-290: asked before one action it would hold at every save.
  let told = '';
  const model = answers(
    {
      kind: 'addValidation',
      entity: target.entityId,
      validation: {
        check: 'formula',
        action: 'Send',
        formula: 'len([Code]) = 8',
        message: 'Eight letters.',
      },
    },
    'addValidation',
  );
  const one = await draftPatchFromRequest(
    {
      ...model,
      next: (request) => {
        told = JSON.stringify(request);
        return model.next(request);
      },
    },
    'Before it is sent a code has eight letters',
    targets,
  );
  assert.ok(
    !('status' in one && one.status === 'parsed'),
    'the action was dropped without a word',
  );
  assert.match(
    told,
    /Only a number check or a comparison is asked at an action here/u,
  );
});

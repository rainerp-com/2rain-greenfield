/**
 * JOB-GAPS-276, without a database: a ready-made list brings its prices where
 * the currency is the same, and an action asks for a line in a named list, for
 * a number and for a photo. Form, assistant and approver say the same.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  emptyAmountNotes,
  filledAmount,
  LINE_FILL_AMOUNT_OPERATION_READER,
  lineFillOperations,
} from '../../packages/canonical-model/src/line-fill.js';
import {
  HAS_LINE_OPERATION_READER,
  MOVE_CONDITION_SENTENCES,
} from '../../packages/canonical-model/src/move-condition.js';
import { guardedFieldIds } from '../../packages/runtime/src/agreed-prices.js';
import { outsideTypes } from '../../packages/canonical-model/src/outside-view.js';
import { givenNumbersOf } from '../../packages/canonical-model/src/record-fact.js';
import { roleReadsProblem } from '../../packages/canonical-model/src/role-reads.js';
import { applyCustomizationPatches } from '../../packages/customization/src/apply.js';
import {
  guardMoveRuleSentence,
  moveConditionLines,
} from '../../packages/customization/src/guard-move.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  LINE_FILL_SENTENCES,
  parseCustomizationPatch,
  renderReleaseDiff,
  type CustomizationTargets,
} from '../../packages/customization/src/index.js';
import {
  lineFillEditor,
  lineFillSubmission,
  ownWorkForms,
  ownWorkSubmission,
} from '../../apps/web/src/customize-screen.js';
import { applyWith, fillMember } from '../helpers/bom-fill-fixture.js';
import {
  ASK,
  compiledPrice,
  currencies,
  EXTRA_PHOTOS,
  EXTRA_PRICE,
  EXTRA_TASKS,
  EXTRAS,
  extraTypes,
  money,
  needsPhoto,
  needsPrice,
  needsTask,
  PRICE,
  PRICE_FROM,
  PRICE_TO,
  pricedFill,
  prices,
} from '../helpers/job-gaps-276-setup.js';
import { field, id } from '../helpers/line-fill-fixture.js';

type Row = Record<string, unknown>;
const applied = (outcome: ReturnType<typeof applyWith>) => {
  assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
  return outcome.authored as Row;
};
const refused = (outcome: ReturnType<typeof applyWith>) => {
  assert.notEqual(outcome.status, 'applied', 'it was accepted');
  return (outcome as { message: string }).message;
};
const normalized = (authored: Row) =>
  normalizeApplicationPackage(authored as never);

// ---- (1) a ready-made list brings its prices

test('a fill keeps its amounts apart, asks for a newer reader, and one without them keeps its bytes', () => {
  const priced = normalized(applied(applyWith([pricedFill()], prices)));
  const plain = normalized(applied(applyWith([fillMember()], prices)));
  const fillOf = (pkg: unknown) => (pkg as { lineFills: Row[] }).lineFills[0]!;
  const { amounts, ...rest } = fillOf(priced);
  assert.deepEqual(amounts, [PRICE]);
  assert.equal(canonicalize(rest), canonicalize(fillOf(plain)));
  assert.deepEqual(
    (lineFillOperations(priced)[0]!.lineFill as Row).amounts,
    [compiledPrice],
    'the price is not read in the currency of its own record',
  );
  assert.ok(
    postingOperationReaderFloors(priced as never).includes(
      LINE_FILL_AMOUNT_OPERATION_READER,
    ),
    'an older runtime would fill without looking at the currency',
  );
  assert.ok(
    !postingOperationReaderFloors(plain as never).includes(
      LINE_FILL_AMOUNT_OPERATION_READER,
    ),
  );
});

test('18.50 CAD goes to a CAD record as 18.50; to a USD record, or without a currency, it stays empty', () => {
  const at = (
    from: string | null,
    to: string | null,
    price: string | null = '18.50',
    hidden: readonly string[] = [],
  ) =>
    filledAmount(
      compiledPrice,
      new Set(hidden),
      {
        record: { [field('pattern_currency')]: from },
        line: { [PRICE_FROM]: price },
      },
      { record: { [field('sheet_currency')]: to }, line: {} },
    );
  const same = at('CAD', 'CAD');
  assert.equal(Number(same.value), 18.5);
  assert.equal(same.empty, undefined);
  assert.equal(at('CAD', 'USD').value, null, 'another currency was copied');
  assert.deepEqual(at('CAD', 'USD').empty, { from: 'CAD', to: 'USD' });
  // Two records without a currency do not have the same one.
  assert.equal(at(null, null).value, null, 'no currency was read as the same');
  assert.deepEqual(at('CAD', 'CAD', null), { value: null });
  for (const hidden of [PRICE_FROM, PRICE_TO])
    assert.deepEqual(
      at('CAD', 'CAD', '18.50', [hidden]),
      { value: null, empty: 'hidden' },
      'an amount was copied for somebody who may not see it',
    );
  assert.deepEqual(
    emptyAmountNotes([
      { label: 'Price', why: { from: 'CAD', to: 'USD' } },
      { label: 'Price', why: { from: 'CAD', to: 'USD' } },
      { label: 'Price', why: { from: 'CAD', to: null } },
      { label: 'Cost', why: 'hidden' },
      { label: 'Cost', why: 'hidden' },
    ]),
    [
      '“Price” is left empty on 2 lines: it is in CAD there and in USD here. Nothing is converted.',
      '“Price” is left empty on 1 line: no currency is chosen here.',
      '“Cost” is left empty: you may not see it, so it is not copied.',
    ],
  );
});

test('the form offers the price beside the other fields, and the approver reads what happens to it', () => {
  const host = applied(applyWith([], prices));
  const offer = customizationTargets(host as never).lineFills![0]!;
  const at = offer.pairs.findIndex((p) => p.id === PRICE_TO);
  assert.deepEqual(offer.pairs[at], {
    id: PRICE_TO,
    label: 'Price',
    from: PRICE_FROM,
    number: false,
    amount: true,
  });
  const select = new RegExp(
    `<select name="pair${String(at)}">.*?</select>`,
    'u',
  ).exec(lineFillEditor(offer))![0];
  assert.match(select, /Copy where the currency is the same/u);
  assert.doesNotMatch(select, /Multiply/u);

  const form = {
    quantity: offer.quantities[0]!.id,
    state0: offer.states[0]!.id,
    ...Object.fromEntries(
      offer.pairs.map((_, i) => ['pair' + String(i), 'copy']),
    ),
  };
  const drafted = lineFillSubmission(offer, form);
  assert.ok(typeof drafted !== 'string', String(drafted));
  assert.deepEqual((drafted.member as unknown as Row).amounts, [PRICE]);
  const said = drafted.sentences.find((s) => s.includes('“Price”'))!;
  assert.match(said, /only where both sides have the same currency/u);
  const after = applied(applyWith([drafted.member], prices));
  assert.ok(
    renderReleaseDiff({
      diff: { changes: [] } as never,
      from: normalized(host) as never,
      to: normalized(after) as never,
      storage: [],
    }).text.includes(said),
    'the approver reads other words than the author',
  );
  assert.equal(
    lineFillSubmission(offer, {
      quantity: form.quantity,
      state0: form.state0,
      ['pair' + String(at)]: 'copy',
    }),
    'Choose at least one field to copy beside the amounts.',
  );
});

test('an amount that cannot be copied truthfully is refused in words', () => {
  const S = LINE_FILL_SENTENCES;
  const lines = (from: Row, to: Row) => [
    ...currencies,
    ...[
      ['pattern_lines', from],
      ['sheet_lines', to],
    ].map(([entity, one]) => ({
      kind: 'addField',
      entity: id('entity', String(entity)),
      field: one,
    })),
  ];
  const plain = { label: 'Price', type: 'decimal', scale: 2 };
  assert.equal(
    refused(applyWith([pricedFill()], lines(money('Price'), plain))),
    S.amountIntoNumber,
  );
  assert.equal(
    refused(applyWith([pricedFill()], lines(plain, money('Price')))),
    S.amountIntoNumber,
  );
  const bent = (fieldId: string, change: (one: Row) => void) => {
    const design = structuredClone(
      normalized(applied(applyWith([pricedFill()], prices))),
    ) as unknown as { fields: Row[] };
    change(design.fields.find((one) => one.fieldId === fieldId)!);
    return () => lineFillOperations(design as never);
  };
  // The compiler says the same of a design Customize would not have written.
  assert.throws(
    bent(PRICE_TO, (one) => ((one.fieldType as Row).scale = 1)),
    { code: 'lineFill.amountDecimals' },
    'a price was copied into fewer decimals',
  );
  assert.throws(
    bent(PRICE_TO, (one) => (one.presence = 'required')),
    { code: 'lineFill.amountRequired' },
  );
  assert.equal(
    refused(applyWith([pricedFill({ amounts: [PRICE, PRICE] })], prices)),
    S.mapTwice,
  );
  // Among the other fields an amount is refused as before.
  assert.equal(
    refused(
      applyWith([fillMember({ map: [{ ...PRICE, scaled: false }] })], prices),
    ),
    S.unwritable,
  );
});

test('a price may be hidden from a role once the price it is copied into is hidden too', () => {
  const design = applied(applyWith([pricedFill()], prices));
  const kept = (...hidden: readonly (readonly [string, string])[]) =>
    roleReadsProblem({
      ...design,
      staffRoles: [
        { roleKey: 'fitter', label: 'Fitter', applicationPermissions: [] },
      ],
      roleReads: hidden.map(([entity, fieldId]) => ({
        roleKey: 'fitter',
        entityId: id('entity', entity),
        hiddenFieldIds: [fieldId],
      })),
    })?.rule;
  const from = ['pattern_lines', PRICE_FROM] as const;
  const to = ['sheet_lines', PRICE_TO] as const;
  assert.match(
    kept(from) ?? 'it was allowed',
    /copy it into “Price” of .+, which this role would still see\. Hide that from the role first/u,
  );
  assert.equal(kept(to), undefined);
  assert.equal(kept(from, to), undefined);
});

test('a price made of an item’s cost stays with who may see costs, also on the lines it is copied into', () => {
  const priced = normalized(applied(applyWith([pricedFill()], prices)));
  const cost = 'northstar.app:field.item_standard_cost_cad';
  // Read as a running release has it: the list's price starts from the cost.
  const view = (fills: readonly unknown[]) =>
    ({
      projections: {
        query: {
          payload: {
            queries: [{ sourceEntityId: 'northstar.app:entity.item' }],
          },
        },
        operation: {
          payload: {
            operations: [
              {
                inputContract: {
                  resolvedValues: [
                    {
                      kind: 'start',
                      fieldId: PRICE_FROM,
                      sourceFieldId: cost,
                      basisFieldId: `${PRICE_FROM}_comes_from`,
                      referenceValueFieldId: `${PRICE_FROM}_looked_up`,
                    },
                  ],
                },
              },
              ...fills,
            ],
          },
        },
        surface: { payload: {} },
      },
    }) as never;
  assert.ok(guardedFieldIds(view([])).has(PRICE_FROM));
  assert.ok(!guardedFieldIds(view([])).has(PRICE_TO));
  assert.ok(
    guardedFieldIds(view(lineFillOperations(priced))).has(PRICE_TO),
    'the copy tells the cost to somebody who may not see it',
  );
});

test('the form and the approver say that a price made of a cost is then hidden from who may not see costs', () => {
  const starts = [
    ...prices,
    {
      kind: 'addLink',
      entity: id('entity', 'pattern_lines'),
      target: 'northstar.app:entity.item',
      label: 'Item',
      required: false,
    },
    ...['pattern_lines', 'sheet_lines'].map((entity) => ({
      kind: 'addField',
      entity: id('entity', entity),
      field: {
        label: 'Sells at',
        type: 'money',
        currency: { kind: 'fixed', code: 'CAD' },
      },
    })),
    {
      kind: 'declareStartingValue',
      entity: id('entity', 'pattern_lines'),
      fieldId: field('pattern_lines_sells_at'),
      from: `${id('relation', 'pattern_lines_item')} northstar.app:field.item_standard_cost_cad`,
    },
  ];
  const host = applied(applyWith([], starts));
  const offer = customizationTargets(host as never).lineFills![0]!;
  const said =
    '“Sells at” is made of what an item costs. Once this is live, “Sells at” on every line of a Sheet, also where a person typed it, is hidden from people who may not see costs.';
  assert.ok(lineFillEditor(offer).includes(said), 'the form does not say it');
  assert.ok(!lineFillEditor(offer).includes('“Price” is made of'));
  const amounts = [
    {
      from: field('pattern_lines_sells_at'),
      to: field('sheet_lines_sells_at'),
    },
  ];
  assert.ok(
    renderReleaseDiff({
      diff: { changes: [] } as never,
      from: normalized(host) as never,
      to: normalized(
        applied(applyWith([pricedFill({ amounts })], starts)),
      ) as never,
      storage: [],
    }).text.includes(said),
    'the approver does not read it',
  );
  // OUTSIDE-1: nor is it offered to people outside, for it is the cost.
  const outside = (...given: Parameters<typeof applyWith>) =>
    outsideTypes(applied(applyWith(...given))).flatMap(({ lines }) =>
      lines.flatMap(({ fields }) => fields.map((one) => one.id)),
    );
  assert.ok(outside([], starts).includes(field('sheet_lines_sells_at')));
  assert.ok(
    !outside([pricedFill({ amounts })], starts).includes(
      field('sheet_lines_sells_at'),
    ),
  );
  // What was looked up is written by the server: no action can ask for it.
  assert.deepEqual(
    givenNumbersOf(
      {
        ...host,
        fields: (host.fields as Row[]).map((one) => ({
          ...one,
          lifecycle: 'active',
        })),
      },
      id('entity', 'pattern_lines'),
    )
      .map((one) => one.label)
      .filter((label) => /looked up/iu.test(label)),
    [],
  );
});

// ---- (2) and (9) what an action needs on the record

const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const member = (change: unknown) => {
  const result = parseCustomizationPatch(change);
  assert.ok(result.status === 'parsed', JSON.stringify(result));
  return result.patch;
};
const extras = (...changes: readonly unknown[]) =>
  applyCustomizationPatches(
    base,
    [extraTypes, ...changes].map(member),
  ) as ReturnType<typeof applyWith>;
const before = normalized(applied(extras()));
const targets = customizationTargets(before as never) as CustomizationTargets;
const target = targets.guardMoves!.find((t) => t.entityId === EXTRAS)!;
const conditions = (design: Row) =>
  (design.stateMachines as Row[]).find(
    (m) => (m.entity as Row).targetId === EXTRAS,
  )!.transitions as Row[];

test('Ask needs a line under Tasks, also by the other way into its stage; the price belongs to Ask alone', () => {
  const asked = applied(extras(needsTask, needsPrice));
  const line = {
    kind: 'hasLine',
    relationId: EXTRA_TASKS,
    otherwise: 'refuse',
  };
  assert.deepEqual(
    conditions(asked).map((move) => [move.label, move.conditions]),
    [
      [
        'Ask',
        [
          line,
          { kind: 'textGiven', fieldId: EXTRA_PRICE, otherwise: 'refuse' },
        ],
      ],
      ['Ask again', [line]],
      ['In order', undefined],
    ],
  );
  const floors = (design: unknown) =>
    postingOperationReaderFloors(design as never);
  assert.ok(
    floors(normalized(asked)).includes(HAS_LINE_OPERATION_READER),
    'an older runtime would let an extra without a task go',
  );
  assert.ok(!floors(before).includes(HAS_LINE_OPERATION_READER));
  const [task, price] = moveConditionLines(
    before as never,
    normalized(asked) as never,
  ).sort((a, b) => Number(a.includes('Price')) - Number(b.includes('Price')));
  assert.match(
    task!,
    /^Ask and Ask again on Extras is refused while it has no line under “.*Tasks.*”\. An archived line does not count\./u,
  );
  assert.match(
    price!,
    /^Ask on Extras is refused while “Price” on the record is empty\. .*0 counts as filled in\./u,
  );
  assert.equal(
    MOVE_CONDITION_SENTENCES.noLine('E-1', 'Tasks', true),
    'E-1 has no line under “Tasks” yet. Add one first.',
  );
  assert.equal(
    MOVE_CONDITION_SENTENCES.noLine('E-1', 'Tasks', false),
    'E-1 waits for something you cannot see.',
  );
});

test('the form and the assistant draft the same three rules', async () => {
  const offered = ownWorkForms(target);
  for (const [rule, form, drafter] of [
    [
      needsTask,
      { requires: 'hasLine', list: EXTRA_TASKS },
      { hasLine: EXTRA_TASKS },
    ],
    [
      needsPrice,
      { requires: 'numberGiven', number: EXTRA_PRICE },
      { numberGiven: EXTRA_PRICE },
    ],
    [
      needsPhoto,
      { requires: 'filesGiven', files: EXTRA_PHOTOS },
      { filesGiven: EXTRA_PHOTOS },
    ],
  ] as const) {
    const kind = form.requires;
    const html = offered.find((one) => one.includes(`value="${kind}"`));
    assert.ok(html, `no form offers ${kind}`);
    assert.equal(
      html.includes('name="otherwise"'),
      kind === 'hasLine',
      'a warning is offered where none is possible',
    );
    assert.deepEqual(ownWorkSubmission(target, form as never), rule.requires);
    const answers = [
      {
        name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
        input: { kinds: ['guardMove'] },
      },
      {
        name: DRAFT_CUSTOMIZATION_TOOL,
        input: {
          kind: 'guardMove',
          entity: EXTRAS,
          action: target.moves.find((m) => m.label === rule.action)!
            .operationId,
          ...drafter,
        },
      },
    ];
    const drafted = await draftPatchFromRequest(
      {
        modelId: 'job-gaps-scripted',
        next() {
          const answer = answers.shift();
          return Promise.resolve({
            text: '',
            toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
          });
        },
      },
      'The action needs something on the record first',
      targets,
    );
    assert.ok(
      'status' in drafted && drafted.status === 'parsed',
      JSON.stringify(drafted).slice(0, 600),
    );
    assert.deepEqual(drafted.patch, member(rule));
  }
  assert.ok(offered.some((one) => one.includes('needs a file under “Photos”')));
});

test('a photo is asked for by the rule the service already checks, and the approver reads it', () => {
  const asked = normalized(applied(extras(needsPhoto)));
  const { formulaRules: rules } = asked as unknown as { formulaRules: Row[] };
  const rule = rules.find((one) => one.targetId === EXTRAS)!;
  assert.deepEqual(rule.fieldAnchors, [EXTRA_PHOTOS]);
  assert.deepEqual(rule.boundOperationIds, [
    id('operation', 'extras_action_in_order'),
  ]);
  assert.equal(
    rule.message,
    '“Photos” is empty. Add a file there first, then press “In order”.',
  );
  assert.match(
    guardMoveRuleSentence(asked as never, rule as never)!,
    /^In order on Extras is refused while “Photos” on the record holds no file\./u,
  );
});

test('what cannot be asked is refused in words', () => {
  assert.match(
    refused(extras({ ...needsPhoto, otherwise: 'warn' })),
    /A warning cannot ask for it\.$/u,
  );
  assert.match(
    refused(extras({ ...needsPrice, otherwise: 'warn' })),
    /A warning cannot ask for it\.$/u,
  );
  assert.equal(
    refused(
      extras({
        ...needsTask,
        requires: { kind: 'hasLine', lines: id('relation', 'extras_other') },
      }),
    ),
    'Extras has no such list of lines.',
  );
  assert.match(
    refused(
      extras({
        ...needsPhoto,
        requires: { kind: 'filesGiven', field: EXTRA_PRICE },
      }),
    ),
    /no such place for files/u,
  );
  assert.match(refused(extras(needsTask, needsTask)), /already looks at this/u);
  assert.match(refused(extras(needsPhoto, needsPhoto)), /already needs/u);
  assert.equal(target.moves[0]!.operationId, ASK);
});

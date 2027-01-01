import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  aloneActs,
  askableActs,
  gateIds,
} from '../../packages/canonical-model/src/app-alone.js';
import { isPinnedLegalEntityMaster } from '../../packages/compiler/src/conformance.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  customizationTargets,
} from '../../packages/customization/src/index.js';
import {
  LOOM_ORDERS,
  lineField,
  ORDER,
  ORDER_LINE,
  orderField,
} from '../helpers/loom-orders.js';
import { fieldComparisonValidationDraft } from '../../packages/customization/src/validation-draft.js';

const NS = 'northstar.app:';
type Row = Record<string, unknown>;
const shipped = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const designOf = (...changes: readonly object[]) => {
  const made = applyCustomizationPatches(
    shipped,
    changes.map((change) => CustomizationPatchSchema.parse(change)),
  );
  assert.ok(made.status === 'applied', JSON.stringify(made));
  return normalizeApplicationPackage(made.authored as never) as unknown as Row;
};
const type = (label: string, more: object = {}) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [
    { label: 'Name', type: 'text', required: true },
    { label: 'Telephone', type: 'text' },
    { label: 'Weight', type: 'decimal', scale: 2 },
  ],
  ...more,
});
const ZIBBET = `${NS}entity.custom_zibbet`;
const stages = {
  kind: 'declareLifecycle',
  entity: ZIBBET,
  initial: 'Open',
  states: [{ label: 'Open' }, { label: 'Done' }],
  transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
};
const act = (design: unknown, name: string) =>
  aloneActs(design).get(`${NS}operation.custom_zibbet_${name}`);
const names = (ids: readonly string[] | undefined) =>
  ids?.map((id) => id.split('_').at(-1));
const with_ = (design: Row, more: Row): Row => ({ ...design, ...more });
const workflow = (trigger: Row, does: readonly string[]) => ({
  workflows: [
    {
      workflowId: 'made',
      trigger: { recordTypeId: ZIBBET, ...trigger },
      grants: { operations: does, queries: [] },
    },
  ],
});

// DOOR-2: what an app may do by itself, on types that no code names.
test('of a type with stages an app makes drafts, and changes a draft but for its amounts', () => {
  const design = designOf(type('Zibbet'), stages);
  const makes = act(design, 'create')!;
  assert.deepEqual(names(makes.fields), ['name', 'telephone', 'weight']);
  assert.ok(makes.while?.stateId.endsWith('zibbet_open'), makes.while?.stateId);
  const changes = act(design, 'update')!;
  assert.deepEqual(names(changes.fields), ['name', 'telephone']);
  assert.deepEqual(changes.while, makes.while);
  for (const id of aloneActs(design).keys())
    assert.match(id, /_(?:create|update)$/u, 'no move, no archive');
});

test('of a type without stages only a field that nothing reads is left', () => {
  const design = designOf(type('Zibbet'));
  assert.deepEqual(names(act(design, 'update')!.fields), ['name', 'telephone']);
  assert.equal(act(design, 'update')!.while, undefined);
  // A value that starts from it: then what it says counts at once.
  const read = with_(design, {
    resolvedValues: [
      { sourceFieldId: `${NS}field.custom_zibbet_telephone`, kind: 'start' },
    ],
  });
  assert.deepEqual(names(act(read, 'update')!.fields), ['name']);
  assert.deepEqual(names(act(read, 'create')!.fields), ['name']);
  // One it must fill in is not harmless: then it makes none.
  const must = with_(design, {
    formulaRules: [{ of: `${NS}field.custom_zibbet_name` }],
  });
  assert.equal(act(must, 'create'), undefined);
});

const LINES = `${NS}entity.custom_zibbet_lines`;
const lines = {
  kind: 'addLineTable',
  entity: ZIBBET,
  label: 'Lines',
  fields: [
    { label: 'Point', type: 'text', required: true },
    {
      label: 'Answer',
      type: 'choice',
      options: ['Passed', 'Failed'],
    },
  ],
};
const guard = (requires: object) => ({
  kind: 'guardMove',
  entity: ZIBBET,
  action: 'Finish',
  requires,
});
const field = (name: string) => `${NS}field.custom_zibbet_${name}`;
const ofLines = (design: unknown, name: string) =>
  [...aloneActs(design).values()].find(
    (one) => one.entityId === LINES && one.operationId.endsWith(name),
  );

test('what a move waits for is the answer of a person, on a new record too', () => {
  const free = designOf(type('Zibbet'), stages, lines);
  assert.deepEqual(names(act(free, 'create')!.fields), [
    'name',
    'telephone',
    'weight',
  ]);
  assert.deepEqual(names(ofLines(free, '_create')!.fields), [
    'answer',
    'number',
    'point',
  ]);
  // A text that the move asks for.
  const text = designOf(
    type('Zibbet'),
    stages,
    lines,
    guard({ kind: 'textGiven', field: field('telephone') }),
  );
  assert.deepEqual(names(act(text, 'create')!.fields), ['name', 'weight']);
  assert.deepEqual(names(act(text, 'update')!.fields), ['name']);
  // The answer on its lines.
  const passed = designOf(
    type('Zibbet'),
    stages,
    lines,
    guard({
      kind: 'linesIn',
      lines: String(
        (free.relations as Row[]).find(
          ({ sourceEntity }) => (sourceEntity as Row).targetId === LINES,
        )!.relationId,
      ),
      field: String(
        (free.fields as Row[]).find(
          ({ entity, label }) =>
            (entity as Row).targetId === LINES && label === 'Answer',
        )!.fieldId,
      ),
      answers: ['Passed'],
    }),
  );
  assert.deepEqual(names(ofLines(passed, '_create')!.fields), [
    'number',
    'point',
  ]);
  // A rule of its own at the move, and a total that the rule looks at.
  const finish = String(
    (free.operations as Row[]).find(({ operationId }) =>
      /zibbet.*finish/u.test(String(operationId)),
    )!.operationId,
  );
  const rule = (bound: string) => ({
    formulaRules: [
      { ruleId: 'r', boundOperationIds: [bound], reads: 'sum_of_it' },
    ],
    rollups: [{ fieldId: 'sum_of_it', aggregandFieldId: field('weight') }],
  });
  assert.deepEqual(names(act(with_(free, rule(finish)), 'create')!.fields), [
    'name',
    'telephone',
  ]);
  // One that it must fill in, and that a move waits for: it makes none.
  const must = with_(free, {
    formulaRules: [
      { ruleId: 'r', boundOperationIds: [finish], reads: field('name') },
    ],
  });
  assert.equal(act(must, 'create'), undefined);
  // Asked when it is saved, it can only refuse.
  const saved = rule(`${NS}operation.custom_zibbet_create`);
  assert.equal(act(with_(free, saved), 'create')!.fields.length, 3);
});

test('what lets a record of another type be saved is the answer of a person', () => {
  const checked = {
    ...type('Zibbet'),
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Checked', type: 'yesNo' },
    ],
  };
  const QUILLON = `${NS}entity.custom_quillon`;
  const quillon = {
    kind: 'addRecordType',
    label: 'Quillon',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }],
  };
  const toZibbet = {
    kind: 'addLink',
    entity: QUILLON,
    label: 'Zibbet',
    target: ZIBBET,
  };
  // It is saved only when “Checked” on the record that this link names is Yes.
  const asks = (entity: string, saves: string, relationId: string) => ({
    kind: 'addValidation',
    whenThen: true,
    rule: {
      kind: 'validationRule',
      schemaVersion: 'v6',
      ruleId: `${NS}rule.custom_only_when_checked`,
      targetId: entity,
      boundOperationIds: [saves],
      trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
      absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
      effect: 'refuse',
      existingRecords: 'grandfather',
      message: 'Somebody has to check it first.',
      fieldAnchors: [relationId],
      predicate: {
        schemaVersion: 'v6',
        kind: 'comparison',
        operator: 'equal',
        left: {
          schemaVersion: 'v6',
          kind: 'path',
          relationIds: [relationId],
          fieldId: field('checked'),
        },
        right: {
          schemaVersion: 'v6',
          kind: 'literal',
          scalar: { kind: 'boolean', value: true },
        },
      },
    },
  });
  const linkOf = (design: Row, entity: string) =>
    String(
      (design.relations as Row[]).find(
        ({ sourceEntity }) => (sourceEntity as Row).targetId === entity,
      )!.relationId,
    );
  const before = designOf(checked, stages, quillon, toZibbet);
  assert.deepEqual(names(act(before, 'create')!.fields), ['checked', 'name']);
  const rule = asks(
    QUILLON,
    `${NS}operation.custom_quillon_create`,
    linkOf(before, QUILLON),
  );
  const after = designOf(checked, stages, quillon, toZibbet, rule);
  assert.deepEqual(names(act(after, 'create')!.fields), ['name']);
  // The same where the rule looks at a value of its own that is worked out from it.
  const worked = with_(before, {
    formulaRules: [
      { boundOperationIds: rule.rule.boundOperationIds, reads: 'mark_of_it' },
    ],
    derivedDecimals: [
      {
        fieldId: 'mark_of_it',
        entityId: QUILLON,
        expression: rule.rule.predicate.left,
      },
    ],
  });
  assert.deepEqual(names(act(worked, 'create')!.fields), ['name']);
  // A line that reads the record it stands in reads the same draft.
  const lined = designOf(checked, stages, lines);
  const own = asks(
    LINES,
    String(
      (lined.operations as Row[]).find(({ operationId }) =>
        /zibbet_lines_create$/u.test(String(operationId)),
      )!.operationId,
    ),
    linkOf(lined, LINES),
  );
  assert.deepEqual(
    names(act(designOf(checked, stages, lines, own), 'create')!.fields),
    ['checked', 'name'],
  );
});

test('nor what a total over the records that link to it adds up', () => {
  const QUILLON = `${NS}entity.custom_quillon`;
  const q = (name: string) => `${NS}field.custom_quillon_${name}`;
  const types = (...linked: object[]) => [
    {
      ...type('Zibbet'),
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Weight', type: 'decimal', scale: 2 },
        { label: 'Mark', type: 'text' },
        { label: 'Day', type: 'date', required: true },
      ],
    },
    stages,
    {
      kind: 'addRecordType',
      label: 'Quillon',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text' },
        { label: 'Floor', type: 'decimal', scale: 2 },
        { label: 'Least', type: 'number' },
        { label: 'Start', type: 'date', required: true },
      ],
    },
    ...linked,
  ];
  const link = `${NS}relation.custom_zibbet_quillon`;
  const toQuillon = {
    kind: 'addLink',
    entity: ZIBBET,
    label: 'Quillon',
    target: QUILLON,
  };
  const total = (value: object) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: QUILLON,
    value: { kind: 'total', relationId: link, ...value },
  });
  /** “It is saved only when this field is no more than that total.” */
  const only = (entityId: string, less: string, more: string, on: object[]) =>
    fieldComparisonValidationDraft(
      customizationTargets(designOf(...on) as never).validationTargets!.find(
        (one) => one.entityId === entityId,
      )!,
      {
        fieldId: less,
        operator: 'lessThanOrEqual',
        otherFieldId: more,
        message: 'There is not enough yet.',
      },
    );
  const makes = (...on: object[]) => {
    const made = act(designOf(...on), 'create');
    return made && [names(made.fields), made.links.length];
  };
  const given = {
    label: 'Given',
    aggregandFieldId: field('weight'),
    where: [{ fieldId: field('mark'), operator: 'equal', value: 'Paid' }],
  };
  const summed = types(toQuillon, total(given));
  const dated = types(
    toQuillon,
    total({
      ...given,
      window: {
        fieldId: field('day'),
        from: { fieldId: q('start'), inclusive: true },
      },
    }),
  );
  const counted = types(
    toQuillon,
    total({ label: 'How many', operator: 'count' }),
  );
  // A total that nobody waits for keeps nothing back.
  assert.deepEqual(makes(...summed), [['day', 'mark', 'name', 'weight'], 1]);
  assert.deepEqual(makes(...counted), [['day', 'mark', 'name', 'weight'], 1]);
  assert.deepEqual(makes(...dated), [['day', 'mark', 'name', 'weight'], 1]);
  // The amount, what it counts by and the link.
  assert.deepEqual(
    makes(...summed, only(QUILLON, q('floor'), q('given'), summed)),
    [['day', 'name'], 0],
  );
  // And its period: that has to be filled in, so an app makes none.
  assert.equal(
    makes(...dated, only(QUILLON, q('floor'), q('given'), dated)),
    undefined,
  );
  // A count adds up no field: that it is linked is what counts.
  assert.deepEqual(
    makes(...counted, only(QUILLON, q('least'), q('how_many'), counted)),
    [['day', 'mark', 'name', 'weight'], 0],
  );
  // A total over its own lines is the same draft.
  const lined = [
    {
      ...type('Zibbet'),
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Floor', type: 'decimal', scale: 2 },
      ],
    },
    stages,
    {
      ...lines,
      fields: [
        { label: 'Point', type: 'text', required: true },
        { label: 'Weight', type: 'decimal', scale: 2, required: true },
      ],
    },
  ];
  const own = [
    ...lined,
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: ZIBBET,
      value: {
        kind: 'total',
        label: 'All of it',
        relationId: String(
          (designOf(...lined).relations as Row[]).find(
            ({ sourceEntity }) => (sourceEntity as Row).targetId === LINES,
          )!.relationId,
        ),
        aggregandFieldId: `${NS}field.custom_zibbet_lines_weight`,
      },
    },
  ];
  const ruled = designOf(
    ...own,
    only(ZIBBET, field('floor'), field('all_of_it'), own),
  );
  assert.deepEqual(names(act(ruled, 'create')!.fields), ['floor', 'name']);
  assert.deepEqual(
    names(ofLines(ruled, '_create')!.fields),
    names(ofLines(designOf(...own), '_create')!.fields),
  );
  assert.ok(
    names(ofLines(ruled, '_create')!.fields)!.includes('weight'),
    'the weight of its own line',
  );
});

test('nor what a value or a link starts from, in whichever place it is asked', () => {
  const QUILLON = `${NS}entity.custom_quillon`;
  const WUMPLE = `${NS}entity.custom_wumple`;
  const PERSON = `${NS}entity.custom_person`;
  const named = (label: string, ...more: object[]) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...more],
  });
  const link = (entity: string, label: string, target: string) => ({
    kind: 'addLink',
    entity,
    label,
    target,
  });
  const checked = { label: 'Checked', type: 'yesNo' };
  const on = [
    named('Person'),
    named('Zibbet', checked),
    stages,
    named('Wumple', checked),
    named('Quillon', checked),
    {
      ...stages,
      entity: QUILLON,
    },
    link(ZIBBET, 'Keeper', PERSON),
    link(WUMPLE, 'Keeper', PERSON),
    link(QUILLON, 'Keeper', PERSON),
    link(QUILLON, 'Wumple', WUMPLE),
    link(QUILLON, 'Spare', WUMPLE),
    link(QUILLON, 'Zibbet', ZIBBET),
  ];
  const own = {
    checked: `${NS}field.custom_quillon_checked`,
    keeper: `${NS}relation.custom_quillon_keeper`,
  };
  type What = keyof typeof own;
  const of = (type: string, what: What) =>
    `${NS}${what === 'checked' ? 'field' : 'relation'}.custom_${type}_${what}`;
  /** “Take it from the wumple; where there is none, from ...”: the zibbet is
   * asked in this place. */
  const startsIn = (place: 1 | 2 | 3, what: What) => {
    const zibbet = `${NS}relation.custom_quillon_zibbet ${of('zibbet', what)}`;
    const others = ['wumple', 'spare'].map(
      (by) => `${NS}relation.custom_quillon_${by} ${of('wumple', what)}`,
    );
    const [from, otherwise, otherwiseNext] = [
      ...others.slice(0, place - 1),
      zibbet,
    ];
    return {
      kind: 'declareStartingValue',
      entity: QUILLON,
      fieldId: own[what],
      from,
      ...(otherwise && { otherwise }),
      ...(otherwiseNext && { otherwiseNext }),
    };
  };
  /** “It is saved only when Checked is Yes”, or “when it has a keeper”. */
  const saved = (what: What) => ({
    kind: 'addValidation',
    whenThen: true,
    rule: {
      kind: 'validationRule',
      schemaVersion: 'v6',
      ruleId: `${NS}rule.custom_only_when_${what}`,
      targetId: QUILLON,
      boundOperationIds: [`${NS}operation.custom_quillon_create`],
      trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
      absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
      effect: 'refuse',
      existingRecords: 'grandfather',
      message: 'Somebody has to look at it first.',
      fieldAnchors: [own[what]],
      predicate:
        what === 'checked'
          ? {
              schemaVersion: 'v6',
              kind: 'comparison',
              operator: 'equal',
              left: {
                schemaVersion: 'v6',
                kind: 'field',
                fieldId: own.checked,
                select: 'value',
              },
              right: {
                schemaVersion: 'v6',
                kind: 'literal',
                scalar: { kind: 'boolean', value: true },
              },
            }
          : {
              schemaVersion: 'v6',
              kind: 'required',
              operand: {
                schemaVersion: 'v6',
                kind: 'link',
                relationId: own.keeper,
              },
            },
    },
  });
  const zibbetAlone = (design: Row) => {
    const { fields, links } = act(design, 'create')!;
    return [names(fields), names(links)];
  };
  const free = designOf(...on);
  assert.deepEqual(zibbetAlone(free), [['checked', 'name'], ['keeper']]);
  for (const place of [1, 2, 3] as const) {
    const starts = designOf(
      ...on,
      startsIn(place, 'checked'),
      startsIn(place, 'keeper'),
    );
    // What a value starts from an app never writes; a link that nobody waits for
    // stays a name.
    assert.deepEqual(
      zibbetAlone(starts),
      [['name'], ['keeper']],
      `place ${place}`,
    );
    assert.ok(!gateIds(starts).has(field('checked')));
    const waits = designOf(
      ...on,
      startsIn(place, 'checked'),
      startsIn(place, 'keeper'),
      saved('checked'),
      saved('keeper'),
    );
    assert.deepEqual(zibbetAlone(waits), [['name'], []], `place ${place}`);
    // The gate says it by itself: a form for strangers asks nothing else.
    for (const what of ['checked', 'keeper'] as const)
      assert.ok(
        gateIds(waits).has(of('zibbet', what)),
        `saved, ${what}, place ${place}`,
      );
    // The same where a move of the other record waits for it.
    const moved = with_(starts, {
      formulaRules: [
        {
          boundOperationIds: [`${NS}operation.custom_quillon_action_finish`],
          reads: [own.checked, own.keeper],
        },
      ],
    });
    for (const what of ['checked', 'keeper'] as const)
      assert.ok(
        gateIds(moved).has(of('zibbet', what)),
        `moved, ${what}, place ${place}`,
      );
  }
});

test('of a record that is there an app never changes what it amounts to', () => {
  const measured = (...more: object[]) =>
    designOf(
      {
        ...type('Zibbet'),
        fields: [
          { label: 'Name', type: 'text', required: true },
          {
            label: 'Unit',
            type: 'choice',
            options: ['Piece', 'Box'],
          },
          { label: 'Taxed', type: 'yesNo' },
          { label: 'Money', type: 'currency' },
          ...more,
        ],
      },
      stages,
    );
  const weight = { label: 'Weight', type: 'decimal', scale: 2 };
  assert.deepEqual(names(act(measured(weight), 'update')!.fields), ['name']);
  assert.equal(act(measured(weight), 'create')!.fields.length, 5);
  // Without a figure a choice is a word.
  assert.deepEqual(names(act(measured(), 'update')!.fields), [
    'name',
    'taxed',
    'unit',
  ]);
  // Its lines hold the figure.
  const below = designOf(
    {
      ...type('Zibbet'),
      fields: [
        { label: 'Name', type: 'text', required: true },
        {
          label: 'Money',
          type: 'choice',
          options: ['CAD', 'USD'],
        },
      ],
    },
    stages,
    {
      ...lines,
      fields: [
        { label: 'Point', type: 'text', required: true },
        { label: 'Price', type: 'decimal', scale: 2 },
      ],
    },
  );
  assert.deepEqual(names(act(below, 'update')!.fields), ['name']);
});

test('a line only under a record that the app made itself', () => {
  const design = designOf(type('Zibbet'), stages, lines);
  assert.equal(ofLines(design, '_create')!.onlyOwn, true);
  assert.equal(act(design, 'create')!.onlyOwn, undefined);
  assert.equal(ofLines(design, '_update')?.onlyOwn, undefined);
  // A total kept on the record above would be written with it.
  const kept = with_(design, {
    rollups: [
      {
        fieldId: 'kept',
        materialize: 'stored',
        relationId: ofLines(design, '_create')!.links[0],
      },
    ],
  });
  assert.equal(ofLines(kept, '_create'), undefined);
});

test('a part of the design that nobody has ruled on closes it', () => {
  const design = designOf(type('Zibbet'), stages);
  for (const section of ['recordFollowers', 'stepDeadlines', 'madeUpLater'])
    assert.equal(
      act(with_(design, { [section]: [{ entityId: ZIBBET }] }), 'create'),
      undefined,
      section,
    );
  const operations = (design.operations as Row[]).map((one) =>
    String(one.operationId).endsWith('custom_zibbet_update')
      ? { ...one, changeApproval: { kind: 'changeApproval' } }
      : one,
  );
  assert.equal(act(with_(design, { operations }), 'update'), undefined);
});

test('what a record sets off counts as done by the app', () => {
  const design = designOf(type('Zibbet'), stages);
  const made = { kind: 'recordCreated' };
  const asks = with_(design, workflow(made, []));
  assert.deepEqual(act(asks, 'create')!.setsOff, ['made']);
  assert.equal(act(asks, 'update')!.setsOff, undefined);
  const finish = (design.operations as Row[])
    .map(({ operationId }) => String(operationId))
    .find((id) => /zibbet.*finish/u.test(id))!;
  const moves = with_(design, workflow(made, [finish]));
  assert.equal(act(moves, 'create'), undefined, 'it moved it without a yes');
  assert.ok(act(moves, 'update'));
  const changed = with_(
    design,
    workflow({ kind: 'conditionOnRecord' }, [finish]),
  );
  assert.equal(act(changed, 'update'), undefined);
  // One that does no more than an app may do itself.
  const update = `${NS}operation.custom_zibbet_update`;
  assert.ok(act(with_(design, workflow(made, [update])), 'create'));
});

// BATCH-297: what came beside the door since it was judged.
test('a clock that goes over the records of a type is set off by each of them', () => {
  const design = designOf(type('Zibbet'), stages);
  const finish = (design.operations as Row[])
    .map(({ operationId }) => String(operationId))
    .find((id) => /zibbet.*finish/u.test(id))!;
  const clock = (does: readonly string[], each?: Row) =>
    with_(design, {
      workflows: [
        {
          workflowId: 'nightly',
          trigger: { kind: 'clock', ...(each && { each }) },
          grants: { operations: does, queries: [] },
        },
      ],
    });
  const over = { recordTypeId: ZIBBET, viewId: 'any', again: 'once' };
  for (const name of ['create', 'update']) {
    assert.equal(act(clock([finish], over), name), undefined, name);
    assert.deepEqual(act(clock([], over), name)!.setsOff, ['nightly'], name);
    // One that goes over no record, or over another type's, is not its doing.
    assert.ok(act(clock([finish]), name));
    assert.ok(act(clock([finish], { ...over, recordTypeId: LINES }), name));
  }
});

test('a limit on what others take, and whoever takes from it, are a person’s', () => {
  const POOL = `${NS}entity.custom_pool`;
  const p = (name: string) => `${NS}field.custom_pool_${name}`;
  const draws = `${NS}relation.custom_zibbet_pool`;
  const on = [
    {
      ...type('Pool'),
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Agreed', type: 'decimal', scale: 2 },
      ],
    },
    { ...stages, entity: POOL },
    type('Zibbet'),
    stages,
    { kind: 'addLink', entity: ZIBBET, label: 'Pool', target: POOL },
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: POOL,
      value: {
        kind: 'total',
        operator: 'sum',
        label: 'Drawn',
        relationId: draws,
        aggregandFieldId: field('weight'),
      },
    },
  ];
  const limit = {
    kind: 'declareTakenLimit',
    entity: POOL,
    total: p('drawn'),
    atMost: p('agreed'),
  };
  const pool = (design: Row) =>
    names(aloneActs(design).get(`${NS}operation.custom_pool_create`)?.fields);
  const free = designOf(...on);
  assert.deepEqual(pool(free), ['agreed', 'name']);
  assert.ok(act(free, 'create'));
  const limited = designOf(...on, limit);
  assert.deepEqual(pool(limited), ['name'], 'an app says how much is allowed');
  assert.ok(gateIds(limited).has(p('agreed')));
  for (const name of ['create', 'update'])
    assert.equal(act(limited, name), undefined, `${name} asks the pool`);
});

test('a value that is remembered is looked up by a person, and “fills” names only what a rule writes there', () => {
  const PERSON = `${NS}entity.custom_person`;
  const on = [
    {
      ...type('Person'),
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Telephone', type: 'text' },
      ],
    },
    { ...stages, entity: PERSON },
    type('Zibbet'),
    stages,
    { kind: 'addLink', entity: ZIBBET, label: 'Person', target: PERSON },
  ];
  const starts = designOf(...on, {
    kind: 'declareStartingValue',
    entity: ZIBBET,
    fieldId: field('telephone'),
    from: `${NS}relation.custom_zibbet_person ${NS}field.custom_person_telephone`,
  });
  // The words beside it are the platform's to write on the zibbet.
  const made = act(starts, 'create')!;
  assert.ok(made.fills?.length, 'nothing says where it came from');
  assert.ok(made.fills.every((id) => id.includes('custom_zibbet_')));
  // The person's own number is what others start from: no rule writes it.
  const person = aloneActs(starts).get(`${NS}operation.custom_person_create`)!;
  assert.deepEqual(names(person.fields), ['name']);
  assert.equal(person.fills, undefined);
  const remembered = designOf(...on, {
    kind: 'declareStartingValue',
    entity: ZIBBET,
    fieldId: field('telephone'),
    from: 'chosenBefore',
    same: [`${NS}relation.custom_zibbet_person`],
  });
  assert.equal(act(remembered, 'create'), undefined);
  assert.ok(act(remembered, 'update'));
});

test('of an order that a company made, an app gives no price it cannot look up whole', () => {
  const design = designOf(LOOM_ORDERS);
  const made = (one: string) =>
    aloneActs(design).get(`${NS}operation.${one}_create`)!;
  assert.deepEqual(made(ORDER).numbers, [orderField('number')]);
  const line = made(ORDER_LINE);
  // Without one of them the item's own price would stand there, and nobody
  // would be told.
  assert.deepEqual(
    line.reads.flatMap(({ entityId, shared }) =>
      shared ? [entityId.split('.').at(-1)] : [],
    ),
    [
      'item',
      'party',
      'price_list',
      'price_list_assignment',
      'price_list_entry',
    ],
  );
  for (const name of ['price_comes_from', 'price_looked_up']) {
    assert.ok(line.fills?.includes(lineField(name)), name);
    assert.ok(!line.fields.includes(lineField(name)), name);
  }
  // A price that a company made stands among the fields that its owner signs; one
  // of ours, with its currency in it, is never an app's to give.
  assert.ok(line.fields.includes(lineField('price')));
  const ours = structuredClone(design) as { fields: Row[] };
  for (const field of ours.fields)
    if (field.fieldId === lineField('price'))
      (field as { fieldType: unknown }).fieldType = { kind: 'moneyFieldType' };
  assert.ok(
    !aloneActs(ours)
      .get(`${NS}operation.${ORDER_LINE}_create`)!
      .fields.includes(lineField('price')),
  );
});

test('a type that all companies share is never changed from outside', () => {
  const design = designOf(type('Zibbet', { companyOwnership: 'tenantShared' }));
  assert.equal(act(design, 'create'), undefined);
  assert.equal(act(design, 'update'), undefined);
});

test('an app asks for what one yes does whole', () => {
  const asks = askableActs(
    normalizeApplicationPackage(structuredClone(shipped) as never),
  );
  const may = (name: string) => asks.has(`${NS}permission.${name}`);
  // Also of what all companies share, which it never does alone.
  for (const yes of [
    'bookkeeping_draft_create',
    'price_list_entry_create',
    'item_update',
    'party_create',
  ])
    assert.ok(may(yes), yes);
  // A posting; an archive; opening a closed month.
  for (const no of [
    'bookkeeping_draft_archive',
    'price_list_entry_archive',
    'reopen_period',
  ])
    assert.ok(!may(no), no);
});

test('of the application as we ship it: drafts, and nothing that counts at once', () => {
  const found = aloneActs(
    normalizeApplicationPackage(structuredClone(shipped) as never),
  );
  assert.deepEqual([...found.keys()].map((id) => id.split('.').at(-1)).sort(), [
    'bookkeeping_draft_create',
    'bookkeeping_draft_line_create',
  ]);
  for (const one of found.values()) {
    assert.ok(one.while ?? one.parents, one.operationId);
    for (const field of one.fields)
      assert.doesNotMatch(
        field,
        /actor|price_source|price_basis/u,
        'the platform writes it',
      );
  }
});

// Its writer leaves the interpreter's early, before a company is set up.
test('COMPANY-2: an app never makes a company by itself; it may ask a person', () => {
  const design = designOf(type('Zibbet'));
  const { packageId } = design.package as { packageId: string };
  const [company, ...more] = (design.entities as Row[])
    .map(({ entityId }) => String(entityId))
    .filter((entityId) => isPinnedLegalEntityMaster(packageId, entityId));
  assert.ok(company);
  assert.equal(more.length, 0);
  const alone = [...aloneActs(design).values()].map(({ entityId }) => entityId);
  assert.ok(alone.includes(ZIBBET));
  assert.ok(!alone.includes(company));
  const create = (design.operations as Row[]).find(({ effect }) => {
    const { kind, entity } = effect as Row;
    return (
      kind === 'createRecordEffect' && (entity as Row).targetId === company
    );
  })!;
  assert.ok(
    askableActs(design).has(String((create.permission as Row).targetId)),
  );
});

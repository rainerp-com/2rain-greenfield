/**
 * PARTS-1, the read of slice 1 (READ-PARTS-1-S1): what goes by a box without
 * saying its ID outright. The condition of a step, a column of a linked record, a
 * press that waits for a saved list. Each of them went without a word, and the
 * design still compiled. Made-up types only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  designInUse,
  stillNamed,
} from '../../packages/canonical-model/src/parts-away.js';
import { readyBeforeOf } from '../../packages/canonical-model/src/ready-before.js';
import {
  linkedColumnId,
  recordSource,
  recordSourceId,
} from '../../packages/canonical-model/src/record-sources.js';
import { rowRulesIn } from '../../packages/canonical-model/src/row-rule.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { projectionPayload } from '../compiler/helpers.js';
import { applyChain, baseAuthored } from '../helpers/change-history-fixture.js';
import { compileRental } from '../helpers/line-totals-fixture.js';
import {
  back,
  guardedDesign,
  helpedDesign,
  INSPECTED_PART,
  kiteDesign,
  kitePart,
  PARTS,
  SELL,
  STAND,
  without,
} from '../helpers/parts-away-world.js';
import {
  CHORE,
  choreColumn,
  choreList,
  kilnTypes,
  readyBefore,
  tabOf,
} from '../helpers/ready-before-designs.js';
import { CHECK, harbour, LOG, typeOf } from '../helpers/row-rule-designs.js';
import { sourceReportPatch } from '../helpers/source-report-designs.js';
import {
  AUTHORED,
  COUNTED,
  field,
  list,
  records,
} from '../helpers/two-sides-design.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const J = JSON.stringify;
const made = (chain: readonly unknown[], from: Row = baseAuthored()): Row => {
  const done = applyChain(chain as never, from as never);
  assert.ok(done.status === 'applied', J(done).slice(0, 900));
  return { ...(done.authored as Row), package: baseAuthored().package };
};
const compiled = (design: Row) =>
  compileRental(design as never, customPermissionBindings(design));
/** Named for its owner, and refused by the compiler in those words. */
const isNamed = (design: Row, where: RegExp) => {
  assert.equal(compiled(back(design)).status, 'compiled');
  const still = stillNamed(design);
  assert.ok(
    still.some((one) => where.test(one.where)),
    `nobody was told: ${J(still)}`,
  );
  const done = compiled(design);
  assert.ok(done.status !== 'compiled');
  assert.match(J(done.diagnostics), /cannot be put away/u);
};

test('the condition of a step keeps its box there, by name', () => {
  isNamed(
    without(guardedDesign(), INSPECTED_PART),
    /^A stand is sold only after it was inspected\.$/u,
  );
});

test('the same rule on saving alone goes with the box; on both it stays', () => {
  const saving = `${NS}:operation.custom_kite_stand_create`;
  const bound = (...ids: string[]) => {
    const design = guardedDesign();
    return without(
      {
        ...design,
        formulaRules: (design.formulaRules as Row[]).map((one) => ({
          ...one,
          boundOperationIds: ids,
        })),
      },
      INSPECTED_PART,
    );
  };
  assert.deepEqual(stillNamed(bound(saving)), []);
  assert.equal(stillNamed(bound(saving, SELL)).length, 1);
  // One that nobody can look up is no saving of a record.
  assert.equal(stillNamed(bound(`${NS}:operation.gone`)).length, 1);
});

test('a rule that goes by itself, by a box of a linked record, keeps it', () => {
  const link = `${NS}:relation.custom_harbour_log_pilot`;
  const badge = `${NS}:field.custom_pilot_badge`;
  const column = linkedColumnId([link], badge);
  const rule = {
    kind: 'declareRowRule',
    label: 'Pilot without a badge',
    source: recordSourceId(`${NS}:surface.${LOG}_list`),
    make: typeOf(CHECK),
    when: {
      kind: 'not',
      schemaVersion: 'v6',
      term: {
        kind: 'required',
        schemaVersion: 'v6',
        operand: { kind: 'engine', schemaVersion: 'v6', valueId: column },
      },
    },
    fields: 'Berth = Place\nReason = "No badge"',
  };
  const live = made([
    ...harbour,
    {
      kind: 'addRecordType',
      label: 'Pilot',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Badge', type: 'text' },
      ],
    },
    {
      kind: 'addLink',
      entity: typeOf(LOG),
      label: 'Pilot',
      target: typeOf('custom_pilot'),
      required: false,
    },
    rule,
  ]);
  const design = made(
    [{ ...rule, rule: rowRulesIn(live)[0]!.ruleId, alone: 'yes' }],
    live,
  );
  for (const boxes of [[{ fieldId: badge }], [{ relationId: link }]])
    isNamed(
      without(design, kitePart('Badges', { boxes: () => boxes })),
      /^Pilot without a badge$/u,
    );
});

test('a report by a link, or by a box of the linked record, keeps it', () => {
  const link = `${NS}:relation.custom_own_tally_rope`;
  isNamed(
    without(
      made([COUNTED], AUTHORED as Row),
      kitePart('Ropes', { boxes: () => [{ relationId: link }] }),
    ),
    /./u,
  );
  const two = made(
    [
      {
        kind: 'addField',
        entity: `${NS}:entity.custom_rope`,
        field: { label: 'Colour', type: 'text' },
      },
    ],
    AUTHORED as Row,
  );
  const column = recordSource(two, records('own_tally'))!
    .columns.map(({ columnId }) => columnId)
    .find((id) => id.includes('colour'))!;
  const report = sourceReportPatch(
    two as never,
    list('own_tally'),
    { reads: records('own_tally') } as never,
    {
      label: 'Coils by colour',
      'by0.column': column,
      'by0.label': 'Colour',
      'figure0.column': field('own_tally_coils'),
      'figure0.label': 'Coils',
    } as never,
  );
  isNamed(
    without(
      made([report], two),
      kitePart('Colours', {
        boxes: () => [{ fieldId: `${NS}:${column.split('.to.')[1]!}` }],
      }),
    ),
    /./u,
  );
});

test('a longer ID that only begins like it is another one', () => {
  const STAGE = `${NS}:derived_state_field.state-machine.kite`;
  const beside = (text: string) => ({
    label: 'A kite shop',
    workflows: [{ label: 'A step', reads: text }],
    partsAway: [
      {
        partId: 'made.up:part.x',
        label: 'X',
        boxes: [
          { fieldId: `${NS}:field.care`, entityId: STAND },
          // The grammar of an ID allows more pieces, and a hyphen.
          { fieldId: STAGE, entityId: STAND },
        ],
        choices: [],
      },
    ],
  });
  for (const text of [
    `${NS}:linked.relation.a.to.field.care_twice`,
    `${NS}:linked.relation.field.to.field.scare`,
    `other.app:linked.relation.a.to.field.care`,
    `${NS}:linked.relation.a.to.derived_state_field.state-machine.kite_two`,
    'Take care of field.care',
  ])
    assert.deepEqual(stillNamed(beside(text)), [], text);
  for (const text of [
    `${NS}:field.care`,
    `${NS}:linked.relation.a.to.field.care`,
    `${NS}:link_to.field.care.to.relation.b`,
    STAGE,
    `${NS}:linked.relation.a.to.derived_state_field.state-machine.kite`,
  ])
    assert.equal(stillNamed(beside(text)).length, 1, text);
});

test('a press that waits until a saved list is empty keeps what narrows it', () => {
  const types = kilnTypes() as { fields: object[] }[];
  types[2]!.fields.push({
    label: 'Urgent',
    type: 'choice',
    options: ['Must', 'May'],
  });
  const urgent = `${NS}:field.${CHORE}_urgent`;
  const withTab = made(
    [
      {
        kind: 'saveListView',
        surface: choreList,
        label: 'Still must',
        columns: [choreColumn('name')],
        sort: [],
        filters: [{ field: urgent, value: 'Must' }],
      },
    ],
    made(types),
  );
  const urgency = kitePart('Urgency', { boxes: () => [{ fieldId: urgent }] });
  // The saved list alone goes, as before.
  assert.deepEqual(stillNamed(without(withTab, urgency)), []);
  assert.equal(compiled(without(withTab, urgency)).status, 'compiled');
  const guarded = made(
    [
      readyBefore(
        'custom_kiln_firing_action_fire',
        choreList,
        tabOf(withTab as never, choreList, 'Still must'),
      ),
    ],
    withTab,
  );
  assert.equal(readyBeforeOf(designInUse(guarded)).length, 1);
  isNamed(without(guarded, urgency), /^what has to be done before an action$/u);
});

test('every part at once: whose right is what, for each act, is the same', () => {
  const of = (design: Row) => {
    const done = compiled(design);
    assert.ok(done.status === 'compiled', J(done).slice(0, 500));
    const says = (name: string) =>
      projectionPayload<Row>(
        done as never,
        done.bundle.releaseManifest.projections.find(({ familyId }) =>
          familyId.endsWith(`.${name}`),
        )!.familyId as never,
      );
    return {
      root: done.releaseRoot,
      roleReads: says('query-catalog').roleReads,
      policy: says('policy-references'),
      acts: (says('operation-catalog').operations as Row[]).map((one) => [
        one.operationId,
        one.permission,
        one.confirmation,
        one.lifecycle,
        one.audit,
      ]),
    };
  };
  const design = helpedDesign(kiteDesign());
  const all = without(design, PARTS.care, PARTS.maker, PARTS.gale, PARTS.dry);
  assert.deepEqual(stillNamed(all), []);
  const [before, meanwhile, after] = [of(design), of(all), of(back(all))];
  assert.deepEqual({ ...meanwhile, root: null }, { ...before, root: null });
  assert.deepEqual(after, before);
});

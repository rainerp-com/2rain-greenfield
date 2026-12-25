/**
 * MADE-PLAN-1: the declaration "the plan for made parts makes these", its
 * refusals, its sentences, and the form and the drafter.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  itemFlowsOf,
  madePlanOf,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { readMadePlan } from '../../packages/postgres-provider/src/made-plan-read.js';
import * as customization from '../../packages/customization/src/index.js';
import { madePlanSentences } from '../../packages/customization/src/apply/declare-made-plan.js';
import { madePlanKind } from '../../packages/customization/src/change-kinds/index.js';
import { BUILD_CASES, dueDraftProblem } from '../agent/build-eval-cases.js';
import { BUYING, withBuying } from '../helpers/buying-orders.js';
import {
  DUE,
  LIST,
  NEEDED_ON,
  PLANNING,
  PLANNING_DAYS,
  SALE,
  withoutPlan,
} from '../helpers/made-plan.js';
import {
  changed,
  entity,
  field,
  JOB,
  ns,
  ORDER,
  relation,
  type Json,
} from '../helpers/part-for-record-designs.js';

const plain = withoutPlan();
const planned = changed(plain, PLANNING_DAYS);
const listOf = (authored: Json) =>
  (authored.surfaces as Json[]).find((s) =>
    String(s.surfaceId).endsWith(':surface.item_buying_list'),
  )!.list as Json;
const refused = (
  authored: Json,
  patch: Json,
  expected = 'CUSTOMIZE_MADE_PLAN_INVALID',
): string => {
  const applied = customization.applyCustomizationPatches(
    authored,
    [customization.CustomizationPatchSchema.parse(patch)],
    undefined,
    true,
  ) as unknown as { status: string; code: string; message: string };
  assert.equal(applied.status, 'refused');
  assert.equal(applied.code, expected);
  return applied.message;
};

test('one key on the Buying worklist, and nothing without it', () => {
  assert.equal(madePlanOf(plain), null);
  const plan = madePlanOf(normalizeApplicationPackage(planned))!;
  assert.equal(plan.flow.direction, 'demand');
  assert.deepEqual(listOf(planned).madePlan, {
    figure: itemFlowsOf(plain).find((f) => f.recordQueryId.includes(JOB))!
      .figureId,
    makes: PLANNING.makes,
    quantity: PLANNING.quantity,
    name: field(`${JOB}_name`),
    due: DUE,
    place: relation(`${JOB}_location`),
    partsList: relation(`${JOB}_list`),
    lineNumber: field(`${JOB}_lines_line_number`),
    description: field(`${JOB}_lines_description`),
    draft: `${ns}state.${JOB}_draft`,
    neededOn: NEEDED_ON,
  });
  // Nothing else moves, and it goes away without a trace.
  const { madePlan, ...rest } = listOf(planned);
  assert.ok(madePlan);
  assert.deepEqual(rest, listOf(plain));
  assert.deepEqual(
    changed(planned, {
      kind: PLANNING.kind,
      entity: PLANNING.entity,
      planning: 'no',
    }),
    plain,
  );
});

test('what it refuses, each in words', () => {
  assert.match(
    refused(withBuying(), PLANNING),
    /First make a parts list that links to the item it makes/u,
  );
  assert.match(
    refused(
      changed(plain, {
        kind: BUYING.kind,
        entity: BUYING.entity,
        ordering: 'no',
      }),
      PLANNING,
    ),
    /First choose which orders the Buying worklist makes/u,
  );
  assert.match(
    refused(plain, { ...PLANNING, entity: entity(ORDER) }),
    /whose lines count as promised/u,
  );
  assert.match(
    refused(plain, { ...PLANNING, makes: relation(`${JOB}_location`) }),
    /to the item it makes/u,
  );
  assert.match(
    refused(plain, { ...PLANNING, quantity: DUE }),
    /says how many/u,
  );
  assert.match(refused(plain, { ...PLANNING, due: NEEDED_ON }), /to be ready/u);
  assert.match(
    refused(plain, { ...PLANNING, neededOn: DUE }),
    /for when they are needed/u,
  );
  assert.match(
    refused(plain, { ...PLANNING, planning: 'no' }),
    /nothing to take off/u,
  );
  assert.match(refused(planned, PLANNING_DAYS), /in this way already/u);
  // A second kind would not see what the first one makes.
  const both = [
    {
      kind: 'addLink',
      entity: entity(SALE),
      label: 'Makes',
      target: entity('item'),
    },
    {
      kind: 'addField',
      entity: entity(SALE),
      field: { label: 'How many', type: 'decimal', scale: 2 },
    },
  ].reduce<Json>((release, patch) => changed(release, patch), planned);
  assert.match(
    refused(both, {
      ...PLANNING,
      entity: entity(SALE),
      makes: relation(`${SALE}_makes`),
      quantity: field(`${SALE}_how_many`),
    }),
    /The plan makes Jobs already\. Take that off first/u,
  );
  // The orders it drafts cannot go from under it.
  assert.match(
    refused(
      planned,
      { kind: BUYING.kind, entity: BUYING.entity, ordering: 'no' },
      'CUSTOMIZE_BUYING_ORDERS_INVALID',
    ),
    /Take that plan off first/u,
  );
});

test('the approver reads what it does, and that it adds no permission', () => {
  const said = madePlanSentences(plain, planned);
  assert.equal(said.length, 4);
  assert.match(said[0]!, /“Jobs”, “Client orders” and on open sales orders/u);
  assert.match(said[1]!, /nothing is started, sent, received or posted/u);
  assert.match(said[2]!, /is “Needed on”; the latest day/u);
  assert.match(
    madePlanSentences(plain, changed(plain, PLANNING))[2]!,
    /says no latest day/u,
  );
  assert.match(said[3]!, /No permission is added/u);
  assert.deepEqual(madePlanSentences(planned, planned), []);
  assert.match(madePlanSentences(planned, plain)[0]!, /no longer has/u);
  for (const key of ['permissions', 'operations'])
    assert.deepEqual(planned[key], plain[key]);
});

test('the form and the drafter propose the same change', async () => {
  const definition = normalizeApplicationPackage(plain);
  const targets = customization.customizationTargets(
    definition as unknown as Parameters<
      typeof customization.customizationTargets
    >[0],
  );
  const offers = customization.changeKindOffers(madePlanKind, targets);
  assert.deepEqual(
    offers.map((o) => (o as { label: string }).label),
    ['Jobs'],
  );
  const { kind, entity: type, ...choices } = PLANNING_DAYS;
  assert.ok(kind && type && LIST);
  const input = customization.changeKindFormInput(
    madePlanKind,
    offers[0],
    choices,
  );
  assert.deepEqual(input, PLANNING_DAYS);
  const [built] = customization.changeKindMembers(madePlanKind, input, targets);
  const scored = BUILD_CASES.find((c) => c.id === 'MP01')!;
  let step = 0;
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareMadePlan'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const model: customization.DraftingModel = {
    modelId: 'scripted',
    next() {
      const answer = answers[step++];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer ? [{ id: `c${String(step)}`, ...answer }] : [],
      });
    },
  };
  const result = await customization.draftPatchFromRequest(
    model,
    scored.request,
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
  assert.ok(scored.expect.outcome === 'madePlan');
  assert.equal(dueDraftProblem(scored.expect, result.patch), null);
});

test('which stages count is what the design names, whatever the lifecycle looks like', () => {
  // A stage nobody gave a meaning between Draft and Open, one with a meaning,
  // a shortcut past both and a way back.
  const stages = changed(planned, {
    kind: 'extendLifecycle',
    entity: entity(JOB),
    states: [{ label: 'Checked' }, { label: 'Waiting', role: 'inProgress' }],
    transitions: [
      { label: 'Check', from: 'Draft', to: 'Checked' },
      { label: 'Park', from: 'Checked', to: 'Waiting' },
      { label: 'Go on', from: 'Waiting', to: 'Open' },
      { label: 'Start', from: 'Checked', to: 'Open' },
      { label: 'Send back', from: 'Open', to: 'Checked' },
    ],
  });
  const plan = madePlanOf(normalizeApplicationPackage(stages))!;
  assert.equal(plan.draft, `${ns}state.${JOB}_draft`);
  // Customize names a stage it adds as one whose lines count; the owner can
  // take it off that list, and then nothing counts there.
  assert.deepEqual(
    [...plan.flow.states].sort(),
    ['checked', 'open', 'waiting'].map((s) => `${ns}state.${JOB}_${s}`),
  );
  const open = changed(stages, {
    kind: 'declareItemFlow',
    schemaVersion: 'v6',
    label: 'Jobs',
    direction: 'demand',
    recordType: entity(JOB),
    lines: relation(`${JOB}_lines_parent`),
    item: relation(`${JOB}_lines_product`),
    quantity: field(`${JOB}_lines_needed`),
    settled: { kind: 'lineStock' },
    states: [`${ns}state.${JOB}_open`],
  });
  const narrowed = madePlanOf(normalizeApplicationPackage(open))!;
  assert.deepEqual(narrowed.flow.states, [`${ns}state.${JOB}_open`]);
  assert.equal(narrowed.draft, `${ns}state.${JOB}_draft`);
});

test('who sees only their own parts lists, or orders, gets no plan', async () => {
  const design = planned as {
    relations: {
      relationId: string;
      sourceEntity: { targetId: string };
      targetEntity: { targetId: string };
    }[];
  };
  const plan = madePlanOf(planned)!;
  const asked = async (own: string | null) =>
    readMadePlan(
      {
        connect: () => Promise.reject(new Error('it reads the plan')),
      } as never,
      {
        previewEligibility: () => Promise.resolve('eligible'),
        previewOwnRecordsOnly: (_: unknown, queryId: string) =>
          Promise.resolve(own !== null && queryId.includes(own)),
      } as never,
      {
        tenantId: '00000000-0000-4000-8000-000000000001',
        environmentId: '00000000-0000-4000-8000-000000000002',
        projections: {
          surface: { payload: planned },
          operation: { payload: planned },
        },
      } as never,
      {
        relations: design.relations.map((r) => ({
          relationId: r.relationId,
          sourceEntityId: r.sourceEntity.targetId,
          targetEntityId: r.targetEntity.targetId,
        })),
      } as never,
      {
        flow: plan.flow,
        entityId: entity(JOB),
        lineEntityId: entity(`${JOB}_lines`),
      } as never,
      '00000000-0000-4000-8000-000000000003',
      new Map(),
    );
  for (const own of [LIST, SALE, JOB])
    assert.equal(await asked(own), 'withheld', `${own}: a plan of a part`);
  await assert.rejects(asked(null));
});

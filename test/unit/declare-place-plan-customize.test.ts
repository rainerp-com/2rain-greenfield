/**
 * ROUTES-3A: the work plan at a place and what fits are said, changed and taken
 * off in Customize; the form and the scripted assistant propose the same
 * member; and whatever else changes in the design, no plan is left that cannot
 * stand. Two trades and one made-up type.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import {
  bindPlacePlans,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  loadLimitsKind,
  placePlanKind,
} from '../../packages/customization/src/change-kinds/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { moveConditionLines } from '../../packages/customization/src/guard-move.js';
import { placePlanSentences } from '../../packages/customization/src/place-plan-words.js';
import {
  at,
  HAULAGE,
  leaveRule,
  MADE_UP,
  names,
  placed,
  placeDesign,
  placePlan,
  placeTypes,
  TRADES,
  whatFits,
} from '../helpers/place-plan-fixture.js';

type Json = Record<string, unknown>;
type Request = Parameters<customization.DraftingModel['next']>[0];
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Json;
const made = new Map(
  TRADES.map((trade) => [trade, placed(base, placeTypes(trade))]),
);
const member = (one: unknown) => {
  const parsed = customization.parseCustomizationPatch(one);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed).slice(0, 600));
  return (parsed as { patch: unknown }).patch;
};
/** What one more change on a design is answered with. */
const after = (design: Json, one: unknown) =>
  customization.applyCustomizationPatches(design, [member(one)] as never) as {
    status: string;
    code?: string;
    message?: string;
    authored?: Json;
  };
const refused = (design: Json, one: unknown, says: RegExp, code?: string) => {
  const answer = after(design, one);
  assert.equal(answer.status, 'refused', JSON.stringify(one));
  assert.match(answer.message!, says);
  if (code) assert.equal(answer.code, code);
};
const n = names(HAULAGE);
const types = made.get(HAULAGE)!;
const whole = placed(types, [placePlan(HAULAGE), ...whatFits(HAULAGE)]);

test('each trade says it in its own words, and the engine offers its list', () => {
  for (const trade of TRADES) {
    const design = placed(base, placeDesign(trade));
    const [plan] = bindPlacePlans(design);
    assert.equal(plan!.label, trade.stop);
    assert.equal(plan!.tripLabel, trade.trip);
    const { sources, figuresOf, problems } = engineCatalogue(design);
    assert.deepEqual(problems, []);
    assert.equal(
      sources.get(names(trade).source)!.label,
      `${trade.stop}: order and times`,
    );
    assert.equal(figuresOf.get(names(trade).tripType)!.length >= 2, true);
    // What nothing is carried by has no column for it.
    assert.equal(
      sources
        .get(names(trade).source)!
        .columns.some(({ columnId }) => columnId.endsWith('on_board')),
      trade.carriers !== undefined,
    );
  }
});

test('a plan is changed, keeps what fits, and is taken off with it', () => {
  const faster = after(whole, placePlan(HAULAGE, { speed: '60' }));
  assert.equal(faster.status, 'applied', faster.message);
  const [plan] = bindPlacePlans(faster.authored);
  assert.deepEqual([plan!.speed, plan!.limits.length], [60, 4]);
  assert.deepEqual(
    placePlanSentences(whole, faster.authored).map((one) => one.includes('60')),
    [true, false],
  );
  const off = after(whole, {
    kind: 'declarePlacePlan',
    entity: n.stopType,
    trip: n.tripLink,
    remove: 'yes',
  });
  // Exactly the design from before.
  assert.deepEqual(off.authored, types);
  assert.match(
    placePlanSentences(whole, types).join(),
    /no longer worked out/u,
  );
});

test('what counts when a whole day is planned is said, changed and taken off', () => {
  const day = placed(types, [
    {
      kind: 'addField',
      entity: n.stopType,
      field: { label: 'Rush', type: 'number' },
    },
  ]);
  const plain = placed(day, [placePlan(HAULAGE)]);
  const said = after(
    plain,
    placePlan(HAULAGE, {
      urgent: n.stop('Rush'),
      keep: n.stop('Up front'),
      tripCosts: '30',
      waitCosts: '0.5',
      unevenCosts: '2',
    }),
  );
  assert.equal(said.status, 'applied', said.message);
  assert.deepEqual(bindPlacePlans(said.authored)[0]!.day, {
    urgentFieldId: n.stop('Rush'),
    keepFieldId: n.stop('Up front'),
    tripCosts: 30,
    waitCosts: '0.5',
    unevenCosts: '2',
  });
  const words = placePlanSentences(plain, said.authored).join(' ');
  for (const one of [
    /the higher “Rush” goes first/u,
    /yes in “Up front” stays where it is/u,
    /one Runs less is worth 30 minutes/u,
    /waiting counts as 0\.5 of driving/u,
    /longer than the shortest counts as 2 of driving/u,
    /It plans nothing by itself/u,
  ])
    assert.match(words, one);
  // Said again without them, it is the design from before.
  assert.deepEqual(after(said.authored!, placePlan(HAULAGE)).authored, plain);
  for (const [more, says] of [
    [{ urgent: n.stop('Name') }, /whole number that says how urgent/u],
    [{ urgent: n.stop('Turn') }, /numbers of their own/u],
    [{ keep: n.stop('Rush') }, /the yes\/no that says it stays/u],
    [{ tripCosts: '1441' }, /1440 minutes at most/u],
  ] as const)
    refused(
      plain,
      placePlan(HAULAGE, more),
      says,
      'CUSTOMIZE_PLACE_PLAN_INVALID',
    );
});

test('what a plan cannot be made of is refused in words', () => {
  const plan = (more: Json) => placePlan(HAULAGE, more);
  const code = 'CUSTOMIZE_PLACE_PLAN_INVALID';
  for (const [more, says] of [
    [
      { order: n.stop('Name') },
      /the whole number that gives the order of Drops/u,
    ],
    [{ place: n.stop('Name') }, /Choose an address of it/u],
    [{ from: n.stop('Shuts') }, /two dates of their own/u],
    [{ until: n.stop('Takes') }, /the date with a time until which/u],
    [{ back: n.trip('Leaves') }, /two dates/u],
    [{ start: n.stop('Where') }, /the address it starts from of Runs/u],
    [{ leftOut: ['northstar.app:state.custom_runs_out'] }, /stages of Drops/u],
    [{ minutes: n.stop('Turn') }, /two numbers/u],
    [{ speed: '201' }, /200 km an hour at most/u],
    [
      { trip: at('relation', 'drops_thing') },
      /when it may leave|date with a time it may leave/u,
    ],
    [{ speed: undefined }, /type a speed/u],
    [{ entity: 'northstar.app:entity.item' }, /a record type you built/u],
  ] as const)
    refused(types, plan(more as Json), says, code);
  refused(whole, plan({}), /exactly like that already/u, code);
});

test('what fits is said in order, one thing at a time', () => {
  const [does, front, rear, first] = whatFits(HAULAGE) as [
    Json,
    Json,
    Json,
    Json,
  ];
  const code = 'CUSTOMIZE_LOAD_LIMITS_INVALID';
  const planned = placed(types, [placePlan(HAULAGE)]);
  refused(types, does, /Say first how the work is gone to/u, code);
  refused(planned, front, /which choice of Drops brings/u, code);
  refused(placed(planned, [does]), first, /say those first/u, code);
  refused(
    planned,
    { ...does, collects: does.brings },
    /one meaning at most/u,
    code,
  );
  const two = placed(planned, [does, front, rear]);
  // Both for "all the rest": nobody could tell where something stands.
  refused(
    two,
    { ...front, when: undefined },
    /leave it out for one of them at most/u,
    code,
  );
  refused(
    two,
    { ...first, amount: [n.stop('Name')] },
    /a number of Drops/u,
    code,
  );
  refused(two, { ...first, over: [n.tripLink] }, /say those first/u, code);
  refused(whole, first, /exactly that already/u, code);
  refused(
    whole,
    { ...rear, remove: 'yes' },
    /Change or take off that limit first/u,
    code,
  );
  refused(
    whole,
    { ...does, remove: 'yes' },
    /Take off first what a load stands on/u,
    code,
  );
  // One limit is changed in its place, and taken off again.
  const warns = after(whole, {
    ...first,
    limit: 'on the LORRY',
    passing: 'warn',
  });
  assert.deepEqual(
    bindPlacePlans(warns.authored)
      .map(({ limits }) =>
        limits.map(({ label, passing }) => `${label} ${passing}`),
      )[0]!
      .slice(0, 2),
    ['on the LORRY warn', 'On the Trailer refuse'],
  );
  const none = whatFits(HAULAGE)
    .slice(3)
    .reduce<Json>(
      (design, { entity, say, limit, kind }) =>
        after(design, { kind, entity, say, limit, remove: 'yes' }).authored!,
      whole,
    );
  assert.deepEqual(bindPlacePlans(none)[0]!.limits, []);
});

test('no other change leaves a plan that cannot stand', () => {
  const waits = placed(whole, [leaveRule(HAULAGE)]);
  refused(
    waits,
    {
      kind: 'declarePlacePlan',
      entity: n.stopType,
      trip: n.tripLink,
      remove: 'yes',
    },
    /An action waits until the plan of “Drops” holds/u,
  );
  // A trip of another type has no such plan to wait for.
  refused(
    waits,
    { ...leaveRule(HAULAGE), entity: n.stopType, action: 'Mark Called off' },
    /No work plan at a place goes by Drops/u,
  );
  // And the approver reads what the rule does.
  assert.match(
    moveConditionLines(whole as never, waits as never).join(' '),
    /“?Set off”? on Runs is refused while the order and times of its “Drops” do not hold, or something they rest on is not filled in\./u,
  );
});

test('the form and the scripted assistant propose the same member', async () => {
  const same = async (
    kind: typeof placePlanKind | typeof loadLimitsKind,
    design: Json,
    wanted: Json,
    fits: (offer: Json) => boolean,
    form: Record<string, string>,
  ) => {
    const targets = customization.customizationTargets(
      normalizeApplicationPackage(structuredClone(design) as never) as never,
    );
    const offer = customization
      .changeKindOffers(kind, targets)
      .find((one) => fits(one as Json));
    assert.ok(offer, 'Customize offers it');
    const said = customization.changeKindFormInput(kind, offer, form);
    // A form also sends the lists nobody ticked, as empty ones.
    const input = Object.fromEntries(
      Object.entries(said).filter(
        ([, value]) => !Array.isArray(value) || value.length > 0,
      ),
    );
    assert.deepEqual(input, JSON.parse(JSON.stringify(wanted)));
    const seen: Request[] = [];
    const answers = [
      {
        name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
        input: { kinds: [kind.kind] },
      },
      { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const drafted = await customization.draftPatchFromRequest(
      {
        modelId: 'scripted',
        next(request) {
          seen.push(request);
          const answer = answers[seen.length - 1];
          return Promise.resolve({
            text: '',
            toolCalls: answer
              ? [{ id: `c${String(seen.length)}`, ...answer }]
              : [],
          });
        },
      },
      'Say how the drops are gone to',
      targets,
      { maximumRepairs: 0 },
    );
    assert.ok(
      'status' in drafted && drafted.status === 'parsed',
      JSON.stringify(drafted).slice(0, 500),
    );
    assert.deepEqual(drafted.patch, member(wanted));
  };
  const plan = placePlan(HAULAGE) as Json;
  await same(placePlanKind, types, plan, (offer) => offer.trip === n.tripLink, {
    ...Object.fromEntries(
      Object.entries(plan).flatMap(([key, value]) =>
        typeof value === 'string' && !['kind', 'entity', 'trip'].includes(key)
          ? [[key, value]]
          : [],
      ),
    ),
    [`leftOut:${n.gone}`]: 'yes',
  });
  // What counts for a whole day, by the same form.
  const counted = {
    ...plan,
    keep: n.stop('Up front'),
    tripCosts: '30',
    waitCosts: '0.5',
  };
  await same(
    placePlanKind,
    types,
    counted,
    (offer) => offer.trip === n.tripLink,
    {
      ...Object.fromEntries(
        Object.entries(counted).flatMap(([key, value]) =>
          typeof value === 'string' && !['kind', 'entity', 'trip'].includes(key)
            ? [[key, value]]
            : [],
        ),
      ),
      [`leftOut:${n.gone}`]: 'yes',
    },
  );
  const limits = whatFits(HAULAGE);
  const pulled = limits.find(({ limit }) => limit === 'Pulled') as Json & {
    amount: string[];
    over: string[];
    counts: string[];
    most: string[];
  };
  const without = placed(types, [placePlan(HAULAGE), ...limits.slice(0, 5)]);
  await same(
    loadLimitsKind,
    without,
    pulled,
    (offer) => offer.say === 'limit' && offer.limit === undefined,
    {
      limit: 'Pulled',
      'amount:1': pulled.amount[0]!,
      'amount:2': pulled.amount[1]!,
      [`over:${pulled.over[0]!}`]: 'yes',
      [`counts:${pulled.counts[0]!}`]: 'yes',
      'most:1': pulled.most[0]!,
    },
  );
});

test('a total that cannot be added up here is not offered', () => {
  const design = made.get(MADE_UP)!;
  const zorbs = names(MADE_UP);
  const offers = customization.customizationTargets(
    placed(design, [
      placePlan(MADE_UP),
      ...whatFits(MADE_UP).slice(0, 2),
    ]) as never,
  ).loadLimitsOffers!;
  const { amounts } = offers.find(({ say }) => say === 'limit')!;
  assert.ok(amounts!.some(({ value }) => value === zorbs.stop('Heft in all')));
});

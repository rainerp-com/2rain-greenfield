/**
 * SHOP-PLAN-3: the work plan with what most companies do not need: waiting for
 * several, for time to pass, and a place to stand. For two trades: what the
 * change adds and refuses; that the form, the assistant's draft and the
 * approver's text say the same; that one choice shows nothing of the others.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  workPlanForm,
  workPlanSubmission,
} from '../../apps/web/src/work-plan-form.js';
import { workPlanBody } from '../../apps/web/src/work-plan.js';
import {
  normalizeApplicationPackage,
  timelineReader,
  WORK_PLAN_WAITS_SURFACE_READER,
  type WorkPlanLine,
  type WorkPlanPage,
} from '../../packages/canonical-model/src/index.js';
import {
  draftWorkPlan,
  parseCustomizationPatch,
  renderReleaseDiff,
  workPlanChoices,
  workPlanOffers,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { timelineBindingsProblem } from '../../packages/postgres-provider/src/timeline-admission.js';
import {
  BAKED,
  field,
  link,
  PAINTED,
  severalWaits,
  waitingChain,
} from '../helpers/waiting-shop.js';
import { applied, id, planInput, type Row } from '../helpers/work-plan-shop.js';

const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const rows = (d: Row, key: string) => d[key] as Row[];
const shops = [PAINTED, BAKED].map((trade) => {
  const chain = waitingChain(base, trade);
  const before = applied(base, chain);
  const offers = workPlanOffers(before);
  const draft = (more: Row = {}) =>
    draftWorkPlan(offers, { ...planInput(trade.shop), ...more } as never);
  const live = (more: Row = {}) => {
    const revision = draft(more);
    return {
      revision,
      authored: applied(base, [
        ...chain,
        revision as unknown as CustomizationPatch,
      ]),
    };
  };
  return { trade, chain, before, offers, draft, live };
});
const [shop] = shops as [(typeof shops)[0]];
const said = (from: Row, to: Row) =>
  renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(from) as never,
    to: normalizeApplicationPackage(to) as never,
    storage: [],
  }).text;
/** Pressed as a person does: every box of the form, with these changed. */
function filledIn(html: string, more: Readonly<Record<string, string>>) {
  const form: Record<string, string> = {};
  for (const [, name, value] of html.matchAll(
    /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
  ))
    form[name!] = value!;
  for (const [, name, options] of html.matchAll(
    /<select name="([^"]+)">(.*?)<\/select>/gsu,
  ))
    form[name!] = /value="([^"]*)" selected/u.exec(options!)?.[1] ?? '';
  form.label = /name="label"[^>]*value="([^"]*)"/u.exec(html)![1]!;
  return { ...form, lifecycle: 'active', ...more };
}

test('two trades name several ways to wait; the plan adds no right and no action', () => {
  for (const { trade, before, live } of shops) {
    const { revision, authored } = live(severalWaits(trade));
    for (const key of [
      'entities',
      'fields',
      'relations',
      'permissions',
      'operations',
    ])
      assert.deepEqual(rows(authored, key), rows(before, key), key);
    assert.equal(timelineReader(revision.body), WORK_PLAN_WAITS_SURFACE_READER);
    const manifest = {
      surfaces: rows(authored, 'surfaces')
        .filter((s) => s.surfaceId === revision.surfaceId)
        .map((s) => ({
          ...s,
          lifecycle: 'retired',
          dataSourceQueryId: revision.body.listQuery.queryId,
        })),
    };
    assert.equal(
      timelineBindingsProblem(manifest, WORK_PLAN_WAITS_SURFACE_READER, {}),
      null,
    );
    assert.match(
      String(
        timelineBindingsProblem(
          manifest,
          WORK_PLAN_WAITS_SURFACE_READER - 1,
          {},
        ),
      ),
      /reader floor/u,
    );
    assert.equal(parseCustomizationPatch(revision).status, 'parsed');
  }
});

test('each choice is made, read by the approver and taken off in the form', () => {
  const said1 =
    /A Job waits for every Job that its list “Pieces” names in “Piece”, and starts after the last of them/u;
  const said2 =
    /A Job waits for every Job that names it in “Goes into”.*A quote that names agreed work there does not hold it/u;
  for (const [name, value, sentence, others] of [
    ['afterRowsRelationId', link(PAINTED.shop, 'lines_piece'), said1, said2],
    ['intoRelationId', link(PAINTED.shop, 'goes_into'), said2, said1],
    [
      'passHoursFieldId',
      field(PAINTED.shop, 'hours_after_it'),
      /What follows a Job starts only when the hours in “Hours after it” have passed after its end\. They are hours of the clock: nights and days off count.*shares a Station, shows the time of day/su,
      /waits for every Job|Next within/u,
    ],
    [
      'standsHow',
      'also',
      /After its end a Job stays at its Station for the hours in “Hours it stands”, on one place of the Station\..*round the clock: nights, closed days and days off end nothing/su,
      /waits for every Job|What follows a Job/u,
    ],
  ] as const) {
    const more =
      name === 'standsHow'
        ? { standsHoursFieldId: field(PAINTED.shop, 'hours_it_stands') }
        : {};
    const plain = shop.live();
    assert.doesNotMatch(
      JSON.stringify(plain.revision),
      /afterRows|intoRelation|passing|stands/u,
    );
    const [offer] = workPlanOffers(plain.authored);
    const form = workPlanForm(offer!);
    // It stands folded, under its own heading, with nothing chosen.
    const folded =
      /<details><summary>More: waiting and places<\/summary>(.*)<\/details>/su.exec(
        form,
      )![1]!;
    assert.match(folded, new RegExp(`<select name="${name}">`, 'u'));
    assert.doesNotMatch(folded, / selected/u);
    const pressed = draftWorkPlan(
      [offer!],
      workPlanSubmission([offer!], filledIn(form, { [name]: value, ...more })),
    );
    // The assistant's draft, which names only what changes, ends the same.
    assert.deepEqual(
      draftWorkPlan([offer!], {
        kind: 'addWorkPlan',
        label: 'Job plan',
        surface: plain.revision.surfaceId,
        [name]: value,
        ...more,
      }).body,
      pressed.body,
    );
    const chain = [
      ...shop.chain,
      plain.revision as unknown as CustomizationPatch,
      pressed as unknown as CustomizationPatch,
    ];
    const after = applied(base, chain);
    const text = said(plain.authored, after);
    assert.match(text, sentence);
    assert.doesNotMatch(text, others);
    const [now] = workPlanOffers(after);
    assert.equal(
      workPlanChoices(now!.plan!.body)[name],
      value,
      'the form shows what was chosen',
    );
    const off = draftWorkPlan(
      [now!],
      workPlanSubmission([now!], filledIn(workPlanForm(now!), { [name]: '' })),
    );
    assert.deepEqual(off.body, plain.revision.body);
  }
});

test('a place for afterwards only is chosen in the form, for both trades', () => {
  for (const { trade, chain, live, before } of shops) {
    const plain = live();
    const [offer] = workPlanOffers(plain.authored);
    const second = trade.links[0]!;
    const work = trade.shop.work;
    const pressed = draftWorkPlan(
      [offer!],
      workPlanSubmission(
        [offer!],
        filledIn(workPlanForm(offer!), {
          'also0:relationId': link(trade.shop, second.toLowerCase()),
          'also0:anyOf': id('field', `${second.toLowerCase()}_clean`),
          'also0:standsHow': 'only',
          'also0:standsHoursFieldId': field(trade.shop, 'hours_it_stands'),
          'also0:standsPlacesFieldId': field(trade.shop, 'places_it_takes'),
        }),
      ),
    );
    assert.equal(timelineReader(pressed.body), WORK_PLAN_WAITS_SURFACE_READER);
    const after = applied(base, [
      ...chain,
      plain.revision as unknown as CustomizationPatch,
      pressed as unknown as CustomizationPatch,
    ]);
    assert.deepEqual(rows(after, 'permissions'), rows(before, 'permissions'));
    assert.match(
      said(plain.authored, after),
      new RegExp(
        `After its end a ${work} stands at the ${second} in “${second}” for the hours in “Hours it stands”, on as many places of the ${second} as “Places it takes” says \\(empty: one\\)\\. It is not needed there before\\. Where nobody chose one, the plan chooses a ${second} whose “Clean” is yes`,
        'u',
      ),
    );
    assert.match(
      said(plain.authored, after),
      /Work that goes on the next day does not hold its place by night against what only stands there: the plan can put both in one place then\./u,
    );
    const [now] = workPlanOffers(after);
    const kept = draftWorkPlan(
      [now!],
      workPlanSubmission([now!], filledIn(workPlanForm(now!), {})),
    );
    assert.deepEqual(kept.body, pressed.body, 'the form shows it as it is');
    const off = draftWorkPlan(
      [now!],
      workPlanSubmission(
        [now!],
        filledIn(workPlanForm(now!), { 'also0:relationId': '' }),
      ),
    );
    assert.deepEqual(off.body, plain.revision.body);
  }
});

test('each refusal names what to choose', () => {
  const into = link(PAINTED.shop, 'goes_into');
  assert.throws(
    () =>
      shop.draft({
        intoRelationId: planInput(PAINTED.shop).afterRelationId,
      }),
    /Choose another link for what it goes into/u,
  );
  assert.throws(
    () => shop.draft({ intoRelationId: into, withRelationId: into }),
    /Choose another link for what it goes into/u,
  );
  assert.throws(
    () => shop.draft({ afterRowsRelationId: into }),
    /Choose a listed field for the list of what it waits for/u,
  );
  const within = { passWithinFieldId: field(PAINTED.shop, 'next_within') };
  assert.throws(
    () => shop.draft(within),
    /Choose the hours that must pass after it first/u,
  );
  assert.throws(
    () => shop.draft({ passHoursFieldId: field(PAINTED.shop, 'due') }),
    /Choose a listed field for the hours that must pass after it/u,
  );
  const both = shop.draft({
    ...within,
    passHoursFieldId: field(PAINTED.shop, 'hours_after_it'),
    passSinceFieldId: field(PAINTED.shop, 'dry_from'),
  });
  assert.deepEqual((both.body.sources[0] as { passing?: unknown }).passing, {
    hoursFieldId: field(PAINTED.shop, 'hours_after_it'),
    withinFieldId: field(PAINTED.shop, 'next_within'),
    sinceFieldId: field(PAINTED.shop, 'dry_from'),
  });
  // How long, and what a place for afterwards only is not asked.
  const only = { standsHow: 'only' as const };
  const place = {
    relationId: link(PAINTED.shop, 'rack'),
    standsHoursFieldId: field(PAINTED.shop, 'hours_it_stands'),
    ...only,
  };
  assert.throws(
    () => shop.draft({ standsHow: 'also' }),
    /Choose how long the work stands at “Station”/u,
  );
  assert.throws(
    () => shop.draft({ ...only, standsHoursFieldId: place.standsHoursFieldId }),
    /The machine or person that does the work is needed for the work/u,
  );
  assert.throws(
    () =>
      shop.draft({
        also: [{ ...place, hoursFieldId: field(PAINTED.shop, 'hours_needed') }],
      }),
    /takes no hours from its start and no hours a day of its own/u,
  );
  assert.throws(
    () =>
      shop.draft({
        also: [
          { ...place, standsPlacesFieldId: field(PAINTED.shop, 'next_within') },
        ],
      }),
    /Choose a listed field for the places it takes at Rack/u,
  );
  // A type without a second link and without a list is offered neither.
  const plain = workPlanOffers(applied(base, shop.chain.slice(0, -6)))[0]!;
  assert.deepEqual(plain.lists, []);
});

const line = (more: Partial<WorkPlanLine>): WorkPlanLine => ({
  recordId: 'a',
  label: 'Frame',
  phase: 'agreed',
  resourceId: 'saw',
  start: '2026-06-12',
  end: '2026-06-12',
  remaining: 3600,
  due: null,
  spare: null,
  marks: [],
  notPlanned: null,
  after: null,
  ...more,
});
const page = (lines: readonly WorkPlanLine[]): WorkPlanPage => ({
  today: '2026-06-08',
  days: [],
  rows: [],
  lines,
  quotedLeftOut: false,
  fullHours: false,
  clocked: false,
  noPlan: null,
  unlisted: 0,
  outside: { count: 0, more: false },
  someBookingsHidden: false,
});
const shown = (more: Partial<WorkPlanLine>) =>
  workPlanBody(page([line(more)]), { resource: 'Station' }, (r) => '/?r=' + r);

test('the page names the one that decided, how many, and other work without a number', () => {
  const after = { recordId: 'r', label: 'Rail', end: '2026-06-11' };
  const html = shown({ after, waits: { count: 3, other: true } });
  assert.match(
    html,
    /<a href="\/\?r=r">Rail<\/a> \(ends 2026-06-11\)<p>The last of 3 it waits for, and other work<\/p>/u,
  );
  // One of them alone is said as ever, and nothing where there is none.
  assert.doesNotMatch(
    shown({ after, waits: { count: 1, other: false } }),
    /it waits for|other work/u,
  );
  assert.equal(shown({ waits: { count: 0, other: false } }), shown({}));
  assert.match(
    shown({
      after: { recordId: null, label: null, end: null },
      waits: { count: 0, other: true },
    }),
    /<td data-label="Waits for">Other work<\/td>/u,
  );
  assert.match(
    shown({
      quotes: { work: [{ recordId: 'q', label: 'Cover' }], other: true },
    }),
    /<a href="\/\?r=q">Cover<\/a>, other work: not agreed yet, so it does not hold this work/u,
  );
  assert.match(
    workPlanBody(
      { ...page([]), noPlan: 'tooManyLinks' },
      { resource: 'Station' },
      String,
    ),
    /No plan can be shown\. Open work waits for other work in more than 20,000 places/u,
  );
});

test('the page says which time must pass, until when, and what starts too late', () => {
  const passes = {
    seconds: 57600,
    until: { day: '2026-06-10', at: '07:00' },
  };
  const after = { recordId: 'r', label: 'Coat', end: '2026-06-09', passes };
  assert.match(
    shown({ after }),
    /Coat<\/a> \(ends 2026-06-09\)<p>Then 16 h must pass, until Wed 2026-06-10 07:00<\/p>/u,
  );
  assert.match(
    shown({
      after: {
        ...after,
        end: null,
        passes: { ...passes, done: { day: '2026-06-09', at: '15:00' } },
      },
    }),
    /<p>Done Tue 2026-06-09 15:00, then 16 h must pass, until Wed 2026-06-10 07:00<\/p>/u,
  );
  assert.match(
    shown({ after: { ...after, passes: { ...passes, unsure: true } } }),
    /All its hours are used and it is not done, so nobody can tell from when 16 h must pass\. They are counted from now, until Wed/u,
  );
  assert.match(
    shown({
      tooLate: [
        { recordId: 'r', label: 'Coat', within: 172800, after: 234000 },
      ],
    }),
    /It must start within 48 h after <a href="\/\?r=r">Coat<\/a>, and starts 65 h after it/u,
  );
});

test('the page says where it stands afterwards, and what is done and still there', () => {
  const moment = (day: string, at: string) => ({ day, at });
  const rack = {
    recordId: 'rack',
    label: 'Rack 1',
    down: false,
    days: [
      {
        total: 0,
        other: 0,
        work: [],
        stands: { work: [{ recordId: 'a', label: 'Frame' }], other: true },
      },
    ],
  };
  const html = workPlanBody(
    {
      ...page([
        line({
          marks: ['noPlaceAfter'],
          stands: {
            at: [
              {
                resourceId: 'rack',
                chosen: true,
                places: 2,
                from: moment('2026-06-08', '10:00'),
                until: moment('2026-06-09', '10:00'),
              },
            ],
            missing: true,
            waited: true,
          },
        }),
        line({
          recordId: 'b',
          start: null,
          end: null,
          notPlanned: 'tooFewPlaces',
        }),
      ]),
      days: ['2026-06-08'],
      rows: [rack],
      standing: [
        {
          recordId: 'd',
          label: 'Door',
          resourceId: 'rack',
          until: moment('2026-06-09', '10:30'),
        },
        {
          recordId: 'e',
          label: 'Gate',
          resourceId: 'rack',
          until: moment('2026-06-09', '11:30'),
          unknown: true,
        },
      ],
    },
    { resource: 'Station' },
    (r) => '/?r=' + r,
  );
  for (const part of [
    'Afterwards at Rack 1 (chosen by the plan), 2 places, until Tue 2026-06-09 10:00',
    'It starts so that a place is free for it at its end',
    'No place is free for it afterwards. It has begun or is booked',
    'It takes more places to stand afterwards than there are.',
    'Stands here: <a href="/?r=a">Frame</a>, other work',
    '<a href="/?r=d">Door</a>: Rack 1, until Tue 2026-06-09 10:30',
    '<a href="/?r=e">Gate</a>: nobody wrote down in which place it stands, so the plan counts it at Rack 1, until Tue 2026-06-09 11:30',
  ])
    assert.ok(html.includes(part), part + '\n' + html);
  assert.doesNotMatch(shown({}), /Afterwards|Stands here|still in its place/u);
});

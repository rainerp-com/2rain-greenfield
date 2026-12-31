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
  WORK_PLAN_WAITS_READER,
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
import { applied, planInput, type Row } from '../helpers/work-plan-shop.js';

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
    assert.equal(timelineReader(revision.body), WORK_PLAN_WAITS_READER);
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
      timelineBindingsProblem(manifest, WORK_PLAN_WAITS_READER, {}),
      null,
    );
    assert.match(
      String(timelineBindingsProblem(manifest, WORK_PLAN_WAITS_READER - 1, {})),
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
  ] as const) {
    const plain = shop.live();
    assert.doesNotMatch(
      JSON.stringify(plain.revision),
      /afterRows|intoRelation|passing/u,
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
      workPlanSubmission([offer!], filledIn(form, { [name]: value })),
    );
    // The assistant's draft, which names only what changes, ends the same.
    assert.deepEqual(
      draftWorkPlan([offer!], {
        kind: 'addWorkPlan',
        label: 'Job plan',
        surface: plain.revision.surfaceId,
        [name]: value,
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

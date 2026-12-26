/**
 * SHOP-PLAN-2: the change `addWorkPlan` with several machines and people at
 * once, for two trades: what it adds, what it refuses, and that the form, the
 * assistant's draft and the approver's text say the same.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  workPlanForm,
  workPlanSubmission,
} from '../../apps/web/src/work-plan-form.js';
import {
  datesHeldElsewhere,
  normalizeApplicationPackage,
  timelineDigest,
  timelineReader,
  WORK_PLAN_PLACES_READER,
  WORK_PLAN_READER,
  type WorkPlanPage,
} from '../../packages/canonical-model/src/index.js';
import {
  draftWorkPlan,
  parseCustomizationPatch,
  renderReleaseDiff,
  workPlanChoices,
  workPlanOffers,
  workPlanSentences,
  type CustomizationPatch,
  type WorkPlanRevision,
} from '../../packages/customization/src/index.js';
import { timelineBindingsProblem } from '../../packages/postgres-provider/src/timeline-admission.js';
import { workPlanBody } from '../../apps/web/src/work-plan.js';
import {
  BAYS,
  FABRICATION,
  BAYS_WITH_END,
  handovers,
  pickups,
  severalChain,
  severalPlan,
} from '../helpers/several-shop.js';
import { patch } from '../helpers/line-host-fixture.js';
import { applied, id, planInput, type Row } from '../helpers/work-plan-shop.js';

const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const rows = (d: Row, key: string) => d[key] as Row[];
const trades = [FABRICATION, BAYS].map((trade) => {
  const chain = severalChain(base, trade, { clock: trade === FABRICATION });
  const before = applied(base, chain);
  const revision = severalPlan(base, chain, trade);
  const after = applied(base, [
    ...chain,
    revision as unknown as CustomizationPatch,
  ]);
  return { trade, chain, before, revision, after };
});
const [fab, bays] = trades as [(typeof trades)[0], (typeof trades)[0]];

test('two trades name several places in one change; it adds no right and no action', () => {
  for (const { before, after, revision } of trades) {
    for (const key of [
      'entities',
      'fields',
      'relations',
      'permissions',
      'operations',
    ])
      assert.deepEqual(rows(after, key), rows(before, key), key);
    assert.equal(timelineReader(revision.body), WORK_PLAN_PLACES_READER);
    const manifest = {
      surfaces: rows(after, 'surfaces')
        .filter((s) => s.surfaceId === revision.surfaceId)
        .map((s) => ({
          ...s,
          lifecycle: 'retired',
          dataSourceQueryId: revision.body.listQuery.queryId,
        })),
    };
    assert.equal(
      timelineBindingsProblem(manifest, WORK_PLAN_PLACES_READER, {}),
      null,
    );
    assert.match(
      String(
        timelineBindingsProblem(manifest, WORK_PLAN_PLACES_READER - 1, {}),
      ),
      /reader floor/u,
    );
  }
  // Without the new parts nothing of them is stored, at the reader it had.
  const plain = draftWorkPlan(
    workPlanOffers(fab.before),
    planInput(FABRICATION.shop),
  );
  assert.equal(timelineReader(plain.body), WORK_PLAN_READER);
  assert.doesNotMatch(
    JSON.stringify(plain),
    /also|anyOf|whole|clockedBy|startField/u,
  );
});

test('each refusal names what to choose', () => {
  const offers = workPlanOffers(fab.before);
  const { also, ...choices } = FABRICATION.choices as {
    also: readonly Row[];
  } & Row;
  const refused = (more: Row, words: RegExp) =>
    assert.throws(
      () =>
        draftWorkPlan(offers, {
          ...planInput(FABRICATION.shop),
          ...choices,
          also,
          ...more,
        }),
      words,
    );
  refused(
    { also: [also[0], also[0]] },
    /Choose each link once: one for the first machine or person/u,
  );
  refused(
    { withRelationId: id('relation', 'job_waits_for') },
    /Choose two different links/u,
  );
  refused(
    { also: [{ ...also[0], hoursFieldId: '' }] },
    /Choose the hours for “Welder one”: where the plan chooses who does it, the hours say on each Job/u,
  );
  refused(
    { also: [{ ...also[0], anyOf: id('option', 'bay_kind_lift') }] },
    /Choose a listed field for who can do it/u,
  );
  refused({ whole: 'nothing' }, /Choose a listed field for what is not cut/u);
  for (const own of ['due', 'not_before', 'fixed_date', 'ordered_on'])
    refused(
      { startFieldId: id('field', `job_${own}`) },
      /The planned start and end need two dates of their own/u,
    );
  refused(
    { endFieldId: id('field', 'job_planned_start') },
    /The planned start and end need two dates of their own/u,
  );
  // A date by which this record follows another is that rule's to write.
  const followed = applied(base, [
    ...bays.chain,
    ...handovers().map((one) => patch(one)),
  ]);
  const handover = structuredClone(followed);
  (rows(handover, 'recordFollowers')[0]!.date as Row).to = id(
    'field',
    'repair_planned_start',
  );
  const written = (d: Row) =>
    workPlanOffers(d)
      .find((o) => o.entityId === id('entity', 'repair'))!
      .written.map((x) => x.id);
  assert.ok(written(followed).includes(id('field', 'repair_planned_start')));
  assert.ok(!written(handover).includes(id('field', 'repair_planned_start')));
});

test('a date by which money, a booking or another rule goes is held; one that is only shown is not', () => {
  const start = id('field', 'job_planned_start');
  const end = id('field', 'job_planned_end');
  const [entity] = [id('entity', 'job')];
  const path = { kind: 'field', fieldId: end };
  // Each rule names the date where the schema of its kind has it.
  const rules: Record<string, Row> = {
    'an invoice that collects what was earned by it': {
      documentGenerations: [
        { target: { sources: [{ entityId: entity, earnedFieldId: end }] } },
      ],
    },
    'a stored amount': {
      derivedDecimals: [
        {
          expression: { kind: 'duration', from: { fieldId: start }, to: path },
        },
      ],
    },
    'the same amount as it is served': {
      operations: [
        { inputContract: { derivedFields: [{ expression: { to: path } }] } },
      ],
    },
    'a price list chosen by it': {
      catalogPricing: { lists: [{ headerDateFieldId: end }] },
    },
    'a billing rule': {
      billingPlans: [{ bindings: { agreedInterval: { endFieldId: end } } }],
    },
    'a booking that starts from it': {
      surfaces: [
        { composition: { actions: [{ inputs: [{ periodFrom: { end } }] }] } },
      ],
    },
    'a posting dated by it': {
      operations: [{ documentPosting: { roles: { effectiveAt: end } } }],
    },
    'an automation': { workflows: [{ trigger: { fieldId: end } }] },
    'a follow rule that writes it': {
      recordFollowers: [{ date: { from: 'x', to: end } }],
    },
    'a kind of rule nobody has built yet': { newKind: [{ [end]: 'by' }] },
  };
  for (const [what, rule] of Object.entries(rules))
    assert.ok(datesHeldElsewhere(rule).has(end), what);
  const shown: Row = {
    fields: [{ fieldId: end }],
    queries: [{ selections: [{ field: { targetId: end } }] }],
    // As it is served: beside the queries, not in one of them.
    groupedReports: [{ revision: { columns: [{ fieldId: end }] } }],
    surfaces: [
      {
        form: { fields: [{ fieldId: end }] },
        list: { columns: [{ field: end }], filters: [{ field: end }] },
        composition: { fields: [{ field: end }] },
        report: { groupBy: [{ fieldId: end }] },
        recordImport: { fields: [{ fieldId: end }] },
        presentation: { fields: [{ fieldId: end }] },
      },
    ],
    recordFollowers: [{ date: { from: end } }],
    documentGenerations: [{ target: { header: [{ from: end }] } }],
  };
  assert.equal(datesHeldElsewhere(shown).has(end), false);
  assert.equal(datesHeldElsewhere(fab.after).has(end), false);
  // Handed on by a rule, as far as three followers: held where the last one
  // decides something, and by nothing else.
  const [one, two, three] = [1, 2, 3].map((n) => id('field', `later_${n}`));
  const chain: Row = {
    recordFollowers: [
      { operationId: 'b', date: { from: one, to: two } },
      { operationId: 'c' },
      { operationId: 'a', date: { from: end, to: one } },
    ],
    documentGenerations: [
      { operationId: 'c', target: { header: [{ from: two, to: three }] } },
      { operationId: 'z', target: { header: [{ from: start, to: three }] } },
    ],
  };
  assert.deepEqual(
    [end, start].map((date) => datesHeldElsewhere(chain).has(date)),
    [false, false],
  );
  const fee = { derivedDecimals: [{ expression: { fieldId: three } }] };
  assert.equal(datesHeldElsewhere(chain, fee).has(end), true);
  // A button somebody presses shows them the new record before anything goes.
  assert.equal(datesHeldElsewhere(chain, fee).has(start), false);
  // The two shops, whole: the handover's day decides nothing, the pickup's a fee.
  const shop = severalChain(base, BAYS_WITH_END);
  const both = datesHeldElsewhere(
    applied(base, [
      ...shop,
      ...[...handovers(), ...pickups()].map((change) => patch(change)),
    ]),
  );
  assert.deepEqual(
    ['planned_start', 'planned_end'].map((name) =>
      both.has(id('field', 'repair_' + name)),
    ),
    [false, true],
  );
  // In Customize such a date is not offered, and a draft that names it anyway
  // is refused by its name.
  const billed = structuredClone(fab.before);
  (billed.derivedDecimals as Row[] | undefined) ??= [];
  (billed.derivedDecimals as Row[]).push({ expression: path });
  const offers = workPlanOffers(billed);
  assert.deepEqual(
    offers[0]!.written.map((d) => d.id),
    workPlanOffers(fab.before)[0]!
      .written.map((d) => d.id)
      .filter((d) => d !== end),
  );
  assert.throws(
    () =>
      draftWorkPlan(offers, {
        ...planInput(FABRICATION.shop),
        ...FABRICATION.choices,
      }),
    new RegExp(
      `not one by which an amount, an invoice, a booking or another rule goes\\. \\(${end.replaceAll('.', '\\.')}\\)`,
      'u',
    ),
  );
});

test('the form, the draft and a plan opened again say the same', () => {
  for (const { trade, before, after, revision } of trades) {
    const entity = id('entity', trade.shop.work.toLowerCase());
    const offers = workPlanOffers(before);
    const offer = offers.find((o) => o.entityId === entity)!;
    const html = workPlanForm(offer);
    // Nothing is chosen for the owner.
    assert.doesNotMatch(html, / selected>/u);
    const names = [...html.matchAll(/<select name="([^"]+)"/gu)].map(
      (m) => m[1]!,
    );
    const { stages, also, ...choices } = {
      ...planInput(trade.shop),
      ...trade.choices,
    } as unknown as Row & {
      stages: Record<string, string[]>;
      also: Record<string, string>[];
    };
    const form: Record<string, string> = {
      entity,
      source: /name="source" value="([^"]+)"/u.exec(html)![1]!,
      lifecycle: 'active',
      ...(choices as Record<string, string>),
    };
    for (const [phase, ids] of Object.entries(stages))
      for (const one of ids) form['stage:' + one] = phase;
    also.forEach((one, n) => {
      for (const [key, value] of Object.entries(one))
        form[`also${String(n)}:${key}`] = value;
    });
    for (const key of Object.keys(form))
      if (/^also|Id$|^whole$/u.test(key))
        assert.ok(names.includes(key), key + ' is asked');
    const built = draftWorkPlan(offers, workPlanSubmission(offers, form));
    assert.deepEqual(built.body, revision.body);
    assert.equal(parseCustomizationPatch(built).status, 'parsed');
    // Opened again, every choice stands, and saving changes nothing of it.
    const now = workPlanOffers(after).find((o) => o.entityId === entity)!;
    const again = workPlanForm(now);
    for (const one of [
      ...also.flatMap((x) => Object.values(x)),
      trade.choices.startFieldId as string,
      trade.choices.whole as string,
    ])
      assert.match(again, new RegExp(`value="${one}" selected`, 'u'));
    const kept = workPlanChoices(revision.body);
    const renamed = draftWorkPlan(workPlanOffers(after), {
      kind: 'addWorkPlan',
      label: 'Another name',
      surface: revision.surfaceId,
      ...kept,
    });
    assert.equal(renamed.resultDigest, timelineDigest(revision.body));
  }
});

test('the approver reads who is needed, who is chosen, what waits and what is written', () => {
  const said = ({ before, after }: (typeof trades)[0]) =>
    renderReleaseDiff({
      diff: { changes: [] } as never,
      from: normalizeApplicationPackage(before) as never,
      to: normalizeApplicationPackage(after) as never,
      storage: [],
    }).text;
  for (const part of [
    /Beside it, the Person in “Welder one” for the first hours of the work, as many as “Welder hours” says/u,
    /the plan chooses a Person whose “Can weld” is yes/u,
    /the Person in “Helper”.*Nobody chosen: none is needed/u,
    /starts only when all it needs are free at the same time.*none of them is planned elsewhere meanwhile/u,
    /Hours clocked on it are counted one after the other/u,
    /A Job whose “In one go” is yes is not cut.*Any other goes on over the end of the shift/u,
    /“Use these dates”.*the planned start into “Planned start” and the planned end into “Planned end”.*a date typed or set by anything else stays/u,
  ])
    assert.match(said(fab), part);
  assert.match(said(bays), /a Bay whose “Kind” is “Lift”/u);
  assert.match(
    said(bays),
    /A Repair is not cut.*one that fits into no shift is not planned\./u,
  );
  // A plan without them says nothing of them.
  const plain = severalPlan(base, fab.chain, FABRICATION, {
    also: [],
    whole: '',
    startFieldId: '',
    endFieldId: '',
  }) satisfies WorkPlanRevision;
  assert.doesNotMatch(
    workPlanSentences(fab.before, plain.body).join(' '),
    /Beside it|not cut|Use these dates|elsewhere/u,
  );
});

test('the page names who does it, for whom it waited and which written dates no longer fit', () => {
  const line = {
    recordId: 'w1',
    label: 'Weld',
    phase: 'agreed',
    resourceId: 'booth',
    start: '2026-11-03',
    end: '2026-11-03',
    remaining: 7200,
    due: '2026-11-02',
    spare: -1,
    marks: ['nobodyChosen'],
    notPlanned: null,
    after: null,
    places: {
      startsAt: '12:00',
      endsAt: '14:00',
      chosen: false,
      also: [{ resourceId: 'ann', chosen: true, seconds: 3600 }],
      waited: true,
      heldBy: ['ann'],
      missing: [],
      short: 0,
    },
    written: { start: '2026-11-02', end: null, revision: 3, fits: false },
  } as const;
  const page = {
    today: '2026-11-02',
    days: [],
    rows: ['booth', 'ann'].map((recordId) => ({
      recordId,
      label: recordId === 'ann' ? 'Ann <1>' : 'Booth',
      down: false,
      days: [],
    })),
    lines: [
      line,
      {
        ...line,
        recordId: 'w2',
        label: 'Sick',
        start: null,
        end: null,
        notPlanned: 'resourceDown',
        places: undefined,
      },
    ],
    quotedLeftOut: false,
    fullHours: false,
    clocked: false,
    noPlan: null,
    unlisted: 0,
    outside: { count: 0, more: false },
    someBookingsHidden: false,
  } as unknown as WorkPlanPage;
  const html = workPlanBody(
    page,
    { resource: 'Station' },
    (x) => '/' + x,
    true,
  );
  for (const part of [
    /with Ann &lt;1&gt;, 1 h \(chosen by the plan\)/u,
    /It waits until Ann &lt;1&gt; is free/u,
    /2026-11-03 12:00/u,
    /Due Mon 2026-11-02, planned Tue 2026-11-03/u,
    /Mon 2026-11-02 is written, the plan says Tue 2026-11-03/u,
    /Sick<\/a>: Mon 2026-11-02 is written, and it cannot be planned now/u,
    /name="planPick:w1"/u,
    /nobody is chosen, so it is planned without/u,
  ])
    assert.match(html, part);
  assert.doesNotMatch(html, /planPick:w2|<script/u);
  // Who may not write reads the same, without ticks.
  const reader = workPlanBody(page, { resource: 'Station' }, (x) => '/' + x);
  assert.doesNotMatch(reader, /planPick|<form/u);
  assert.match(reader, /Nothing here is saved\./u);
});

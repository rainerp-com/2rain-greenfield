/**
 * OUTSIDE-1, E: "How long it is kept" as the form, the assistant, the approver
 * and the compiler see it, on record types made up in the test, and its page as
 * it is drawn. The code names none of them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  erasingBrakes,
  erasingListBody,
  erasingRecordBody,
  erasingRuleBody,
  erasingToldBody,
} from '../../apps/web/src/erasing-page.js';
import {
  ERASING_HOLD_GRANT,
  erasingNoteOf,
  erasingProblem,
  erasingsOf,
  normalizeApplicationPackage,
  roleChoiceGrants,
} from '../../packages/canonical-model/src/index.js';
import type { ErasingOffer } from '../../packages/customization/src/change-kinds/declare-erasing.js';
import {
  changeKindFormInput,
  erasingKind,
} from '../../packages/customization/src/change-kinds/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { erasingSentences } from '../../packages/customization/src/erasing-words.js';
import { leftBehind } from '../../packages/postgres-provider/src/erasing.js';
import {
  entity,
  field,
  JOB,
  MACHINE,
  relation,
  roleReadsRelease,
  shop,
  TASK,
} from '../helpers/role-reads-fixture.js';

type Json = Record<string, unknown>;
const [OPEN, DONE] = ['open', 'done'].map(
  (one) => `northstar.app:state.custom_jobs_${one}`,
) as [string, string];
const REMARK = field(`${MACHINE}_remark`);
const phone = {
  kind: 'addField',
  entity: entity(JOB),
  field: { label: 'Phone', type: 'text' },
};
const PHONE = field(`${JOB}_phone`);
const rule = (change: Json = {}) => ({
  kind: 'declareErasing',
  entity: entity(JOB),
  title: 'Old jobs',
  parts: [
    `field ${PHONE}`,
    `line ${relation(`${TASK}_parent`)}>${field(`${TASK}_what`)}`,
    'notes',
  ],
  after: `stage ${DONE}`,
  days: '180',
  atLeast: '90',
  stages: [DONE],
  ...change,
});
const made = (...changes: readonly unknown[]) => {
  const { authored, said } = shop(phone, ...changes);
  assert.equal(said, null);
  return authored as Json;
};
const refused = (...changes: readonly unknown[]) => {
  const { said } = shop(phone, ...changes);
  assert.ok(said, 'it was accepted');
  return said;
};
const targetsOf = (design: Json) =>
  customization.customizationTargets(
    normalizeApplicationPackage(structuredClone(design) as never) as never,
  );

test('a rule says all of it, and leaves the same bytes when it is taken off', () => {
  const plain = made();
  const one = made(rule());
  const [stored] = erasingsOf(one);
  assert.deepEqual(
    [stored!.days, stored!.atLeast, stored!.after, stored!.stages],
    [
      180,
      90,
      { kind: 'stage', stateId: DONE },
      { kind: 'named', stateIds: [DONE] },
    ],
  );
  const { erasings: _, ...rest } = one;
  void _;
  assert.equal(JSON.stringify(rest), JSON.stringify(plain));
  const off = made(rule(), {
    kind: 'declareErasing',
    entity: entity(JOB),
    rule: stored!.erasingId,
    parts: [],
  });
  assert.equal(JSON.stringify(off), JSON.stringify(plain));
  // It compiles, and the page of the rule finds its words in the release.
  roleReadsRelease(phone, rule());
});

test('it is offered for every type, with its words, and never with an amount, a stage or a link', () => {
  const offers = targetsOf(made()).erasingOffers!;
  const labels = (offer: ErasingOffer) => offer.parts.map(({ label }) => label);
  const of = (id: string) =>
    offers.find(({ entityId, now }) => entityId === entity(id) && !now)!;
  assert.deepEqual(labels(of(JOB)), [
    'Name',
    'Phone',
    'Tasks: What',
    'The notes on time',
    'The work log',
  ]);
  assert.deepEqual(labels(of(MACHINE)), [
    'Name',
    'Remark',
    'The notes on time',
    'The work log',
  ]);
  assert.deepEqual(of(MACHINE).stages, []);
  assert.deepEqual(
    of(JOB).stages.map(({ label }) => label),
    ['In every stage', 'Open', 'Done'],
  );
  // A line has no rule of its own, and built-in types have one like any other.
  assert.equal(of(TASK), undefined);
  assert.ok(of('party'));
  const now = targetsOf(made(rule())).erasingOffers!.find((one) => one.now)!;
  assert.deepEqual(
    [now.now!.days, now.now!.atLeast, now.now!.stages],
    ['180', '90', [DONE]],
  );
});

test('a rule without its stages is refused, and so is what is not clear', () => {
  for (const [change, words] of [
    [{ stages: undefined }, /say in which stages of Jobs/u],
    [{ stages: [] }, /say in which stages/u],
    [{ stages: ['every', DONE] }, /Tick “In every stage” alone/u],
    [{ stages: ['northstar.app:state.nowhere'] }, /choose from the stages/u],
    [{ after: undefined }, /after what the days count/u],
    [{ days: undefined }, /after how many days/u],
    [{ after: `date ${PHONE}` }, /choose a date on Jobs/u],
    [{ title: undefined }, /Give the rule a name/u],
    [{ parts: [] }, /Tick what goes/u],
    [{ parts: [`field ${field(`${JOB}_value`)}`] }, /never erased/u],
    [{ noProof: ['notes'] }, /Only files that go by this rule/u],
  ] as const)
    assert.match(refused(rule(change)), words);
  assert.match(
    refused({
      ...rule({ stages: [DONE], after: 'made', parts: ['notes'] }),
      entity: entity(MACHINE),
    }),
    /Machines has no stages/u,
  );
  assert.match(
    refused(rule(), rule({ rule: 'northstar.app:erasing.custom_old_jobs' })),
    /exactly this already/u,
  );
});

test('what a price, a tax or a gate reads cannot go, but for a gate behind the last stage', () => {
  const read = (key: string, value: unknown) => ({
    ...made(rule()),
    [key]: value,
  });
  const id = 'northstar.app:erasing.custom_old_jobs';
  const asked = (design: Json) => erasingProblem(design, id)?.rule ?? null;
  assert.equal(asked(made(rule())), null);
  assert.match(
    asked(read('documentTaxes', [{ placeFieldId: PHONE }]))!,
    /“Phone” is read by a tax, so it cannot go\./u,
  );
  // A part of the design nobody thought of here reads until somebody says no.
  assert.match(
    asked(read('kennels', [{ by: { fieldId: PHONE } }]))!,
    /another part of the design/u,
  );
  const checked = read('formulaRules', [{ when: { fieldId: PHONE } }]);
  // “Done” leads back to “Open” in this shop, so it is no last stage.
  assert.match(asked(checked)!, /Name only stages that nothing leads out of/u);
  const settled = structuredClone(checked) as {
    stateMachines: { machineId: string; transitions: unknown[] }[];
  };
  const machine = settled.stateMachines.find(({ machineId }) =>
    machineId.endsWith(JOB),
  )!;
  machine.transitions = machine.transitions.slice(0, 1);
  assert.equal(asked(settled as never), null);
  // A later block stops the rule, never the design.
  assert.equal(erasingProblem(checked), null);
  assert.equal(
    erasingNoteOf(checked).rules[id]!.readBy,
    '“Phone” is read by a check on the record',
  );
});

test('a field or stage that a rule names cannot be taken away first', () => {
  const design = made(rule());
  (design.fields as { fieldId: string; lifecycle?: string }[]).find(
    ({ fieldId }) => fieldId === PHONE,
  )!.lifecycle = 'retired';
  assert.match(erasingProblem(design)!.rule, /one of the fields is not there/u);
});

test('the form fills in the member the assistant writes', () => {
  const offer = targetsOf(made()).erasingOffers!.find(
    ({ entityId, now }) => entityId === entity(JOB) && !now,
  )!;
  const change = rule();
  const form: Record<string, string> = {
    title: change.title,
    after: change.after,
    days: change.days,
    atLeast: change.atLeast,
    ...Object.fromEntries(
      change.parts.map((one) => [`parts:${one}`, 'yes'] as const),
    ),
    [`stages:${DONE}`]: 'yes',
  };
  assert.deepEqual(
    changeKindFormInput(erasingKind as never, offer, form),
    change,
  );
});

test('the approver reads what goes, when, and that nothing is erased by it', () => {
  const said = erasingSentences(made(), made(rule()));
  assert.equal(
    said[0],
    'The rule “Old jobs” for Jobs: 180 days after it last came into the stage “Done” these are due to go: Phone, Tasks: What, The notes on time. Only in the stages Done. A record is kept at least 90 days after its last change.',
  );
  assert.match(said[1]!, /^Nothing is erased by this change/u);
  assert.match(
    erasingSentences(made(rule()), made())[0]!,
    /is taken off, and with it its list/u,
  );
});

test('a new role has no right to hold; the tick brings that one and no other', () => {
  const design = made(rule());
  const permissions = (design.permissions as { permissionId: string }[])
    .map(({ permissionId }) => permissionId)
    .filter((id) => id.includes('custom_jobs'));
  const grants = (choices?: readonly 'holdErasing'[]) =>
    roleChoiceGrants(design, { applicationPermissions: permissions, choices });
  assert.deepEqual(grants(), []);
  assert.deepEqual(grants(['holdErasing']), [ERASING_HOLD_GRANT]);
  assert.deepEqual(
    roleChoiceGrants(design, {
      applicationPermissions: 'all',
      choices: ['holdErasing'],
    }),
    [],
  );
});

test('what a rollback left behind is told by the last design that had it', () => {
  const before = shop(phone, {
    kind: 'addField',
    entity: entity(JOB),
    field: { label: 'Nick', type: 'text' },
  }).authored;
  const renamed = structuredClone(before) as {
    fields: { fieldId: string; label: string }[];
  };
  const nick = field(`${JOB}_nick`);
  renamed.fields.find(({ fieldId }) => fieldId === nick)!.label = 'Nickname';
  const left = leftBehind(made(), [
    { id: 'one', design: before },
    { id: 'two', design: renamed },
  ]);
  assert.deepEqual(left, [
    {
      entityId: entity(JOB),
      fieldId: nick,
      type: 'Jobs',
      label: 'Nickname',
      kind: 'field',
      design: 'two',
    },
  ]);
  assert.deepEqual(leftBehind(before, [{ id: 'one', design: made() }]), []);
});

const page = (change: Json = {}) => {
  const design = made(rule(change));
  return erasingRuleBody({
    rule: Object.values(erasingNoteOf(design).rules)[0]! as never,
    shown: {
      checked: true,
      readBy: null,
      shared: false,
      settings: { backupDays: 35 },
      clock: null,
      lastNight: null,
      holds: [
        {
          hold: 'h',
          type: true,
          reason: 'An <audit>',
          at: '2026-01-02T00:00:00Z',
          by: 'Ana',
          keptOutside: true,
        },
      ],
      rules: [],
    },
    preview: {
      due: 2,
      soon: 1,
      left: [
        {
          entityId: entity(JOB),
          fieldId: 'x',
          type: 'Jobs',
          label: 'Nick<name>',
          kind: 'field',
          typeGone: false,
          filled: 40,
        },
      ],
      unanswered: [],
      wholeFiles: true,
      records: [
        {
          record: 'a',
          company: 'w',
          due: '2026-01-02T00:00:00Z',
          waits: null,
          rests: 'a bill',
        },
        {
          record: 'b',
          company: 'w',
          due: '2026-01-02T00:00:00Z',
          waits: null,
          rests: null,
        },
      ],
    },
    companies: [{ id: 'w', name: 'West' }],
    chosen: ['w'],
    // The person who looks may not read the second one.
    names: new Map([['a', { name: 'Roof', href: null }]]),
    copies: [],
    said: null,
  });
};
test('the page names only what the reader may read, and says what it does not reach', () => {
  const html = page();
  assert.match(html, /Nothing is erased by this version/u);
  assert.match(html, /2 records are due today, and 1 more/u);
  assert.match(html, /The first 1 you may read/u);
  assert.match(html, /Roof, 2026-01-02\. Its values stay: a bill rests on it/u);
  assert.match(html, /Jobs: Nick&lt;name&gt;, still filled on 40 records/u);
  assert.match(html, /import file or the message it came from/u);
  assert.match(html, /Backups keep a copy for 35 days/u);
  assert.match(html, /The work log stays\./u);
  // A hold on the whole type is taken off here, also when no rule holds.
  assert.match(
    html,
    /None of the Jobs may go.*An &lt;audit&gt;.*name="hold" value="h".*value="holdOff">Take it off the whole type/su,
    'nothing takes the hold off the type',
  );
  assert.doesNotMatch(html, /will hardly ever come due/u);
  assert.match(
    page({ after: 'changed' }),
    /counts from the last change\. If something changes these records every night, it will hardly ever come due/u,
  );
});

test('both brakes stand where an owner reads them; the list says why a record stays', () => {
  assert.equal(erasingBrakes({ owner: true, brakes: [], told: [] }), '');
  const html = erasingBrakes({
    owner: true,
    brakes: [
      { what: 'clock', at: '2099-01-01T00:00:00Z' },
      { what: 'many', type: 'Jobs', said: '25 records', rule: 'r' },
    ],
    told: [],
  });
  assert.match(html, /did nothing/u);
  assert.match(html, /The rule for Jobs has stopped: 25 records/u);
  const row = {
    item: 'a',
    kind: 'record',
    entity: 'e',
    company: 'w',
    rule: 'r',
    design_rule: 'd',
    due_at: new Date(0),
    nights: 9,
    ready_on: null,
    waits: 'held by another company',
    rests: null,
    hold: null,
    why: null,
    outside: null,
    may_hold: true,
    name: 'Roof',
    href: null,
    type: 'Jobs',
    companyName: 'All companies',
  } as const;
  const list = erasingListBody([row]);
  assert.match(list, /Waits: held by another company/u);
  assert.match(list, /7 of 7/u);
  assert.match(
    erasingListBody(
      [
        {
          ...row,
          waits: 'Do not erase',
          outside: false,
          why: 'Court',
          hold: 'h',
        },
      ],
      { next: '/?kept=list&after=1', first: null },
    ),
    /Stays: “Do not erase”.*Court.*Not yet kept outside.*Take it off.*after=1">Show the next ones/su,
  );
  // Rows this person may not open are no end of the list.
  assert.match(
    erasingListBody([], { next: '/?kept=list&after=9', first: '/?kept=list' }),
    /none you may read.*after=9.*Back to the soonest/su,
  );
  assert.match(
    erasingListBody([
      { ...row, waits: null, rests: 'held by another company' },
    ]),
    /Its values stay: held by another company</u,
  );
  // What an owner alone is told, nobody else reads a zero for.
  const told = (one: object) =>
    erasingToldBody({
      owner: false,
      brakes: [],
      told: [
        {
          at: '2026-01-02T00:00:00Z',
          number: null,
          said: null,
          type: 'Jobs',
          rule: 'r',
          ...one,
        } as never,
      ],
    });
  assert.match(told({ what: 'live' }), /A new rule for Jobs holds\.</u);
  assert.match(told({ what: 'many' }), /in one night\.</u);
  assert.match(told({ what: 'unanswered' }), /An owner sees which\.</u);
});

test('one record: a hold on its type is the owner’s to take off, and a line is held by its record', () => {
  const body = (change: object) =>
    erasingRecordBody(
      { name: 'Roof', entity: entity(JOB), id: 'a' },
      {
        owner: false,
        mayHold: true,
        line: false,
        gone: false,
        holds: [
          { hold: 't', type: true, reason: 'An audit' },
          { hold: 'o', type: false, reason: 'Court' },
        ],
        ...change,
      },
      null,
    );
  const offers = (html: string) =>
    [...html.matchAll(/name="hold" value="(\w)"/gu)].map(([, id]) => id);
  assert.deepEqual(offers(body({})), ['o']);
  assert.deepEqual(offers(body({ owner: true })), ['t', 'o']);
  assert.deepEqual(offers(body({ mayHold: false })), []);
  assert.match(
    body({ line: true, mayHold: false, holds: [] }),
    /line of another record.*on that record/u,
  );
  assert.ok(OPEN && REMARK);
});

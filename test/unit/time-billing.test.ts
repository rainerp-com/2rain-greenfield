/**
 * HOURS-TO-BILL-1 without PostgreSQL: the arithmetic and words of clocked
 * time on an invoice, what the Customize form offers and drafts, that an
 * accepted button compiles with a grant copied from the invoice's create
 * grant, each refusal in its sentence, and the preview an approver reads.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  billedSeconds,
  billableCents,
  DOCGEN_BILL_SURFACE_READER,
  DOCGEN_TIME_SURFACE_READER,
  documentGenerationsOf,
  durationWords,
  normalizeApplicationPackage,
  rateWords,
  timeLineText,
  timeSupplyKey,
  timeSupplyKeyPrefix,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { timeBillingForms } from '../../apps/web/src/customize-screen.js';
import { compileOpenItems } from '../helpers/open-item-fixture.js';
import {
  BEFORE_BUTTONS,
  BILL,
  JOB,
  timeBillingAuthored,
  timeButton,
  VISIT,
} from '../helpers/time-billing-fixture.js';
import {
  customerRateAuthored,
  customerRateButton,
} from '../helpers/customer-rate-fixture.js';
import { withoutNumberInputs } from '../helpers/without-line-numbers.js';

type Json = Record<string, unknown>;
const NS = 'northstar.app';
const types = timeBillingAuthored(BEFORE_BUTTONS).authored;
const rows = (authored: Json, key: string) => authored[key] as Json[];
const apply = (member: unknown, on: Json = types) =>
  customization.applyCustomizationPatches(on, [
    customization.preparePatchForRecording(
      customization.CustomizationPatchSchema.parse(member),
    ),
  ]);
const refusal = (member: unknown, on: Json = types) => {
  const outcome = apply(member, on);
  return outcome.status === 'refused' ? outcome.message : outcome.status;
};
/** The job's button with some of its line choices changed. */
const button = (lines: Json, target: Json = {}, rest: Json = {}) => {
  const member = timeButton(types, JOB) as unknown as Json;
  const was = member.target as Json;
  return {
    ...member,
    ...rest,
    target: { ...was, lines: { ...(was.lines as Json), ...lines }, ...target },
  };
};

test('each entry is rounded once, the line once, and the words say what was billed', () => {
  assert.equal(billedSeconds(3900, 'exact'), 3900);
  assert.equal(billedSeconds(3900, 'quarterHourUp'), 4500);
  assert.equal(billedSeconds(4500, 'quarterHourUp'), 4500);
  assert.equal(billedSeconds(1, 'quarterHourUp'), 900);
  assert.equal(billedSeconds(0, 'quarterHourUp'), 0);
  // 1 h 5 min at 80 is 86.666..., 30 min at 100.01 is 50.005 (half to even).
  assert.equal(billableCents('3900', '80', 3600n), 8667n);
  assert.equal(billableCents('1800', '100.01', 3600n), 5000n);
  assert.deepEqual([0, 59, 3600, 8100, 3661].map(durationWords), [
    '0 min',
    '59 s',
    '1 h',
    '2 h 15 min',
    '1 h 1 min 1 s',
  ]);
  assert.deepEqual(['80', '80.5', '80.1250', '0.0000'].map(rateWords), [
    '80.00',
    '80.50',
    '80.125',
    '0.00',
  ]);
  const line = {
    seconds: 8100,
    rate: '80',
    currency: 'CAD',
    from: '2026-12-20',
    to: '2026-12-22',
  };
  assert.equal(
    timeLineText(line, 240),
    '2 h 15 min at CAD 80.00 an hour, 20 Dec 2026 to 22 Dec 2026',
  );
  const long = timeLineText({ ...line, person: 'N'.repeat(200) }, 120);
  assert.equal(long.length, 120);
  assert.match(long, /…, 2 h 15 min at CAD 80\.00 an hour, 20 Dec 2026/u);
  const key = timeSupplyKey('t', 'b', 'r', ['e1', 'e2']);
  assert.ok(key.startsWith(timeSupplyKeyPrefix('t', 'b', 'r')));
  assert.equal(
    (JSON.parse(key) as string[])[3],
    'r',
    'the record is the fourth part, where "Invoiced from this record" looks',
  );
});

test('the form offers selling rates kept on records, never a pay rate, and says so', () => {
  const targets = customization.timeBillingTargets(types);
  assert.deepEqual(
    targets.map((t) => t.description),
    [
      'Calls → Customer bill · Customer · Currency',
      'Jobs → Customer bill · Customer · Currency',
      'Visits → Customer bill · Customer · Currency',
    ],
  );
  const jobs = targets[1]!;
  const offered = JSON.stringify(targets);
  assert.doesNotMatch(offered, /pay_rate|set_rate|credit_limit/u);
  assert.ok(
    jobs.rates.some((r) => /the person who clocked the time/u.test(r.label)),
  );
  assert.deepEqual(
    jobs.states.map((s) => s.label),
    ['Open', 'Closed', 'Cancelled', 'Time approved'],
    'a new job starts in Draft, so Draft approves nothing',
  );
  const html = timeBillingForms(targets);
  assert.match(html, /It is never the pay rate/u);
  assert.match(
    html,
    /read each time the button is pressed and is fixed when the invoice is issued/u,
  );
  assert.equal(html.match(/<form /gu)?.length, 3);
  const wrong: [Parameters<typeof timeButton>[2], RegExp][] = [
    [{ mapping: 'x' }, /Choose a listed record, customer and invoice\./u],
    [{ rate: '{}' }, /Choose a listed selling rate\./u],
    [{ approvedStates: ['x'] }, /Choose listed states in which time/u],
    [{ describe: 'x' }, /Choose where the invoice line says/u],
  ];
  for (const [choice, sentence] of wrong)
    assert.throws(() => timeButton(types, JOB, choice), sentence);
});

test('an accepted button compiles at its reader rung, with no wider grant than creating the invoice', () => {
  const { authored } = timeBillingAuthored();
  const operationId = `${NS}:operation.${JOB}_customer_bill_time_generate`;
  const operation = rows(authored, 'operations').find(
    (o) => o.operationId === operationId,
  );
  assert.equal(operation?.confirmation, 'humanRequired');
  const grant = rows(authored, 'permissions').find(
    (p) =>
      p.permissionId === `${NS}:permission.${JOB}_customer_bill_time_generate`,
  );
  const create = rows(authored, 'permissions').find(
    (p) => p.permissionId === `${NS}:permission.${BILL}_create`,
  );
  assert.ok(grant && create);
  assert.deepEqual({ ...grant, permissionId: create.permissionId }, create);
  assert.equal(
    documentGenerationsOf(normalizeApplicationPackage(authored) as never)
      .length,
    4,
    'the job keeps its Bill lines button beside Bill time',
  );
  // INVOICE-WORDS-1: the job's Bill lines button says what each line is, which
  // takes a higher rung of its own; without it the time button's rung is seen.
  const timeOnly = structuredClone(authored);
  for (const generation of rows(timeOnly, 'documentGenerations'))
    delete ((generation.target as Json).lines as Json).words;
  // BUTTON-ACTS-2: the invoice brings Mark as sent, whose reader is later still.
  for (const surface of rows(timeOnly, 'surfaces')) delete surface.popupActions;
  // The shipped Tasks ask for lots and serials, a later reader (154).
  const compiled = compileOpenItems(
    withoutNumberInputs(timeOnly) as never,
    customization.customPermissionBindings(timeOnly),
  );
  assert.ok(
    compiled.status === 'compiled',
    JSON.stringify(compiled).slice(0, 1500),
  );
  assert.ok(DOCGEN_TIME_SURFACE_READER > DOCGEN_BILL_SURFACE_READER);
  assert.match(
    JSON.stringify(compiled),
    new RegExp(
      `"minimumVersion":${String(DOCGEN_TIME_SURFACE_READER)}\\b`,
      'u',
    ),
    'an older runtime would accept a release it cannot read',
  );
});

test('each refusal is a plain sentence from the shared binder', () => {
  const at = (local: string) => `${NS}:${local}`;
  const cases: [unknown, RegExp][] = [
    [
      button({ approved: { states: [at(`state.${JOB}_draft`)] } }),
      /A new Jobs starts in one of these states, so nobody approved its time/u,
    ],
    [
      button({ rate: { fieldId: at(`field.${JOB}_name`) } }),
      /Choose a stored number or amount for the rate/u,
    ],
    [
      button({
        rate: {
          table: at('entity.custom_billing_rates'),
          value: at('field.custom_billing_rates_rate'),
          person: at('relation.custom_visits_customer'),
        },
      }),
      /Choose the link of Billing rates to the person whose time it prices\./u,
    ],
    [
      button({ describe: at(`field.${BILL}_lines_amount`) }),
      /Choose a text field of the Customer bill lines/u,
    ],
    [
      button({}, { earned: { kind: 'pressDay' } }),
      /Clocked time is earned on the day it was worked\./u,
    ],
    [
      button({}, { holdStates: [at(`state.${JOB}_open`)] }),
      /Only approved time is billed, so a line stays on its invoice only while Jobs is in a state its time is approved in\./u,
    ],
    [
      button({ role: { roleId: 'northstar.ledger:role.revenue' } }),
      /one account for every line/u,
    ],
    [button({ taxCode: { code: 'GST' } }), /is not taxed; leave the tax code/u],
  ];
  for (const [member, sentence] of cases)
    assert.match(refusal(member), sentence);
  const once = apply(timeButton(types, VISIT));
  assert.ok(once.status === 'applied');
  assert.match(
    refusal(
      {
        ...(timeButton(types, VISIT) as unknown as Json),
        ids: {
          stem: 'other',
          operationId: at('operation.custom_other_generate'),
          permissionId: at('permission.custom_other_generate'),
        },
      },
      once.authored as Json,
    ),
    /The time of Visits is billed by Bill time already; bill it one way\./u,
  );
});

test('the preview says whose rate, the rounding, the approval and what a line shows', () => {
  const diff = (source: string) => {
    const outcome = apply(timeButton(types, source));
    assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
    return customization.renderReleaseDiff({
      diff: { changes: [] } as never,
      from: normalizeApplicationPackage(types) as never,
      to: normalizeApplicationPackage(outcome.authored as Json) as never,
      storage: [],
    }).text;
  };
  const job = diff(JOB);
  for (const part of [
    /one line per time entry, naming the person/u,
    /the “Rate” of the one “Billing rates” row whose “Person” is the person who clocked the time/u,
    /up to the next quarter of an hour/u,
    /Only approved time is billed/u,
    /pay rates are not read and not shown/u,
  ])
    assert.match(job, part);
  assert.match(diff(VISIT), /no names.*nobody has to approve it first/su);
});

test('EXT-FIELDS-1: a rate kept as money in one currency is offered in that currency, and bills in no other', () => {
  const authored = customerRateAuthored(false);
  const own = 'Own hourly rate of its Customer';
  const targets = customization
    .timeBillingTargets(authored)
    .filter((t) => t.description.startsWith('Calls → Customer bill'));
  assert.deepEqual(
    targets.map((t) => [t.description, t.rates.some((r) => r.label === own)]),
    [
      ['Calls → Customer bill · Customer · Currency', false],
      ['Calls → Customer bill · Customer · always CAD', true],
    ],
    'money in CAD is offered for an invoice in another currency',
  );
  const member = customerRateButton(authored, own) as unknown as Json;
  const target = member.target as Json;
  assert.deepEqual(target.currency, { code: 'CAD' });
  assert.equal(refusal(member, authored), 'applied');
  assert.match(
    refusal(
      {
        ...member,
        target: {
          ...target,
          currency: { fieldId: `${NS}:field.custom_calls_currency` },
        },
      },
      authored,
    ),
    /Own hourly rate is in CAD; bill it in CAD\./u,
  );
  // Review round 1, N2: a rate a formula works out moves with a save alone.
  const words = (rate: string) => {
    const outcome = apply(customerRateButton(authored, rate), authored);
    assert.ok(outcome.status === 'applied');
    return customization.renderReleaseDiff({
      diff: { changes: [] } as never,
      from: normalizeApplicationPackage(authored) as never,
      to: normalizeApplicationPackage(outcome.authored as Json) as never,
      storage: [],
    }).text;
  };
  const stored =
    /worked out when a record is saved: a record keeps the amount it shows until somebody saves it, and the press bills the amount it shows/u;
  assert.match(words('Hour sold at of the Calls'), stored);
  assert.doesNotMatch(words(own), stored);
});

test('EXT-FIELDS-1: money whose record names its own currency is not read through a link', () => {
  const party = `${NS}:entity.party`;
  const outcome = customization.applyCustomizationPatches(
    types,
    [
      {
        kind: 'changeSet',
        patches: [
          {
            kind: 'addField',
            entity: party,
            field: { label: 'Rate currency', type: 'currency' },
          },
          {
            kind: 'addField',
            entity: party,
            field: {
              label: 'Agreed rate',
              type: 'money',
              currency: { kind: 'stored', fieldLabel: 'Rate currency' },
            },
          },
          {
            kind: 'addField',
            entity: `${NS}:entity.custom_calls`,
            field: {
              label: 'Customer rate',
              type: 'money',
              currency: { kind: 'fixed', code: 'CAD' },
            },
          },
          {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: `${NS}:entity.custom_calls`,
            value: {
              kind: 'derived',
              fieldId: `${NS}:field.custom_calls_customer_rate`,
              expression: {
                kind: 'path',
                relationIds: [`${NS}:relation.custom_calls_customer`],
                fieldId: `${NS}:field.custom_party_agreed_rate`,
              },
            },
          },
        ],
      } as never,
    ].map((member) =>
      customization.preparePatchForRecording(
        customization.CustomizationPatchSchema.parse(member),
      ),
    ),
  );
  assert.match(
    outcome.status === 'refused' ? outcome.message : outcome.status,
    /only when it is always in one currency; Agreed rate keeps its currency in another field/u,
    'an amount lost its currency on the way through a link',
  );
});

// postgres-suite: postgres-218 (estimate 60 s)
/**
 * REPORT-TWO-1 on PostgreSQL: hours planned against hours clocked, by the job
 * itself. The plan is a list made up here, the clock is the time engine's own.
 *
 *   Gearbox   planned 5.00   clocked 3.50 + 0.50 (that one 100 days old)   1.00
 *   Pump      planned 2.00   not there
 *   together          7.00            4.00                                 3.00
 *
 * Whoever is kept to their own jobs sees a part of the clocked time: never a
 * difference, and never "not there".
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  TIME,
  TIME_SOURCES,
} from '../../packages/canonical-model/src/index.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  fabricationAuthored,
  releaseOf,
  STEP,
  STEP_WORK,
  WORK,
} from '../helpers/clocks-fixture.js';
import { at, clocksWorld } from '../helpers/clocks-world.js';
import { applied } from '../helpers/line-host-fixture.js';
import { sourceReportPatch } from '../helpers/source-report-designs.js';
import { readReportPage } from '../helpers/source-report-pages.js';

const PLAN = `${NS}:entity.custom_plan`;
const PLANS = `${NS}:surface.custom_plan_list`;
const PLANNED = `${NS}:source.records_of_custom_plan_list`;
const OF_JOB = `${NS}:led_to.relation.custom_plan_job`;
const STEP_ID = `${NS}:entity.${STEP}`;
const KEEPER = `${NS}:relation.${STEP}_keeper`;
const ROLE = 'mechanic-driver';
const plans = [
  {
    kind: 'addRecordType',
    label: 'Plan',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'For', type: 'text' },
      { label: 'Hours', type: 'quantity', unit: 'hours', scale: 2 },
    ],
  },
  { kind: 'addLink', entity: PLAN, label: 'Job', target: STEP_ID },
  {
    kind: 'addLink',
    entity: STEP_ID,
    label: 'Keeper',
    target: `${NS}:entity.party`,
  },
] as unknown as CustomizationPatch[];
const typed = applied(fabricationAuthored(false), plans);
const planned = (label: string, by: Record<string, string>) =>
  sourceReportPatch(
    typed as never,
    PLANS,
    { reads: PLANNED, beside: TIME_SOURCES.entries },
    {
      label,
      ...by,
      'by0.label': 'Step',
      'figure0.column': `${NS}:field.custom_plan_hours`,
      'figure0.label': 'Planned',
      ours: 'The plan',
      theirs: 'The clock',
      'on0.column': TIME.record,
      besideDay: TIME.day,
      'pair0.column': TIME.hours,
      'pair0.label': 'Clocked',
      'pair0.difference': 'Left',
      'turn0.from': 'h',
      'turn0.is': '1',
      'turn0.to': 'hours',
      differsMore: '0',
    },
  );
const REPORT = planned('Planned and clocked', { 'by0.column': OF_JOB });
/** The same where the plan calls a step by a word alone. */
const BY_WORD = planned('Planned and clocked, by word', {
  'by0.column': `${NS}:field.custom_plan_for`,
  'on0.by': 'name',
});
function design() {
  const made = applied(typed, [
    REPORT as unknown as CustomizationPatch,
    BY_WORD as unknown as CustomizationPatch,
    {
      kind: 'declareRoleReads',
      roleKey: ROLE,
      entity: STEP_ID,
      hiddenFields: [],
      ownBy: KEEPER,
    } as unknown as CustomizationPatch,
  ]);
  return { ...made, package: fabricationAuthored(false).package };
}

test('hours planned against hours clocked', { timeout: 600_000 }, async (t) => {
  const c = await clocksWorld('report-two-time', releaseOf(design()));
  const { w } = c;
  const read = (asked: Record<string, string>, report = REPORT) =>
    w.run(w.ana.actor, (view) =>
      readReportPage(
        w.world.runtime.queryGateway,
        view,
        report,
        COMPANY,
        asked,
      ),
    );
  const [ana] = (
    await w.admin.query<{ id: string }>(
      'SELECT record_id::text AS id FROM platform.staff_record_links WHERE (tenant_id,principal_id)=($1,$2) AND unlinked_at IS NULL',
      [w.tenant, w.ana.principal],
    )
  ).rows;
  assert.ok(ana, 'nobody is linked to Ana');
  const work = await w.record(WORK, 'Order');
  const step = async (name: string, keeper?: string) => {
    const recordId = crypto.randomUUID();
    const made = await w.world.invoke(`${STEP}_create`, {
      recordId,
      legalEntityId: COMPANY,
      values: { [`${NS}:field.${STEP}_name`]: name },
      relations: { [STEP_WORK]: work, ...(keeper && { [KEEPER]: keeper }) },
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return recordId;
  };
  const gearbox = await step('Gearbox', ana.id);
  const pump = await step('Pump');
  for (const [name, hours, job] of [
    ['P-1', '5', gearbox],
    ['P-2', '2', pump],
  ] as const) {
    const made = await w.world.invoke('custom_plan_create', {
      recordId: crypto.randomUUID(),
      legalEntityId: COMPANY,
      values: {
        [`${NS}:field.custom_plan_name`]: name,
        [`${NS}:field.custom_plan_for`]: job === gearbox ? 'Gearbox' : 'Pump',
        [`${NS}:field.custom_plan_hours`]: hours,
      },
      relations: { [`${NS}:relation.custom_plan_job`]: job },
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  }
  const clocked = async (day: string, from: string, to: string) => {
    await w.clock(at(day, from));
    await w.clockIn(w.ana, STEP, gearbox);
    await w.clock(at(day, to));
    await c.stop(w.ana, false);
  };
  await clocked('2031-02-23', '09:00', '09:30');
  await clocked('2031-06-03', '08:00', '11:30');

  await t.test('by hand, the old half hour with it', async () => {
    const page = await read({ from: '2031-01-01', through: '2031-06-03' });
    assert.equal(page.kind, 'source', page.text);
    assert.deepEqual(
      page.rows.map((row) => row.slice(0, 4)),
      [
        ['Gearbox', '5 hours', '4 hours', '1 hours'],
        [
          'Pump',
          '2 hours',
          'Not there',
          'Not in both “The plan” and “The clock”',
        ],
        ['Total', '7 hours', '4 hours', '3 hours'],
      ],
    );
    assert.match(page.text, /“The clock” goes back to 20\d\d-\d\d-\d\d/u);
    assert.match(page.text, /1 h counts as 1 hours/u);
  });

  await t.test('the same by the word the plan uses', async () => {
    const page = await read(
      { from: '2031-01-01', through: '2031-06-03' },
      BY_WORD,
    );
    assert.deepEqual(
      page.rows.map((row) => row[3]),
      ['1 hours', 'Not in both “The plan” and “The clock”', '3 hours'],
    );
  });

  await t.test(
    'days before the clock goes back are no difference',
    async () => {
      const page = await read({ from: '2001-01-01', through: '2031-06-03' });
      assert.equal(page.rows[0]![3], 'Not worked out');
      assert.match(page.text, /days before it were asked for/u);
    },
  );

  await t.test(
    'who is kept to their own jobs sees a part, and is told so',
    async () => {
      await w.admin.query(
        `UPDATE platform.current_policy_roles r SET role_key=CASE WHEN r.role_key=$2 THEN 'former-'||$2 ELSE $2 END
         WHERE r.tenant_id=$1 AND (r.role_key=$2 OR r.role_id IN (
           SELECT m.role_id FROM platform.current_policy_memberships m
            WHERE (m.tenant_id,m.principal_id)=($1,$3) AND m.revoked_at IS NULL))`,
        [w.tenant, ROLE, w.ana.principal],
      );
      await w.admin.query(
        'UPDATE platform.current_policy_epochs SET policy_version=policy_version+1 WHERE tenant_id=$1',
        [w.tenant],
      );
      const days = { from: '2031-01-01', through: '2031-06-03' };
      // By the step itself the plan names steps that are not theirs to read.
      assert.equal((await read(days)).kind, 'hidden');
      const page = await read(days, BY_WORD);
      // The clock tells them of the gearbox alone; the plan is a list of its own.
      assert.equal(page.kind, 'source', page.text);
      assert.equal(page.rows.length, 3);
      for (const row of page.rows) {
        assert.doesNotMatch(row.join(' '), /Not there/u);
        assert.ok(
          ['Not worked out', 'Not shown to you'].includes(row[3]!),
          `a difference was worked out from a part: ${row.join(' | ')}`,
        );
      }
      assert.match(page.text, /Not everything of “The clock” is shown to you/u);
      assert.doesNotMatch(page.text, /1 row only in/u);
    },
  );
});

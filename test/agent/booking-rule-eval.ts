import assert from 'node:assert/strict';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  bookingRuleRelease,
  holdId,
  statusValue,
} from '../helpers/booking-rule-fixture.js';
import {
  COMPANY,
  NS,
  type AgentWorld,
  type AgentWorlds,
} from './agent-world.js';
import { openItemApplication } from '../helpers/open-item-fixture.js';
import type { BuildCase, Expectation } from './build-eval-cases.js';

export function freshBuildWorld(
  worlds: AgentWorlds,
  c: BuildCase,
  name: string,
) {
  if (c.issueFixture)
    return worlds.fresh(
      name,
      openItemApplication({
        posting: c.issueFixture === 'posted' ? ['fee_note'] : [],
        ...(c.issueFixture === 'payable' ? { tax: 'payable' as const } : {}),
      }),
      { freshInstall: true },
    );
  return worlds.fresh(
    name,
    c.expect.outcome === 'resourceBlock' ||
      c.expect.outcome === 'resourceEligibility'
      ? bookingRuleRelease()
      : undefined,
  );
}

export async function scoreBookingRule(
  world: AgentWorld,
  expect: Extract<
    Expectation,
    { outcome: 'resourceBlock' | 'resourceEligibility' }
  >,
) {
  const day = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const equipment = (status: string) =>
    world.create('custom_equipment', {
      name: 'Unit',
      status: statusValue(status),
      zone: 'East',
    });
  const visit = (fields: Record<string, string>) =>
    world.create('custom_visit', { name: 'Visit', ...fields });
  const hold = async (
    unit: string,
    work: Awaited<ReturnType<typeof visit>>,
  ) => {
    const result = await world.invoke('custom_visit_equipment_hold', {
      recordId: work.recordId,
      expectedRevision: work.revision,
      arguments: {
        resourceId: unit,
        quantity: '1',
        interval: { kind: 'time', start: day + 'T09:00', end: day + 'T10:00' },
      },
    });
    assert.equal(
      (result.capabilityResult as { state?: string })?.state,
      'hold',
    );
  };
  if (expect.outcome === 'resourceBlock') {
    for (const status of ['down', 'held', 'ready']) {
      const unit = await equipment(status),
        work = await visit({});
      if (expect.blocked.includes(status))
        await assert.rejects(hold(unit.recordId, work), {
          message: 'booking.resourceBlocked',
        });
      else await hold(unit.recordId, work);
    }
    return;
  }
  if (expect.source === 'candidate') {
    for (const [fields, allowed] of [
      [{}, false],
      [{ zone: 'West' }, false],
      [{ zone: 'East' }, true],
      [{ zone: 'West', alternate: 'East' }, true],
    ] as [Record<string, string>, boolean][]) {
      const unit = await equipment('ready'),
        work = await visit(fields);
      if (allowed) await hold(unit.recordId, work);
      else
        await assert.rejects(hold(unit.recordId, work), {
          message: 'booking.resourceIneligible',
        });
    }
    return;
  }
  const unit = await equipment('ready'),
    work = await visit({ zone: 'West' });
  const offered = () =>
    world.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      async (view) => {
        const rows = await world.runtime.queryGateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: NS + ':query.custom_equipment_availability',
          arguments: {
            recordId: unit.recordId,
            [NS + ':parameter.custom_equipment_get_legal_entity_scope']:
              COMPANY,
            availability: {
              from: day + 'T09:00:00Z',
              until: day + 'T10:00:00Z',
              work: {
                operationId: holdId,
                recordId: work.recordId,
                companyId: COMPANY,
              },
            },
          },
        });
        assert.equal(rows.outcome, 'exact');
        const answer = rows.records[0]!.values[
          NS + ':metric.custom_equipment_availability'
        ] as { resources: { fits: boolean; recordId: string }[] };
        return answer.resources.some(
          (r) => r.recordId === unit.recordId && r.fits,
        );
      },
    );
  assert.equal(await offered(), false);
  await world.create(
    'custom_equipment_lines',
    { line_number: '1', zone: 'West' },
    { parent: unit.recordId },
  );
  assert.equal(await offered(), true);
  await hold(unit.recordId, await visit({ zone: 'North' }));
}

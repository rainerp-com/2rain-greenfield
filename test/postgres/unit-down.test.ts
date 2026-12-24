// postgres-suite: postgres-289 (estimate 166 s)
/**
 * UNIT-DOWN-1 (docs/design-notes/UNIT-DOWN.md §1, slice 1): a unit put in repair
 * by a move a person confirms cannot be held or confirmed, a booking it already
 * had stays and is surfaced as a conflict, and the move out of repair makes it
 * bookable again. Built by the Customize members: the Visit -> Equipment role
 * (BOOKING-SLOT-1), then a lifecycle on Equipment, then a block on its state.
 * A replayed move never marks the unit twice.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import pg from 'pg';

import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  bookingRuleTargets,
  draftResourceBlock,
  lifecycleStateField,
} from '../../packages/customization/src/booking-rules.js';
import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  bookingRuleChain,
  equipmentId,
} from '../helpers/booking-rule-fixture.js';
import {
  day,
  hold,
  run,
  verb,
  visitWorld,
  type World,
} from '../helpers/booking-slot-ui-world.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Row = Record<string, unknown>;
const stateField = lifecycleStateField(`${NS}:machine.custom_equipment`);
const inRepair = `${NS}:state.custom_equipment_in_repair`;

/** The role, then Equipment's lifecycle, then "a unit in repair cannot be booked". */
function repairRelease() {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const lifecycle = {
    kind: 'declareLifecycle',
    entity: equipmentId,
    initial: 'Ready',
    states: [{ label: 'Ready' }, { label: 'In repair' }],
    transitions: [
      { from: 'Ready', label: 'Send to repair', to: 'In repair' },
      { from: 'In repair', label: 'Repair done', to: 'Ready' },
    ],
  } as unknown as CustomizationPatch;
  const chain = [...bookingRuleChain(base), lifecycle];
  const before = applyCustomizationPatches(base, chain);
  assert.equal(before.status, 'applied');
  const block = draftResourceBlock(
    bookingRuleTargets(before.authored as never),
    {
      kind: 'declareResourceBlock',
      resourceBlock: {
        action: 'declare',
        resourceEntity: equipmentId,
        fieldId: stateField,
        values: [inRepair],
      },
    },
  );
  const result = applyCustomizationPatches(base, [
    ...chain,
    block,
  ] as CustomizationPatch[]);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 600));
  const authored = result.authored;
  authored.package = base.package;
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  );
}

function availability(
  world: World,
  recordId: string,
  from: string,
  until: string,
) {
  return run(world, async (view) => {
    const result = await world.runtime.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: `${NS}:query.custom_equipment_availability`,
      arguments: {
        recordId,
        [`${NS}:parameter.custom_equipment_get_legal_entity_scope`]: COMPANY,
        availability: { from, until },
      } as never,
    });
    const answer = result.records[0]!.values[
      `${NS}:metric.custom_equipment_availability`
    ] as {
      resources: { recordId: string; blocked?: boolean; conflict?: boolean }[];
    };
    return answer.resources.find((r) => r.recordId === recordId)!;
  });
}

test('a unit in repair cannot be held or confirmed, keeps and surfaces its booking, and is bookable again when the repair is done', async () => {
  const { world, unit } = await visitWorld('unit-down', repairRelease());
  const admin = new pg.Pool({ connectionString: world.databaseUrl });
  try {
    const u3 = await unit('U-3');
    const visit = (name: string) => world.create('custom_visit', { name });
    const a = await visit('Order A'),
      b = await visit('Order B'),
      c = await visit('Order C');
    // Thursday's booking on U-3, confirmed before the breakdown.
    const booked = await hold(world, a, u3.recordId, '09:00', '12:00');
    await verb(world, 'confirm', a.recordId, booked.bookingId, booked.revision);
    // Order C held U-3 for the afternoon and has not confirmed yet.
    const pending = await hold(world, c, u3.recordId, '13:00', '15:00');

    // The workshop sends U-3 to repair: a person confirms the move. The
    // same request again (a retry with its key) is a replay, not a second move.
    const send = () =>
      world.invoke(
        'custom_equipment_action_send_to_repair',
        { recordId: u3.recordId, expectedRevision: u3.revision },
        { idempotencyKey: '76000000-0000-4000-8000-000000000001' },
      );
    await send();
    await send();
    const down = await world.read('custom_equipment', u3.recordId);
    assert.equal(down.revision, u3.revision + 1, 'the replay moved U-3 again');
    assert.equal(down.values[stateField], inRepair);

    // Hold is refused, and a retry of the refused hold is refused again.
    await assert.rejects(hold(world, b, u3.recordId, '16:00', '17:00'), {
      message: 'booking.resourceBlocked',
    });
    await assert.rejects(hold(world, b, u3.recordId, '16:00', '17:00'), {
      message: 'booking.resourceBlocked',
    });
    // Confirm of the earlier hold is refused (the 0090 trigger, hold -> confirmed).
    await assert.rejects(
      verb(world, 'confirm', c.recordId, pending.bookingId, pending.revision),
      { message: 'booking.resourceBlocked' },
    );
    // The existing booking stays and reads as a conflict on the unit.
    const states = await admin.query<{ booking_id: string; state: string }>(
      'SELECT booking_id, state FROM platform.booking_commitments WHERE booking_id = ANY($1::uuid[]) ORDER BY booking_id',
      [[booked.bookingId, pending.bookingId]],
    );
    assert.deepEqual(
      Object.fromEntries(states.rows.map((r) => [r.booking_id, r.state])),
      { [booked.bookingId]: 'confirmed', [pending.bookingId]: 'hold' },
    );
    assert.equal(
      (
        await admin.query(
          'SELECT 1 FROM platform.booking_commitments c JOIN platform.booking_owner_cursors o USING (owner_key) WHERE o.record_id=$1',
          [b.recordId],
        )
      ).rowCount,
      0,
      'a refused hold left a booking',
    );
    const surfaced = await availability(
      world,
      u3.recordId,
      `${day}T00:00:00Z`,
      `${day}T23:59:00Z`,
    );
    assert.equal(surfaced.blocked, true);
    assert.equal(
      surfaced.conflict,
      true,
      'the overlapping booking is not surfaced',
    );

    // Repair done: U-3 is bookable again with no other edit.
    await world.invoke('custom_equipment_action_repair_done', {
      recordId: u3.recordId,
      expectedRevision: down.revision,
    });
    // Replaying the old "send to repair" request does not put it down again.
    await send();
    const ready = await world.read('custom_equipment', u3.recordId);
    assert.equal(ready.revision, down.revision + 1);
    assert.notEqual(ready.values[stateField], inRepair);
    const again = await hold(world, b, u3.recordId, '16:00', '17:00');
    assert.equal(again.state, 'hold');
    const confirmed = await verb(
      world,
      'confirm',
      c.recordId,
      pending.bookingId,
      pending.revision,
    );
    assert.equal(
      (confirmed.capabilityResult as { state: string }).state,
      'confirmed',
    );
    const free = await availability(
      world,
      u3.recordId,
      `${day}T00:00:00Z`,
      `${day}T23:59:00Z`,
    );
    assert.equal(free.blocked, false);
  } finally {
    await admin.end();
    await world.close();
  }
});

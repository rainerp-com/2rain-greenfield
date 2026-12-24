// postgres-suite: postgres-152 (estimate 300 s)
/**
 * BOOKING-EDGES-1, round 5 (6): "Roll back the latest change" to a design in
 * which no action moves the unit leaves the holds unread, and coming back
 * finds none that is over: a hire that ended meanwhile and a unit that stood
 * free meanwhile. One that nothing happened to is as it was. The first day is
 * the same case: a hire that was out before has nothing until its next step.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  bookingRuleTargets,
  lifecycleStateField,
} from '../../packages/customization/src/booking-rules.js';
import { worldOver } from '../agent/agent-world.js';
import { edgesOver, op } from '../helpers/booking-edges-world.js';
import type { World } from '../helpers/booking-slot-ui-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

type Row = Record<string, unknown>;
type Patch = customization.CustomizationPatch;
const NS = 'northstar.app';
const UNIT = 'custom_loaders';
const HIRE = 'custom_hires';
const entity = (type: string) => `${NS}:entity.${type}`;
const named = (label: string) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
});
const lifecycle = (
  type: string,
  edges: readonly (readonly [label: string, from: string, to: string])[],
) => ({
  kind: 'declareLifecycle',
  entity: entity(type),
  initial: edges[0]![1],
  states: [...new Set(edges.flatMap(([, from, to]) => [from, to]))].map(
    (label) => ({ label, role: 'inProgress' }),
  ),
  transitions: edges.map(([label, from, to]) => ({ label, from, to })),
});
/** Loaders that a hire books; nothing on the hire moves them. */
function company(): Patch[] {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const patches = [
    named('Loaders'),
    named('Hires'),
    lifecycle(UNIT, [
      ['Hand out', 'Available', 'Out'],
      ['Take to check', 'Out', 'Awaiting check'],
      ['Checked', 'Awaiting check', 'Available'],
    ]),
    lifecycle(HIRE, [
      ['Start hire', 'Agreed', 'On hire'],
      ['End hire', 'On hire', 'Returned'],
      ['Check done', 'Returned', 'Finished'],
    ]),
    {
      kind: 'addLink',
      entity: entity(HIRE),
      label: 'Loader',
      target: entity(UNIT),
      required: false,
    },
  ] as unknown as Patch[];
  const authored = () => {
    const applied = customization.applyCustomizationPatches(base, patches);
    assert.ok(applied.status === 'applied', JSON.stringify(applied));
    return applied.authored as never;
  };
  const resources = customization.bookableResourceTargets(authored());
  const resource = customization.draftBookableResource(resources, {
    kind: 'declareBookableResource',
    bookableResource: { action: 'declare', entityId: entity(UNIT) },
  });
  const slot = customization.draftBookingSlot(
    resources,
    customization.bookingOwnerTargets(authored()),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: entity(HIRE),
        resourceEntityId: entity(UNIT),
        role: 'loader',
        roleLabel: 'Loader',
      },
    },
    [resource],
  );
  patches.push(resource as Patch, slot as Patch);
  const design = authored() as Row;
  const machine = (design.stateMachines as Row[]).find(
    (m) => (m.entity as Row).targetId === entity(UNIT),
  )!;
  patches.push(
    customization.draftResourceBlock(bookingRuleTargets(design as never), {
      kind: 'declareResourceBlock',
      resourceBlock: {
        action: 'declare',
        resourceEntity: entity(UNIT),
        fieldId: lifecycleStateField(String(machine.machineId)),
        values: ['out', 'awaiting_check'].map(
          (state) => `${NS}:state.${UNIT}_${state}`,
        ),
      },
    }) as Patch,
  );
  return patches;
}
const step = (action: string, move: string, keeps = false) => ({
  kind: 'addLinkedStep',
  entity: entity(HIRE),
  action,
  link: `${NS}:relation.${HIRE}_loader`,
  operation: op(`${UNIT}_action_${move}`),
  ...(keeps ? { keeps: true } : {}),
});
const set = (patches: readonly unknown[]) => ({ kind: 'changeSet', patches });
const STEPS = set([
  step('Start hire', 'hand_out'),
  step('End hire', 'take_to_check', true),
  step('Check done', 'checked'),
]);

test(
  'a rollback leaves the holds unread, and coming back finds no stale one',
  { timeout: 1_200_000 },
  async () => {
    await withEphemeralPostgres(
      'booking-edges-rollback',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'booking-edges-rollback',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const ship = async (change: unknown) => {
            const drafted = await opened.service.draft(change, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            const live = await opened.service.activate(drafted.patchId);
            assert.equal(live.status, 'activated');
          };
          await ship(set(company()));
          const world = worldOver(
            app.runtime,
            String(connection.database),
            options.databaseUrl,
            options.tenantSlug,
          );
          const w = edgesOver(world as World);
          const make = async (name: string) => {
            const unit = (await world.create(UNIT, { name })).recordId;
            const hire = (
              await world.create(
                HIRE,
                { name: `Hire ${name}` },
                { loader: unit },
              )
            ).recordId;
            return { unit, hire };
          };
          const press = async (id: string, action: string, outcome: string) => {
            const reviewed = await w.review(HIRE, id, action);
            assert.equal(
              reviewed.review.moveLines?.[0]?.outcome,
              outcome,
              `${action}: ${JSON.stringify(reviewed.review)}`,
            );
            await w.confirm(HIRE, action, reviewed);
          };
          const byHand = (unit: string, move: string) =>
            w.move(UNIT, unit, move).then(
              () => 'moved',
              (error: unknown) => String((error as { code?: unknown }).code),
            );

          // Day one: out before any action moved the unit.
          const early = await make('early');
          await w.move(UNIT, early.unit, 'hand_out');
          await w.move(HIRE, early.hire, 'start_hire');

          await ship(STEPS);
          await press(early.hire, 'end_hire', 'move');
          assert.equal(
            await byHand(early.unit, 'checked'),
            'MODULE_RECORD_STILL_HELD',
          );
          await press(early.hire, 'check_done', 'move');

          const [ended, freed, kept] = [
            await make('ended'),
            await make('freed'),
            await make('kept'),
          ];
          for (const one of [ended, freed, kept])
            await press(one.hire, 'start_hire', 'move');

          assert.equal((await opened.service.rollback()).status, 'rolledBack');
          // Nobody has a unit in this design: everything goes by hand.
          await w.move(HIRE, ended.hire, 'end_hire');
          await w.move(HIRE, ended.hire, 'check_done');
          assert.equal(await byHand(ended.unit, 'take_to_check'), 'moved');
          assert.equal(await byHand(freed.unit, 'take_to_check'), 'moved');
          assert.equal(await byHand(freed.unit, 'checked'), 'moved');
          assert.equal(await byHand(freed.unit, 'hand_out'), 'moved');
          assert.equal(await byHand(freed.unit, 'take_to_check'), 'moved');

          await ship(STEPS);
          const open = await pool.query(
            'SELECT 1 FROM platform.record_holds WHERE let_go_at IS NULL',
          );
          assert.equal(open.rowCount, 3, 'the rollback wrote to the holds');
          assert.equal(
            await byHand(ended.unit, 'checked'),
            'moved',
            'a hire that ended during the rollback still has its unit',
          );
          assert.equal(
            await byHand(freed.unit, 'checked'),
            'moved',
            'a unit that stood free during the rollback is still held',
          );
          await w.move(UNIT, kept.unit, 'take_to_check');
          assert.equal(
            await byHand(kept.unit, 'checked'),
            'MODULE_RECORD_STILL_HELD',
            'the rollback lost a hold nothing happened to',
          );
          await press(kept.hire, 'end_hire', 'alreadyMoved');
          await press(kept.hire, 'check_done', 'move');
          // The hire whose unit was freed meanwhile can finish as well.
          assert.equal(
            (await w.review(HIRE, freed.hire, 'end_hire')).review.moveLines?.[0]
              ?.outcome,
            'wrongState',
          );
          await w.move(UNIT, freed.unit, 'hand_out');
          await press(freed.hire, 'end_hire', 'move');
          await press(freed.hire, 'check_done', 'move');
          assert.equal(await byHand(freed.unit, 'hand_out'), 'moved');
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

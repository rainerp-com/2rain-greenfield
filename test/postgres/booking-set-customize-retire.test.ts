// postgres-suite: postgres-72 (estimate 300 s)
/**
 * X17-S4b1 (docs/design-notes/X17-S4.md §2, §5, §6): a booking set built only
 * by Customize members, served through the merged X17-S3 writer and the
 * owner's record page: a confirmed 20-position group after retire, and the
 * resource blocks around a set. Control H6 is in
 * test/evidence/X17-S4B1.expected-red.json.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { bookingSetIds } from '../../packages/customization/src/index.js';
import {
  CONDITION,
  OPTION,
  blockFixture,
  retireSet,
  wideFixture,
} from '../helpers/booking-set-fixture.js';
import { setDay, withSetDispatch } from '../helpers/booking-set-dispatch.js';
import { DELIVERY, TRUCK } from '../helpers/resource-rows-fixture.js';

const ids = bookingSetIds(DELIVERY, 'crew');
const hours = (from: string, to: string, n: number) =>
  Object.fromEntries(
    Array.from({ length: n }, (_, i) => [
      ['start' + String(i), setDay + 'T' + from],
      ['end' + String(i), setDay + 'T' + to],
    ]).flat(),
  );
const live = (states: readonly string[] | undefined) =>
  !!states?.length && states.every((s) => s === 'hold' || s === 'confirmed');

test('confirmed 20-position set cancellable after retire', async () => {
  const w = wideFixture();
  const units = w.kinds.map(
    (kind, i) =>
      [
        kind === TRUCK ? 'custom_truck' : 'custom_technician',
        'P-' + String(i),
      ] as const,
  );
  await withSetDispatch(
    [...w.chain, w.calendar, w.crew],
    units,
    ['D-40'],
    async (d) => {
      const held = await d.approve('D-40', {
        bookingSet: ids.operationIds.hold,
        day: setDay,
        ...Object.fromEntries(
          units.map(([, name], i) => ['resource' + String(i), d.units[name]!]),
        ),
        ...hours('08:00', '09:00', 20),
      });
      assert.equal(held.status, 200, held.html.slice(-1600));
      const [groupId, states] = [...(await d.groups('D-40'))][0]!;
      assert.equal(states!.length, 20);
      const confirmed = await d.approve('D-40', {
        bookingSet: ids.operationIds.confirm,
        groupId: groupId!,
        day: setDay,
      });
      assert.equal(confirmed.status, 200, confirmed.html.slice(-1600));
      assert.deepEqual(
        (await d.groups('D-40')).get(groupId!),
        Array(20).fill('confirmed'),
      );
      await d.publish(retireSet(w.published));
      const page = await d.page('D-40');
      assert.ok(
        !page.includes(d.button(ids.operationIds.hold)),
        'a retired set still offers Hold',
      );
      assert.ok(
        page.includes(
          `<input type="hidden" name="groupId" value="${groupId!}"><button name="bookingSet" value="${ids.operationIds.cancel}">`,
        ),
        'the retired set must still offer Cancel Delivery crew on the confirmed group',
      );
      const cancelled = await d.approve('D-40', {
        bookingSet: ids.operationIds.cancel,
        groupId: groupId!,
        day: setDay,
      });
      assert.equal(cancelled.status, 200, cancelled.html.slice(-1600));
      assert.ok(!live((await d.groups('D-40')).get(groupId!)));
    },
  );
});

test('block-then-set, set-then-block and set retire keep the block', async () => {
  const b = blockFixture();
  const ready = (type: 'truck' | 'technician') => ({
    [CONDITION(type)]: OPTION(type, 'ready'),
  });
  const offline = (type: 'truck' | 'technician') => ({
    [CONDITION(type)]: OPTION(type, 'offline'),
  });
  await withSetDispatch(
    b.chain,
    [
      ['custom_truck', 'T-12', ready('truck')],
      ['custom_truck', 'T-14', offline('truck')],
      ['custom_technician', 'Bea', ready('technician')],
      ['custom_technician', 'Ivo', offline('technician')],
    ],
    ['D-32', 'D-33', 'D-34'],
    async (d) => {
      const review = (owner: string, truck: string, tech: string, at: string) =>
        d.post(owner, {
          bookingSet: ids.operationIds.hold,
          day: setDay,
          resource0: d.units[truck]!,
          resource1: d.units[tech]!,
          ...hours(
            at,
            at.replace(/^(\d\d)/u, (h) =>
              String(Number(h) + 1).padStart(2, '0'),
            ),
            2,
          ),
          review: 'yes',
        });
      const refused = (html: string) =>
        html.includes('No longer available. Choose another resource or time.');
      // Block-then-set: the Truck block was declared before the set.
      const first = await review('D-32', 'T-14', 'Bea', '08:00');
      assert.ok(refused(first.html), 'an offline truck passed the set review');
      assert.equal((await d.groups('D-32')).size, 0);
      // Set-then-block: the Technician block is declared after the set.
      await d.publish(b.technicianBlock);
      const second = await review('D-33', 'T-12', 'Ivo', '10:00');
      assert.ok(
        refused(second.html),
        'an offline technician passed the set review',
      );
      const fine = await d.approve('D-33', {
        bookingSet: ids.operationIds.hold,
        day: setDay,
        resource0: d.units['T-12']!,
        resource1: d.units['Bea']!,
        ...hours('10:00', '11:00', 2),
      });
      assert.equal(fine.status, 200, fine.html.slice(-1600));
      assert.equal((await d.groups('D-33')).size, 1);
      // Set retire keeps the block: the members still carry it.
      await d.publish(b.retire);
      const hold = async (role: string, unit: string) => {
        const owner = await d.world.read(
          'custom_delivery_work_order',
          d.owners['D-34']!,
        );
        try {
          const r = await d.world.invoke(
            'custom_delivery_work_order_' + role + '_hold',
            {
              recordId: d.owners['D-34']!,
              expectedRevision: owner.revision,
              arguments: {
                resourceId: d.units[unit]!,
                quantity: '1',
                interval: {
                  kind: 'time',
                  start: setDay + 'T14:00',
                  end: setDay + 'T15:00',
                },
              },
            },
          );
          return JSON.stringify(r);
        } catch (error) {
          return String((error as Error).message);
        }
      };
      for (const [role, unit] of [
        ['truck', 'T-14'],
        ['technician', 'Ivo'],
      ] as const)
        assert.match(await hold(role, unit), /resourceBlocked/u, unit);
      assert.match(await hold('truck', 'T-12'), /"state":"hold"/u);
    },
  );
});

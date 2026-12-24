// postgres-suite: postgres-148 (estimate 174 s)
/**
 * X17-S4b1 (docs/design-notes/X17-S4.md §2, §5, §6): a booking set built only
 * by Customize members, served through the merged X17-S3 writer and the
 * owner's record page: a resource block declared before the set, one declared after it,
 * and the set's retire, each keep blocked units out of the set.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { bookingSetIds } from '../../packages/customization/src/index.js';
import {
  CONDITION,
  OPTION,
  blockFixture,
} from '../helpers/booking-set-fixture.js';
import { setDay, withSetDispatch } from '../helpers/booking-set-dispatch.js';
import { DELIVERY } from '../helpers/resource-rows-fixture.js';

const ids = bookingSetIds(DELIVERY, 'crew');
const hours = (from: string, to: string, n: number) =>
  Object.fromEntries(
    Array.from({ length: n }, (_, i) => [
      ['start' + String(i), setDay + 'T' + from],
      ['end' + String(i), setDay + 'T' + to],
    ]).flat(),
  );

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

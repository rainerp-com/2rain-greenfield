// postgres-suite: postgres-119 (estimate 198 s)
/**
 * X17-S4b1 (docs/design-notes/X17-S4.md §2, §5, §6): a booking set built only
 * by Customize members, served through the merged X17-S3 writer and the
 * owner's record page: a confirmed 20-position group after retire. Control H6 is in
 * test/evidence/X17-S4B1.expected-red.json.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { bookingSetIds } from '../../packages/customization/src/index.js';
import { retireSet, wideFixture } from '../helpers/booking-set-fixture.js';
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

// postgres-suite: postgres-725 (estimate 260 s)
/**
 * KIND-COUNT-1: the example of the brief, to the number. Three small machines
 * in stock; one is booked by its name, another only asked for by kind.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { BY_KIND, KIND_STEPS } from '../helpers/kind-count-steps.js';
import { kindYard } from '../helpers/kind-count-world.js';
import { withProofWorld } from '../helpers/proof-world.js';
import { PUMP, SLOT } from '../helpers/several-units.js';

test('by name and by kind, one count', { timeout: 900_000 }, (t) =>
  withProofWorld('kind-count', KIND_STEPS('stop'), async (w) => {
    await w.clock('2027-06-01T09:00');
    const y = await kindYard(w);
    const [p1, p2, p3] = y.pumps as [string, string, string];
    const alder = await y.lineOf('Alder');
    const birk = await y.lineOf('Birk');
    const cedar = await y.lineOf('Cedar');

    await t.test('one by name, one by kind: 1 is free', async () => {
      assert.equal(await y.free(), 3);
      await alder.unit.hold(p1);
      await alder.unit.confirm();
      assert.equal(await y.free(), 2);
      assert.equal(await birk.asks.hold('1'), 'succeeded');
      assert.equal(await birk.asks.confirm(), 'succeeded');
      assert.equal(await y.free(), 1);
    });

    await t.test('the asked-for one cancelled: 2 are free', async () => {
      assert.equal(await birk.asks.cancel(), 'succeeded');
      assert.equal(await y.free(), 2);
      assert.equal(await birk.asks.hold('1'), 'succeeded');
      assert.equal(await birk.asks.confirm(), 'succeeded');
      assert.equal(await y.free(), 1);
    });

    await t.test('one is lost: 0 is free, and two are refused', async () => {
      assert.match(await cedar.asks.hold('2'), /booking\.classCapacityTaken/u);
      await w.move(PUMP, p3, 'report_lost');
      assert.equal(await y.free(), 0);
      assert.match(await cedar.asks.hold('1'), /booking\.classCapacityTaken/u);
      // By name the last one is as taken as by kind.
      await assert.rejects(cedar.unit.hold(p2), /booking\.classCapacityTaken/u);
    });

    await t.test('picked at the hand-over: by name, and out', async () => {
      assert.equal(await y.pieces(), '3/0');
      assert.equal(await birk.asks.choose(p2), 'succeeded');
      assert.equal(await y.live(birk.unit.line, BY_KIND), undefined);
      const named = await y.live(birk.unit.line, SLOT);
      assert.equal(named?.state, 'confirmed');
      assert.equal(await y.free(), 0);
      await w.clock('2027-06-10T09:30');
      await y.handOver(birk.unit.line, 'start');
      assert.equal(await y.pieces(), '2/1');
      assert.equal(await y.free('2027-06-11T09:00', '2027-06-12T09:00'), 0);
    });

    await t.test('back a day late: that day counts', async () => {
      await w.move(PUMP, p3, 'find');
      await w.clock('2027-06-13T08:00');
      // One is late, one was never handed over, one is found again.
      assert.equal(await y.free('2027-06-13T09:00', '2027-06-14T09:00'), 2);
      await y.handOver(birk.unit.line, 'return');
      assert.equal(await y.pieces(), '3/0');
      assert.equal(await y.free('2027-06-13T09:00', '2027-06-14T09:00'), 3);
    });
  }),
);

/**
 * LIST-BOOKING-1: the acts of booking pressed at the gateway, on PostgreSQL, each must left out once;
 * and the two worst faults of booking.md. A tool store: jobs take jigs, by name and by kind.
 *   ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH \
 *     node --import tsx --test docs/design-notes/behave/acts/booking/left-out.proof.ts
 * A line `PRESS act | value | how | what the program said` for each; the two faults are asserted.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import * as customize from '../../../../../packages/customization/src/index.js';
import * as stop from '../../../../../packages/customization/src/booking-slot-stop.js';
import * as moments from '../../../../../packages/customization/src/booking-slot-moments.js';
import * as exchange from '../../../../../packages/customization/src/booking-slot-exchange.js';
import * as losses from '../../../../../packages/customization/src/booking-slot-losses.js';
import * as down from '../../../../../packages/customization/src/booking-slot-pause.js';
import * as put from '../../../../../packages/customization/src/booking-slot-corrections.js';
import { composeSteps, type Step } from '../../../../../test/helpers/three-in-one-setup.js';
import { JIG, JIG_KIND, JIG_SLOT, JOB, jigSteps } from '../../../../../test/helpers/kind-count-steps.js';
import { type Json } from '../../../../../test/helpers/proof-names.js';
import { withRepairWorld } from '../../../../../test/helpers/proof2-repair-world.js';

const slotId = JIG_SLOT;
const also = (name: string, draft: (a: Json) => unknown): Step => ({ name, draft }) as Step;
const store: readonly Step[] = [
  // The shop is a box a person may leave empty here.
  ...jigSteps({ shops: true }).map((step) => ({ ...step, draft: (a: Json) => JSON.parse(JSON.stringify(step.draft(a as never)).replaceAll('"label":"Shop","type":"text","required":true', '"label":"Shop","type":"text"')) }) as Step),
];
/** One role cannot have both: its page has 24 buttons at most, and "by kind" brings five (a fault, booking.md). */
const byKindSteps = store;
const byNameSteps: readonly Step[] = [
  ...store.slice(0, 2),
  ...store.slice(3),
  also('dates', (a) => customize.draftSlotDates(customize.slotDatesTargets(a), { action: 'allowDates', slotId })),
  also('exchange', (a) => exchange.draftSlotExchange(exchange.slotExchangeTargets(a), { action: 'allowExchange', slotId } as never)),
  also('down', (a) => down.draftSlotPause(down.slotPauseTargets(a), { action: 'recordDownTime', slotId })),
  also('stop', (a) => stop.draftSlotStop(stop.slotStopTargets(a), { action: 'allowChargeStop', slotId })),
  also('collected', (a) => moments.draftSlotMoments(moments.slotMomentsTargets(a), { action: 'allowCollection', slotId })),
  also('put right', (a) => put.draftSlotCorrections(put.slotCorrectionsTargets(a), { action: 'allowCorrections', slotId })),
  also('lost', (a) => losses.draftSlotLosses(losses.slotLossesTargets(a), { action: 'allowLosses', slotId })),
];
const DAY = 86_400_000;
const civil = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 16);
const hours = (from: number, to: number) => ({ kind: 'time', start: civil(from), end: civil(to) });
const without = (args: Json, key: string) => Object.fromEntries(Object.entries(args).filter(([k]) => k !== key));

type World = Parameters<Parameters<typeof withRepairWorld>[2]>[0];
function tools(w: World) {
    const job = (name: string) => w.create(JOB, { name, shop: 'East' });
    const jig = (name: string) => w.create(JIG, { name, shop: 'East' });
    const op = (rest: string) => `${JOB}_jig_${rest}`;
    const booked = async (owner: string, bookingId?: string) => {
      const { rows } = await w.pool.query<{ b: string; r: number; s: string; slot: string }>(
        `SELECT f.booking_id::text AS b,f.revision AS r,f.state AS s,f.slot_id AS slot FROM platform.booking_commitments f JOIN platform.booking_owner_cursors o USING (owner_key)
          WHERE o.record_id=$1 AND ($2::uuid IS NULL OR f.booking_id=$2) ORDER BY (f.state IN ('hold','confirmed','inUse')) DESC LIMIT 1`,
        [owner, bookingId ?? null],
      );
      return rows[0]!;
    };
    const evidence = async (b: string, kind: string) =>
      (await w.pool.query<{ id: string; r: number }>(
        `SELECT DISTINCT ON (evidence_id) evidence_id::text AS id,revision AS r FROM platform.booking_use_revisions WHERE booking_id=$1 AND evidence_kind=$2 ORDER BY evidence_id,revision DESC`, [b, kind])).rows[0]!;
    const tryIt = async (owner: string, operation: string, args: Json, type = JOB) =>
      w.tried(operation, await w.onRecord(type, owner, args as never));
    /** Each value left out, then everything given. */
    const each = async (act: string, operation: string, owner: string, full: Json, more: [string, string, Json][] = [], type = JOB) => {
      for (const [value, how, args] of [...Object.keys(full).map((k): [string, string, Json] => [k, 'left out', without(full, k)]), ...more])
        console.log(`PRESS ${act} | ${value} | ${how} | ${(await tryIt(owner, operation, args, type)).slice(0, 150)}`);
      const said = await tryIt(owner, operation, full, type);
      console.log(`PRESS ${act} | nothing | left out (control) | ${said.slice(0, 150)}`);
      return said;
    };
    const pin = async (owner: string) => { const { b, r } = await booked(owner); return { bookingId: b, bookingRevision: r }; };
    /** Held from this moment, confirmed. */
    const taken = async (name: string, until = 3) => {
      const [j, g] = [await job(name), await jig(`${name} jig`)];
      assert.equal(await tryIt(j, op('hold'), { resourceId: g, quantity: '1', interval: { kind: 'now', end: civil(until) } }), 'succeeded');
      assert.equal(await tryIt(j, op('confirm'), await pin(j)), 'succeeded');
      return { j, g };
    };

    return { job, jig, op, booked, evidence, tryIt, each, pin, taken };
}

test('by name: each must left out at the gateway; fault 2', { timeout: 300_000 }, () =>
  withRepairWorld('list-booking-name', byNameSteps, async (w) => {
    const { job, jig, op, booked, evidence, tryIt, each, pin, taken } = tools(w);
    // ---- change the dates, cancel
    const a = await job('Gate');
    const g1 = await jig('J-1');
    assert.equal(await tryIt(a, op('hold'), { resourceId: g1, quantity: '1', interval: hours(5, 7) }), 'succeeded');
    const later = { ...(await pin(a)), interval: hours(5, 8) };
    await each('changeInterval', op('change_interval'), a, later, [
      ['start', 'left out', { ...later, interval: { kind: 'time', end: civil(8) } }],
      ['end', 'left out', { ...later, interval: { kind: 'time', start: civil(5) } }],
      ['end', 'empty', { ...later, interval: { ...hours(5, 8), end: '' } }],
      ['end', 'before the start', { ...later, interval: hours(5, 4) }],
      ['start', 'in the past', { ...later, interval: hours(-2, 8) }],
    ]);

    // ---- FAULT 2: the field that has to match stands on another page, is empty, and nobody says so
    await w.edit(JOB, a, { shop: '' });
    const refused = await tryIt(a, op('change_interval'), { ...(await pin(a)), interval: hours(5, 9) });
    console.log(`FAULT 2 | the shop of the job is empty, the dates are made longer | ${refused}`);
    assert.match(refused, /booking\.resourceIneligible/u);
    await w.edit(JOB, a, { shop: 'East' });
    assert.equal(await tryIt(a, op('change_interval'), { ...(await pin(a)), interval: hours(5, 9) }), 'succeeded');
    await each('cancel', op('cancel'), a, await pin(a)); // no reason: it goes through

    // ---- hand over, exchange, down, stop, collected, return
    const { j: b, g: g2 } = await taken('Fence');
    const yesterday = new Date(Date.now() - 90_000).toISOString();
    await each('start', op('start'), b, await pin(b), [
      ['reason', 'left out, an earlier time', { ...(await pin(b)), effectiveAt: yesterday }],
      ['effectiveAt', 'no time', { ...(await pin(b)), effectiveAt: 'soon' }],
      ['effectiveAt', 'tomorrow', { ...(await pin(b)), effectiveAt: new Date(Date.now() + DAY).toISOString(), reason: 'x' }],
      ['interval', 'given, not needed', { ...(await pin(b)), interval: hours(0, 9) }],
    ]);
    const g3 = await jig('J-3');
    await each('swap', op('exchange'), b, { ...(await pin(b)), replacementResourceId: g3 }, [
      ['replacementResourceId', 'empty', { ...(await pin(b)), replacementResourceId: '' }],
      ['replacementResourceId', 'the same one', { ...(await pin(b)), replacementResourceId: g2 }],
    ]);
    const pause = { ...(await pin(b)), pauseReason: 'serviceInterrupted' };
    await each('pause (down)', op('down'), b, pause, [['until', 'before the start', { ...pause, until: new Date(Date.now() - 20 * DAY).toISOString(), reason: 'x' }]]);
    await each('resume (works again)', op('works_again'), b, await pin(b));
    const { b: bookingId, r } = await booked(b);
    const pauseOf = await evidence(bookingId, 'pause');
    await each('correctActuals (down time off)', op('down_undo'), b, { bookingId, bookingRevision: r, evidenceId: pauseOf.id, evidenceRevision: pauseOf.r, void: true, reason: 'Wrong one' });
    const halt = { ...(await pin(b)), pauseReason: 'operatorRequested' };
    await each('pause (charge stops)', op('charge_stop'), b, halt);
    await each('resume (charged again)', op('charge_go_on'), b, await pin(b));
    await each('pause (collected)', op('collected'), b, { ...(await pin(b)), pauseReason: 'collected' });
    await each('return', op('return'), b, await pin(b), [
      ['returnedQuantity', 'nought', { ...(await pin(b)), returnedQuantity: '0' }],
      ['returnedQuantity', 'more than is out', { ...(await pin(b)), returnedQuantity: '2' }],
      ['returnedQuantity', 'no number', { ...(await pin(b)), returnedQuantity: 'all' }],
    ]);

    // ---- put right
    const { j: c } = await taken('Stair');
    assert.equal(await tryIt(c, op('start'), await pin(c)), 'succeeded');
    const own = await pin(c);
    const use = await evidence(own.bookingId, 'use');
    const right = { ...own, evidenceId: use.id, evidenceRevision: use.r, takeBack: true, reason: 'It never left' };
    await each('correctActuals (never happened)', op('correct'), c, right, [
      ['takeBack', 'false', { ...right, takeBack: false }],
      ['start', 'empty', { ...without(right, 'takeBack'), start: null }],
      ['start', 'what is recorded', { ...without(right, 'takeBack'), start: new Date(Date.now() - 400 * DAY).toISOString() }],
    ]);
    // a loss outside an action
    const { j: d } = await taken('Ramp');
    assert.equal(await tryIt(d, op('start'), await pin(d)), 'succeeded');
    console.log(`PRESS return (lost) | an action | not a step of one | ${await tryIt(d, op('lost'), { ...(await pin(d)), effectiveAt: new Date().toISOString() })}`);

  }),
);

test('by kind: each must left out at the gateway; fault 1', { timeout: 300_000 }, () =>
  withRepairWorld('list-booking-kind', byKindSteps, async (w) => {
    const { job, jig, op, tryIt, each, pin } = tools(w);
    const g1 = await jig('J-1');
    // ---- by kind
    const kind = await w.create(JIG_KIND, { name: 'Frame jig' });
    const free = [await jig('K-1'), await jig('K-2'), await jig('K-3')];
    const member = { resourceId: free[0]!, reason: 'Ours', asNow: true };
    await each('addMember', op('kind_add'), kind, member, [], JIG_KIND);
    for (const resourceId of free.slice(1)) assert.equal(await tryIt(kind, op('kind_add'), { ...member, resourceId }, JIG_KIND), 'succeeded');
    await each('removeMember', op('kind_remove'), kind, { ...member, resourceId: free[2]! }, [], JIG_KIND);
    const e = await job('Shed');
    const byKind = { resourceId: kind, quantity: '1', interval: hours(5, 7) };
    assert.match(await tryIt(e, op('kind_hold'), { ...byKind, quantity: '2' }), /booking\.kindNeedsLines/u);
    assert.equal(await tryIt(e, op('kind_hold'), byKind), 'succeeded');

    // ---- FAULT 1: the button "Change how many" on a record without lines refuses every answer
    const answers: [string, string][] = [];
    for (const quantity of ['0', '0.5', '1', '2', '3', '100000', '100001', '', 'one'])
      answers.push([quantity, await tryIt(e, op('kind_changecount'), { ...(await pin(e)), quantity })]);
    answers.push(['left out', await tryIt(e, op('kind_changecount'), await pin(e))]);
    for (const [n, said] of answers) console.log(`FAULT 1 | how many now: ${JSON.stringify(n)} | ${said.slice(0, 150)}`);
    assert.ok(answers.every(([, said]) => said !== 'succeeded'));
    const page = (composeSteps(byKindSteps) as unknown as { authored: { surfaces: { composition?: { actions?: { actionId: string; conditions: unknown; inputs: { label: string; required: boolean }[] }[] } }[] } }).authored
      .surfaces.flatMap((s) => s.composition?.actions ?? []).find((x) => x.actionId.endsWith('kind_changecount'));
    console.log(`FAULT 1 | the button on the page of the job | ${JSON.stringify(page && { conditions: page.conditions, inputs: page.inputs.map((i) => [i.label, i.required]) })}`);

    const pick = { ...(await pin(e)), resourceId: free[0]! };
    await each('chooseUnit', op('kind_choose'), e, pick, [['resourceId', 'not of the kind', { ...pick, resourceId: g1 }], ['resourceId', 'empty', { ...pick, resourceId: '' }]]);
  }),
);

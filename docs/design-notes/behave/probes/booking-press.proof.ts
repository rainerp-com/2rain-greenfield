/** PROOF-READ: “make a booking” through the application's gateway (above the SQL door), each must left out once. */
import test from 'node:test';
import { MAKE_BOOKING_TODAY } from '../../../../packages/postgres-provider/src/booking-make-behavior.js';
import { interval, visitWorld } from '../../../../test/helpers/booking-slot-ui-world.js';

test('each must left out at the gateway', { timeout: 300_000 }, async () => {
  const { world, unit } = await visitWorld('proof-read-booking');
  try {
    const visit = await world.create('custom_visit', { name: 'A visit' });
    const e = await unit('Lamp');
    const said = async (args: Record<string, unknown>) =>
      world.invoke('custom_visit_equipment_hold', { recordId: visit.recordId, expectedRevision: (await world.read('custom_visit', visit.recordId)).revision, arguments: args } as never)
        .then((r) => `succeeded ${JSON.stringify(r.capabilityResult).slice(0, 80)}`, (x: Error & { code?: string; cause?: Error }) => `${x.code ?? x.name}: ${x.message}${x.cause ? ` (${x.cause.message})` : ''}`);
    const full = { resourceId: e.recordId, quantity: '1', interval: interval('09:00', '10:00') };
    const declared = Object.fromEntries(MAKE_BOOKING_TODAY.always.flatMap((b) => b.needs ?? []).map((n) => [n.value, n.refusal]));
    const out = (key: string) => Object.fromEntries(Object.entries(full).filter(([k]) => k !== key));
    const cases: [string, string, Record<string, unknown>][] = [
      ['what', 'left out', out('resourceId')], ['what', 'empty', { ...full, resourceId: '' }], ['what', 'null', { ...full, resourceId: null }],
      ['quantity', 'left out', out('quantity')], ['quantity', 'empty', { ...full, quantity: '' }], ['quantity', 'nought', { ...full, quantity: '0' }],
      ['start', 'left out', { ...full, interval: { kind: 'time', end: full.interval.end } }], ['start', 'empty', { ...full, interval: { ...full.interval, start: '' } }], ['start', 'null', { ...full, interval: { ...full.interval, start: null } }],
      ['end', 'left out', { ...full, interval: { kind: 'time', start: full.interval.start } }], ['end', 'empty', { ...full, interval: { ...full.interval, end: '' } }],
      ['start and end', 'left out', out('interval')], ['nothing', 'left out (control)', full],
    ];
    for (const [value, how, args] of cases) console.log(`PRESS ${value} ${how} | declared ${declared[value] ?? (value === 'start' ? 'booking.invalidInterval' : '-')} | ${(await said(args)).slice(0, 170)}`);
  } finally { await world.close(); }
});

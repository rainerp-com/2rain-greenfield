// postgres-suite: postgres-800 (estimate 170 s)
/**
 * CHANGE-ACT: an action that is live asks for one more value of every kind, and
 * may demand it; and asks for it no more. On a record type that no code names,
 * with records that are there already, through Customize, the compiler, a go-live
 * and a press.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { DATE_TIME_VALUE_VERSION } from '../../packages/canonical-model/src/date-time-field.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { id, type Json } from '../helpers/record-follows-fixture.js';
import {
  type Company,
  field,
  oneCompany,
  ZORBLE,
} from '../helpers/taken-back-world.js';

const LONG = { timeout: 1_200_000 };
const f = (name: string) => id('field', `zorble_${name}`);
const BLUE = 'northstar.app:option.custom_zorble_tint_blue';
type Asked = Readonly<{ asks?: string[]; mustFill?: string[] }>;
/** What the actions ask for from now on, each of it. */
const asking = (of: Readonly<Record<string, Asked>>): Json => ({
  kind: 'extendLifecycle',
  entity: ZORBLE,
  states: [],
  transitions: [],
  asking: Object.entries(of).map(([action, { mustFill, asks }]) => ({
    action,
    asks: asks ?? mustFill ?? [],
    ...(mustFill && { mustFill }),
  })),
});
/** One value of every kind that a person fills in. */
const KINDS: readonly {
  readonly name: string;
  readonly add: Json | null;
  readonly value: ImmutableJsonValue;
}[] = [
  { name: 'note', add: field('Note'), value: 'said' },
  { name: 'tint', add: null, value: BLUE },
  { name: 'day', add: field('Day', { type: 'date' }), value: '2026-12-30' },
  { name: 'safe', add: field('Safe', { type: 'yesNo' }), value: false },
  { name: 'count', add: field('Count', { type: 'number' }), value: '0' },
  {
    name: 'weight',
    add: field('Weight', { type: 'decimal', scale: 2 }),
    value: '12.5',
  },
  {
    name: 'worth',
    add: field('Worth', {
      type: 'money',
      currency: { kind: 'fixed', code: 'CAD' },
    }),
    value: '3',
  },
  {
    name: 'load',
    add: field('Load', { type: 'quantity', scale: 1, unit: 'kg' }),
    value: '4.5',
  },
  { name: 'story', add: field('Story', { type: 'longText' }), value: 'long' },
  {
    name: 'moment',
    add: {
      kind: 'addDateTimeField',
      schemaVersion: 'northstar.date-time-field/v1',
      target: { kind: 'tenantRecordType', recordTypeId: ZORBLE },
      fieldId: id('field', 'zorble_moment'),
      label: 'Moment',
      required: false,
      zoneSource: { kind: 'perRecordIana', version: 'v1' },
    },
    value: {
      schemaVersion: DATE_TIME_VALUE_VERSION,
      civil: '2026-12-30T10:00',
      zone: 'America/Toronto',
    },
  },
];
const stands = async (a: Company, recordId: string) =>
  (await a.read(recordId)).values;

test(
  'a live action asks for a value of every kind, demands it, and asks no more',
  LONG,
  () =>
    oneCompany('action-asks', async (a) => {
      await a.makeZorbles();
      const old = await a.add({ name: 'Old' });
      await a.ship(
        {
          kind: 'changeSet',
          patches: [
            ...KINDS.flatMap(({ add }) => (add ? [add] : [])),
            {
              kind: 'extendLifecycle',
              entity: ZORBLE,
              states: [{ label: 'Dropped' }],
              transitions: [{ label: 'Drop', from: 'Open', to: 'Dropped' }],
            },
          ],
        },
        'a field of every kind, and a second action',
      );
      // Eight on the action that was there first, the others on the second one.
      const [first, second] = [KINDS.slice(0, 8), KINDS.slice(8)];
      await a.ship(
        asking({
          Close: { mustFill: first.map(({ name }) => f(name)) },
          Drop: { mustFill: second.map(({ name }) => f(name)) },
        }),
        'all of them have to be filled in',
      );
      for (const [action, kinds] of [
        ['close', first],
        ['drop', second],
      ] as const) {
        const all = Object.fromEntries(
          kinds.map(({ name, value }) => [name, value]),
        );
        const one = action === 'close' ? old : await a.add({ name: 'Second' });
        for (const { name } of kinds) {
          const { [name]: left, ...others } = all;
          assert.notEqual(left, undefined);
          for (const press of [others, { ...others, [name]: null }]) {
            const said = await a.press(one, action, press);
            assert.match(said, /“[^”]+” of .* has to be filled in/u, name);
            assert.match(said.toLowerCase(), new RegExp(`“${name}”`, 'u'));
          }
        }
        const before = await a.read(one);
        assert.equal(before.revision, 1, 'a refusal leaves nothing behind');
        assert.equal(await a.press(one, action, all), 'saved');
        const now = await stands(a, one);
        for (const { name } of kinds)
          assert.notEqual(now[f(name)] ?? null, null, name);
        // What stands on the record already counts.
        const had = await a.add({ name: 'Has it all', ...all });
        assert.equal(await a.move(had, action), 'saved');
      }
      // Two of eight are a must now, the others may stay empty.
      await a.ship(
        asking({
          Close: {
            asks: first.map(({ name }) => f(name)),
            mustFill: [f('note'), f('safe')],
          },
          Drop: {},
        }),
        'less is a must, and the other action asks for nothing',
      );
      const many = await a.add({ name: 'Many' });
      assert.match(await a.press(many, 'close', { note: 'x' }), /“Safe”/u);
      assert.match(
        await a.press(many, 'close', { note: '  ', safe: true }),
        /“Note”/u,
      );
      assert.equal(
        await a.press(many, 'close', { note: 'x', safe: true, count: '7' }),
        'saved',
      );
      const last = await a.add({ name: 'Last' });
      assert.notEqual(await a.press(last, 'drop', { story: 'x' }), 'saved');
      assert.equal(await a.move(last, 'drop'), 'saved');
      // Two releases later everything that was filled in is there still.
      assert.equal((await stands(a, old))[f('weight')], '12.50');
      // A step back asks again for what was asked before.
      await a.takeBack();
      const again = await a.add({ name: 'Again' });
      assert.match(await a.move(again, 'drop'), /has to be filled in/u);
    }),
);

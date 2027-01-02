/**
 * CHECK-JOIN-1: a record with stages of its own that lends something out, on
 * PostgreSQL: every way that the check gives through its two rows goes, and what
 * the rows shut is refused there. By hand, on a made-up type that no code names.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import type { WayStep } from '../../packages/canonical-model/src/config-walk.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import {
  entity,
  field,
  id,
  operation,
  relation,
} from '../helpers/config-made-up.js';
import { booksOf } from '../helpers/config-papers-world.js';
import {
  ALL_SET_UP,
  errand,
  outing,
  roleOf,
  windowRound,
} from '../helpers/config-rows.js';
import { pressWay, sayWay } from '../helpers/config-ways.js';
import {
  ConfigDriver,
  withConfigWorld,
  type ConfigWorld,
} from '../helpers/config-world.js';

type Values = Record<string, ImmutableJsonValue>;
const hour = (days: number) =>
  `${new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)}T10:00`;

for (const [name, only, release] of [
  ['lent while it is agreed, and released first', ['Agreed'], true],
  ['lent from the first day', ['Planned', 'Agreed'], false],
] as const)
  test(name, { timeout: 500_000 }, async (t) => {
    const design = outing(only, release);
    const report = checkConfig(design, ALL_SET_UP);
    const ways = [entity('outing'), entity('sled')].flatMap(
      (id) => report.ways.get(id) ?? [],
    );
    assert.ok(ways.length >= 5, 'nothing is found, with its ways');
    await withConfigWorld(
      `rows-${String(only.length)}`,
      design,
      hireRelease(design),
      async (at) => {
        const driver = new ConfigDriver(at, design, report, true);
        const make = async (type: string) => {
          const recordId = randomUUID();
          const said = await driver.invoke(
            driver.owner(),
            operation(`${type}_create`),
            {
              ...{ recordId, legalEntityId: COMPANY, relations: {} },
              values: { [field(`${type}_name`)]: `A ${type}` },
            },
            false,
          );
          assert.equal(said, 'succeeded');
          return recordId;
        };
        const pinned = async (owner: string): Promise<Values> => {
          const { rows } = await at.pool.query<{ id: string; r: number }>(
            `SELECT f.booking_id::text AS id, f.revision AS r
                 FROM platform.booking_commitments f JOIN platform.booking_owner_cursors o USING (owner_key)
                WHERE o.record_id = $1 AND f.slot_id = $2
                ORDER BY (f.state IN ('hold','confirmed','inUse')) DESC LIMIT 1`,
            [owner, roleOf('outing', 'sled')],
          );
          assert.ok(rows[0], 'nothing is lent');
          return { bookingId: rows[0].id, bookingRevision: rows[0].r };
        };
        const press = async (does: string, recordId: string) => {
          const local = does.split('custom_')[1]!;
          const type = local.split('_')[0]!;
          const { revision } = await at.world.read(`custom_${type}`, recordId);
          const interval = (until: number) => ({
            ...{ kind: 'now', end: hour(until) },
          });
          const given: Values | undefined = !local.includes('_sled_')
            ? undefined
            : local.endsWith('_hold')
              ? {
                  ...{ resourceId: await make('sled'), quantity: '1' },
                  interval: interval(2),
                }
              : {
                  ...(await pinned(recordId)),
                  ...(local.endsWith('_change_interval')
                    ? { interval: interval(4) }
                    : {}),
                };
          return driver.invoke(
            driver.owner(),
            does,
            {
              ...{ recordId, expectedRevision: revision },
              ...(given ? { arguments: given } : {}),
              ...(local.endsWith('_update')
                ? { patch: { [field(`${type}_name`)]: 'Another name' } }
                : {}),
            },
            false,
          );
        };
        const walk = async (way: readonly WayStep[]) => {
          const records = new Map<string, string>();
          for (const { act, record, entityId } of way) {
            if (act.makes) {
              records.set(record, await make(entityId.split('custom_')[1]!));
              continue;
            }
            const said = await press(act.actId, records.get(record)!);
            if (said !== 'succeeded') return `“${act.label}”: ${said}`;
          }
          return null;
        };
        const no: string[] = [];
        let steps = 0;
        for (const way of ways) {
          steps += way.length;
          const said = await walk(way);
          if (said) no.push(`${sayWay(way)}\n    ${said}`);
        }
        t.diagnostic(
          `${String(ways.length)} ways, ${String(steps)} steps, ${String(no.length)} refused`,
        );
        // What a row shuts: each is refused where the check says it is.
        const id = await make('outing');
        const sled = (does: string) => operation(`outing_sled_${does}`);
        const refused = async (what: string, does: string) => {
          const said = await press(does, id);
          t.diagnostic(`${what}: ${said.slice(0, 160)}`);
          if (said === 'succeeded') no.push(`${what}: it went`);
        };
        const goes = async (does: string) => {
          const said = await press(does, id);
          if (said !== 'succeeded') no.push(`${does}: ${said}`);
        };
        if (only.length === 1)
          await refused('held before it is agreed', sled('hold'));
        const end = operation('outing_action_end');
        await goes(operation('outing_action_agree'));
        await goes(sled('hold'));
        await refused('a second one is held', sled('hold'));
        await refused('taken back, and never handed over', sled('return'));
        // Without that word it would go, and what is held is called off later.
        if (release) await refused('over, while one is held', end);
        await refused('put away, while held', operation('outing_archive'));
        await goes(sled('confirm'));
        await refused('confirmed twice', sled('confirm'));
        await goes(sled('start'));
        await refused('called off, once handed over', sled('cancel'));
        await refused('over, while one is out', end);
        await goes(sled('return'));
        await goes(end);
        await refused('held once it is over', sled('hold'));
        assert.deepEqual(no, []);
      },
    );
  });

/** The owner is a worker from now on, and was one all year. */
async function works(at: ConfigWorld, driver: ConfigDriver): Promise<void> {
  const make = async (type: string, values: Values, relations: Values) => {
    const recordId = randomUUID();
    const named = (all: Values, kind: string) =>
      Object.fromEntries(
        Object.entries(all).map(([key, one]) => [
          id(`${kind}.${type}_${key}`),
          one,
        ]),
      );
    const said = await driver.invoke(
      driver.owner(),
      id(`operation.${type}_create`),
      {
        ...{ recordId, values: named(values, 'field') },
        relations: named(relations, 'relation'),
      },
      false,
    );
    assert.equal(said, 'succeeded', type);
    return recordId;
  };
  const party = await make('party', { number: 'W-1', name: 'Ada' }, {});
  await make(
    'party_role',
    { kind: id('option.worker'), status: id('option.active') },
    { party },
  );
  const owner = await driver.owner()((view) =>
    Promise.resolve(view.principalId as string),
  );
  await booksOf(at).trusted(
    ['SET LOCAL session_replication_role = replica', []],
    [
      `INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by,linked_at)
       VALUES (:scope,$1,$2,$3,$1,'2026-01-01T00:00:00Z')`,
      [owner, id('entity.party'), party],
    ],
  );
}
test(
  'a clock on a record with stages, and on its lines',
  {
    timeout: 500_000,
  },
  async (t) => {
    const design = errand();
    const report = checkConfig(design, ALL_SET_UP);
    const ways = ['errand', 'errand_lines'].flatMap(
      (one) => report.ways.get(entity(one)) ?? [],
    );
    assert.ok(ways.length >= 4, 'nothing is found, with its ways');
    await withConfigWorld(
      'rows-clock',
      design,
      hireRelease(design),
      async (at) => {
        const driver = new ConfigDriver(at, design, report, true);
        await works(at, driver);
        const press = async (does: string, recordId: string) => {
          if (does.endsWith('_clock_in'))
            return driver.invoke(driver.owner(), does, { recordId }, false);
          if (does.endsWith('_clock_out')) {
            const { rows } = await at.pool.query<{ id: string; r: number }>(
              `SELECT entry_id::text AS id, revision AS r FROM platform.time_entry_heads
                WHERE state = 'open'`,
            );
            const [mine] = rows;
            return driver.invoke(
              driver.owner(),
              does,
              {
                recordId,
                arguments: {
                  entryId: mine?.id ?? randomUUID(),
                  entryRevision: mine?.r ?? 1,
                },
              },
              false,
            );
          }
          const type = does.split('custom_')[1]!.split('_')[0]!;
          const { revision } = await at.world.read(`custom_${type}`, recordId);
          return driver.invoke(
            driver.owner(),
            does,
            { recordId, expectedRevision: revision },
            false,
          );
        };
        const make = async (type: string, parent?: string) => {
          const recordId = randomUUID();
          const said = await driver.invoke(
            driver.owner(),
            operation(`${type}_create`),
            {
              ...{ recordId, legalEntityId: COMPANY },
              values: parent
                ? { [field(`${type}_line_number`)]: '1' }
                : { [field(`${type}_name`)]: 'One' },
              relations: parent ? { [relation(`${type}_parent`)]: parent } : {},
            },
            false,
          );
          assert.equal(said, 'succeeded', type);
          return recordId;
        };
        const no: string[] = [];
        let steps = 0;
        for (const way of ways) {
          const records = new Map<string, string>();
          for (const { act, record, entityId, links } of way) {
            // An edit is pressed by `config-ways`; here the rows are.
            if (act.shows.length && !act.makes) continue;
            steps += 1;
            const type = entityId.split('custom_')[1]!;
            if (act.makes) {
              const [parent] = Object.values(links);
              records.set(
                record,
                await make(type, parent && records.get(parent)),
              );
              continue;
            }
            const said = await press(act.actId, records.get(record)!);
            if (said !== 'succeeded')
              no.push(`${sayWay(way)}\n    “${act.label}”: ${said}`);
          }
          // A person has one clock: the next way begins with none that runs.
          for (const [record, entityId] of new Map(
            way.map((step) => [step.record, step.entityId]),
          )) {
            const { rows } = await at.pool.query(
              `SELECT FROM platform.time_entry_heads WHERE state = 'open' AND record_id = $1`,
              [records.get(record)],
            );
            const type = entityId.split('custom_')[1]!;
            if (rows.length)
              assert.equal(
                await press(
                  operation(`${type}_clock_out`),
                  records.get(record)!,
                ),
                'succeeded',
              );
          }
        }
        t.diagnostic(
          `${String(ways.length)} ways, ${String(steps)} steps, ${String(no.length)} refused`,
        );
        const one = await make('errand');
        const refused = async (what: string, does: string) => {
          const said = await press(operation(does), one);
          t.diagnostic(`${what}: ${said.slice(0, 160)}`);
          if (said === 'succeeded') no.push(`${what}: it went`);
        };
        const goes = async (does: string) => {
          const said = await press(operation(does), one);
          if (said !== 'succeeded') no.push(`${does}: ${said}`);
        };
        await refused('clocked out, and never in', 'errand_clock_out');
        await goes('errand_action_begin');
        await goes('errand_clock_in');
        await refused('clocked in twice', 'errand_clock_in');
        await refused('home, while it runs', 'errand_action_come_home');
        await goes('errand_clock_out');
        await goes('errand_action_come_home');
        assert.deepEqual(no, []);
      },
    );
  },
);

test(
  'tasks of the stops of a round, whose street a check keeps filled',
  {
    timeout: 500_000,
  },
  async (t) => {
    const design = windowRound();
    const report = checkConfig(design, ALL_SET_UP);
    const ways = [...report.ways].flatMap(([of, all]) =>
      of.includes('custom_') ? all : [],
    );
    assert.ok(
      ways.some((way) => way.some(({ act }) => act.block === 'button')),
    );
    await withConfigWorld(
      'rows-round',
      design,
      hireRelease(design),
      async (at) => {
        const driver = new ConfigDriver(at, design, report, true);
        const no: string[] = [];
        for (const way of ways) {
          const said = await pressWay(at, driver, way);
          if (said) no.push(`${sayWay(way)}\n    ${said}`);
        }
        t.diagnostic(
          `${String(ways.length)} ways, ${String(ways.flat().length)} steps, ${String(no.length)} refused`,
        );
        assert.deepEqual(no, []);
      },
    );
  },
);

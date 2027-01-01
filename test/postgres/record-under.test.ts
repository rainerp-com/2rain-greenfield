// postgres-suite: postgres-873 (estimate 150 s)
/**
 * RECORD-TREE-5 on PostgreSQL: figures "with everything under it", which no line
 * of the program names a type of. A machine stands in a machine, a job on a
 * machine or in a job. Ana sees all; Ben is kept to his own jobs, and is not
 * shown what a machine was bought for. A part is never told as the whole.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { underFigureId } from '../../packages/canonical-model/src/record-under-source.js';
import { NS } from '../agent/agent-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import {
  clockOnJobs,
  entity,
  field,
  hide,
  ownJobs,
  PRICE,
  relation,
} from '../helpers/role-reads-fixture.js';
import {
  COMPANY,
  JOB,
  MACHINE,
  roleReadsWorld,
} from '../helpers/role-reads-world.js';
import type { Person } from '../helpers/time-clock-world.js';
import { compare, number } from '../helpers/view-condition-fixture.js';

const TREE = `${NS}:record_tree.custom_belongs_to`;
const under = (type: string, what: string) =>
  underFigureId(TREE, entity(type), what);
// As a design of a company holds it: an ID never comes to mean something else.
const VALUE =
  'northstar.under:figure.custom_belongs_to.custom_machines.of.custom_jobs_value';
const BOUGHT = under(MACHINE, PRICE);
const SOLD = under(MACHINE, field(`${MACHINE}_sell_price`));
const HOURS = under(MACHINE, 'hours');
const JOB_VALUE = under(JOB, field(`${JOB}_value`));
const JOB_HOURS = under(JOB, 'hours');
const view = (type: string, columns: readonly string[]) => ({
  kind: 'saveListView',
  surface: `${NS}:surface.${type}_list`,
  label: 'With all under it',
  columns: [`${NS}:list_column.${type}_list_name`, ...columns],
  sort: [],
  filters: [],
});
const link = (of: string, target: string, label: string) => ({
  kind: 'addLink',
  entity: entity(of),
  target: entity(target),
  label,
});

test('a record with everything under it', async (t) => {
  const w = await roleReadsWorld(
    'record-under',
    clockOnJobs,
    link(MACHINE, MACHINE, 'Inside'),
    link(JOB, JOB, 'Part of'),
    {
      kind: 'declareRecordTree',
      stands: 'yes',
      name: 'Belongs to',
      links: [
        relation(`${JOB}_machine`),
        relation(`${JOB}_part_of`),
        relation(`${MACHINE}_inside`),
      ],
    },
    ownJobs,
    hide(MACHINE, PRICE),
    view(MACHINE, [VALUE, BOUGHT, SOLD, HOURS]),
    view(JOB, [JOB_VALUE, JOB_HOURS]),
  );
  try {
    assert.equal(under(MACHINE, field(`${JOB}_value`)), VALUE);
    const machine = (name: string, more: object, inside?: string) =>
      w.made(MACHINE, { name, ...more }, inside ? { inside } : {});
    const loader = await machine('Loader', {
      purchase_price: '100',
      sell_price: '150',
    });
    const pump = await machine(
      'Pump',
      { purchase_price: '20.5', sell_price: '30' },
      loader,
    );
    await machine('Bare', {});
    const job = (
      name: string,
      value: string,
      at: Record<string, string>,
      who: Person,
    ) => w.made(JOB, { name, value }, { ...at, technician: who.worker });
    const top = await job('Top', '1.1', { machine: loader }, w.ana);
    const mid = await job('Mid', '2.2', { part_of: top }, w.ben);
    const low = await job('Low', '4.4', { part_of: mid }, w.ana);
    await job('Apart', '8.8', { machine: pump }, w.ben);
    await job('Loose', '16', {}, w.ana);

    /** What a person is told of each record by its name, the note after it. */
    const told = async (
      who: Person,
      type: string,
      figureId: string,
      more: object = {},
    ) =>
      Object.fromEntries(
        (await w.list(who, type, { engine: [figureId], ...more })).records.map(
          ({ values }) => [
            values[field(`${type}_name`)],
            [values[figureId], values[`${figureId}.note`]]
              .filter(Boolean)
              .join('; ') || null,
          ],
        ),
      );

    await t.test('a number, at any depth, across the types', async () => {
      assert.deepEqual(await told(w.ana, MACHINE, VALUE), {
        Loader: '16.5',
        Pump: '8.8',
        Bare: null,
      });
      assert.deepEqual(await told(w.ana, MACHINE, BOUGHT), {
        Loader: '120.5',
        Pump: '20.5',
        Bare: null,
      });
      assert.deepEqual(await told(w.ana, JOB, JOB_VALUE), {
        Top: '7.7',
        Mid: '6.6',
        Low: '4.4',
        Apart: '8.8',
        Loose: '16',
      });
    });

    await t.test('the hours, rounded once', async () => {
      /** Ana, clocked in on a job for so many seconds. */
      const worked = async (on: string, day: string, until: string) => {
        await w.clock(`2031-06-${day}T14:00:00Z`);
        const entry = await w.clockIn(w.ana, JOB, on);
        await w.clock(`2031-06-${day}T${until}Z`);
        await w.clockOut(
          w.ana,
          JOB,
          on,
          String(entry.entryId),
          Number(entry.revision ?? entry.entryRevision ?? 1),
        );
      };
      // 8,100 s, and twice 1,214 s, each 0.34 h by itself: 10,528 s are 2.92 h.
      await worked(top, '03', '16:15:00');
      await worked(mid, '04', '14:20:14');
      await worked(low, '05', '14:20:14');
      assert.deepEqual(await told(w.ana, JOB, JOB_HOURS), {
        Top: '2.92',
        Mid: '0.67',
        Low: '0.34',
        Apart: null,
        Loose: null,
      });
      assert.equal((await told(w.ana, MACHINE, HOURS)).Loader, '2.92');
      // A clock that still runs is in no sum.
      await w.clock('2031-06-06T14:00:00Z');
      await w.clockIn(w.ana, JOB, low);
      await w.clock('2031-06-06T15:00:00Z');
      assert.equal((await told(w.ana, MACHINE, HOURS)).Loader, '2.92');
      await w.settle();
      await w.clock(null);
      assert.equal((await told(w.ana, MACHINE, HOURS)).Loader, '3.92');
    });

    await t.test('compared and sorted, and never added up', async () => {
      const where = compare(
        { kind: 'engine', schemaVersion: 'v6', valueId: JOB_VALUE } as never,
        'greaterThan',
        number('6.6'),
      );
      const { records } = await w.list(w.ana, JOB, {
        engine: [JOB_VALUE],
        conditions: { where },
        sort: [{ fieldId: JOB_VALUE, direction: 'ascending' }],
      });
      assert.deepEqual(
        records.map(({ values }) => values[field(`${JOB}_name`)]),
        ['Top', 'Apart', 'Loose'],
      );
      assert.match(
        await w.said(
          w.list(w.ana, JOB, { engine: [JOB_VALUE], totals: [JOB_VALUE] }),
        ),
        /a list goes by a figure its engine declares/u,
        'what stands in two records was added up twice',
      );
    });

    /** The figures on the page of one record, as the part of a page asks. */
    const onPage = (who: Person, recordId: string, ...ids: string[]) =>
      w.run(who.actor, async (asked) =>
        (
          await w.world.runtime.figuresOfRecord(asked as never, {
            company: COMPANY,
            recordId,
            figureIds: ids,
          })
        ).map(
          ({ figure: { figureId }, state, values }) =>
            state ?? values[figureId],
        ),
      );
    await t.test('the page of one record says the same', async () => {
      // In the order of their IDs: hours, value of jobs, bought, sold.
      assert.deepEqual(
        await onPage(w.ana, loader, HOURS, VALUE, BOUGHT, SOLD),
        ['3.92', '16.5', '120.5', '180'],
      );
      assert.deepEqual(await onPage(w.ana, mid, JOB_VALUE), ['6.6']);
      assert.deepEqual(await onPage(w.ana, low, JOB_VALUE), ['4.4']);
    });

    await t.test('kept to their own, or a hidden field: nothing', async () => {
      // Of a machine Ben may see all, but not every job on it.
      for (const [type, id] of [
        [MACHINE, VALUE],
        [MACHINE, HOURS],
        [JOB, JOB_VALUE],
        [JOB, JOB_HOURS],
        [MACHINE, BOUGHT],
      ] as const)
        assert.match(
          await w.said(told(w.ben, type, id)),
          /a list goes by a figure its engine declares/u,
          `a part of the sum was told: ${id}`,
        );
      assert.deepEqual(
        await onPage(w.ben, loader, HOURS, VALUE, BOUGHT, SOLD),
        ['withheld', 'withheld', 'withheld', '180'],
      );
      // What he may see every record of, he is told whole.
      assert.equal((await told(w.ben, MACHINE, SOLD)).Loader, '180');
    });

    await t.test('without one list, each in turn, no other value', async () => {
      const { asked } = await oneListAway({
        admin: w.admin,
        gateway: w.world.runtime.queryGateway,
        run: (work) => w.run(w.ana.actor, (seen) => work(seen as never)),
        company: COMPANY,
      });
      assert.deepEqual(
        asked,
        [HOURS, VALUE, BOUGHT, SOLD, JOB_HOURS, JOB_VALUE].sort(),
      );
    });

    await t.test('an archived record counts, and that is said', async () => {
      await w.act(w.ana, JOB, 'archive', low);
      assert.deepEqual(await told(w.ana, JOB, JOB_VALUE), {
        Top: '7.7; 4.4 of it on archived records',
        Mid: '6.6; 4.4 of it on archived records',
        Apart: '8.8',
        Loose: '16',
      });
      assert.equal(
        (await told(w.ana, JOB, JOB_HOURS)).Mid,
        '1.67; 1.34 h of it on archived records',
      );
    });

    await t.test('a new record counts at once', async () => {
      const before = await told(w.ana, MACHINE, VALUE);
      assert.equal(before.Pump, '8.8');
      const extra = await job('Late', '0.05', { machine: pump }, w.ana);
      assert.equal((await told(w.ana, MACHINE, VALUE)).Pump, '8.85');
      assert.equal(
        (await told(w.ana, MACHINE, VALUE)).Loader,
        '16.55; 4.4 of it on archived records',
      );
      assert.deepEqual(await onPage(w.ana, extra, JOB_VALUE), ['0.05']);
    });
  } finally {
    await w.close();
  }
});

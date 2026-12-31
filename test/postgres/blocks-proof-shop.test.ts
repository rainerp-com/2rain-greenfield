// postgres-suite: postgres-910 (estimate 240 s)
/**
 * BLOCKS-PROOF-1 (i), (j), (k): the cooper's workshop of `blocks-proof-shop.ts`
 * on PostgreSQL, set up through Customize alone. Every figure is worked out by
 * hand first. What cannot be set up is asserted as it is refused today.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { CompanyAnswer } from '../../packages/canonical-model/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  CASK,
  COOPER,
  HOURS_LIST,
  KIND,
  PART,
  SHOP,
  TASK,
} from '../helpers/blocks-proof-shop.js';
import { N, field } from '../helpers/proof-names.js';
import { withCompany } from '../helpers/proof3-world.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
type Done = Extract<CompanyAnswer, { outcome: 'done' }>;

test('a workshop of blocks alone', { timeout: 900_000 }, (t) =>
  withCompany('blocks-proof-shop', SHOP, async ({ w, company: c }) => {
    const ask = async (id: string, answers = {}) => {
      const answer = await c.app.runtime.entry.run(MANAGER, async (view) => {
        const asked = await c.app.runtime.companyQueries(view as never);
        return asked.ask({ plan: asked.of(id), company: COMPANY, answers });
      });
      assert.equal(answer.outcome, 'done', JSON.stringify(answer));
      return (answer as Done).rows;
    };
    await c.seat('manager', 'Ada');
    let last = Date.parse('2026-05-04T08:00:00Z');
    /** So many minutes of the signed-in person on a part. */
    const clocked = async (id: string, minutes: number) => {
      const now = (instant: number) =>
        c.pool.query(
          `CREATE OR REPLACE FUNCTION north_star_internal.time_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT '${new Date(instant).toISOString()}'::timestamptz $$`,
        );
      await now((last += 60_000));
      const entry = (await c.press(`${PART}_clock_in`, { recordId: id }))
        .capabilityResult as { entryId: string; revision: number };
      await now((last += minutes * 60_000));
      await c.press(`${PART}_clock_out`, {
        recordId: id,
        arguments: { entryId: entry.entryId, entryRevision: entry.revision },
      });
    };
    const cask = (
      name: string,
      kind: string,
      hours: string,
      material: string,
    ) =>
      c.create(
        CASK,
        { name, quoted_hours: hours, quoted_material: material },
        { kind },
      );
    const part = async (
      of: string,
      name: string,
      planned: readonly [hours: string, material: string],
      so_far: string,
      done: string,
      minutes = 0,
    ) => {
      const id = await c.create(
        PART,
        {
          name,
          planned_hours: planned[0],
          cost_of_an_hour: '40',
          planned_material: planned[1],
          material_so_far: so_far,
          done_percent: done,
        },
        { cask: of },
      );
      if (minutes) await clocked(id, minutes);
      return id;
    };
    const amount = async (type: string, id: string, name: string) =>
      Number(await c.value(type, id, name)).toFixed(2);
    const [firkin, butt] = [
      await c.create(KIND, { name: 'Firkin' }),
      await c.create(KIND, { name: 'Butt' }),
    ];

    await t.test(
      '(k) what a part, a cask and all casks beside each other will have cost in the end',
      async () => {
        const one = await cask('Butt 1', butt, '15', '400');
        const two = await cask('Butt 2', butt, '2', '20');
        // 6 h at 40.00 and 200.00 paid for half of the work: 880.00.
        const staves = await part(
          one,
          'Staves',
          ['10', '300'],
          '200',
          '50',
          360,
        );
        // Not begun: as planned, 5 h at 40.00 and 100.00.
        const hoops = await part(one, 'Hoops', ['5', '100'], '0', '0');
        // Done, for less: 1 h at 40.00 and 10.00.
        const lid = await part(two, 'Lid', ['2', '20'], '10', '100', 60);
        for (const [id, planned, far, end] of [
          [staves, '700.00', '440.00', '880.00'],
          [hoops, '300.00', '0.00', '300.00'],
          [lid, '100.00', '50.00', '50.00'],
        ] as const) {
          assert.equal(await amount(PART, id, 'planned_cost'), planned);
          assert.equal(await amount(PART, id, 'cost_so_far'), far);
          assert.equal(await amount(PART, id, 'expected_in_the_end'), end);
        }
        assert.equal(await amount(CASK, one, 'planned'), '1000.00');
        assert.equal(await amount(CASK, one, 'hours'), '6.00');
        await c.move(CASK, one, 'agree');
        await c.move(CASK, two, 'agree');
        // TODAY WRONG: approved and live, the query ends in an error of the
        // program until some list of the company shows the same hours.
        await assert.rejects(
          ask('casks-side-by-side'),
          /Cannot read properties of undefined \(reading 'rests'\)/u,
        );
        await w.ship([HOURS_LIST]);
        const rows = (await ask('casks-side-by-side')).map(
          ({ titles, values: v }) => [
            titles.cask,
            ...[v.planned, v.far, v.end, v.over].map((one) =>
              Number(one).toFixed(2),
            ),
          ],
        );
        assert.deepEqual(rows, [
          ['Butt 1', '1000.00', '440.00', '1180.00', '180.00'],
          ['Butt 2', '100.00', '50.00', '50.00', '-50.00'],
        ]);
      },
    );

    await t.test(
      '(i) a quote beside finished work of its kind: too few hours or too little material are told',
      async () => {
        // 8 h and 100.00, 12 h and 140.00: usually 10 h and 120.00.
        for (const [name, material, minutes] of [
          ['Firkin 1', '100', 480],
          ['Firkin 2', '140', 720],
        ] as const) {
          const id = await cask(name, firkin, '10', '120');
          await part(id, 'All of it', ['10', '120'], material, '100', minutes);
          await c.move(CASK, id, 'agree');
          await c.move(CASK, id, 'finish');
        }
        await cask('Firkin 3', firkin, '7', '100');
        // Exactly four fifths of the hours is not too few.
        await cask('Firkin 4', firkin, '8', '90');
        await cask('Firkin 5', firkin, '10', '120');
        // No butt is finished: nothing to compare with, and nothing is told.
        await cask('Butt 3', butt, '1', '1');
        const rows = (await ask('low-quotes')).map(({ titles, values: v }) => [
          titles.cask,
          v.what,
          v.casks,
        ]);
        assert.deepEqual(rows.sort(), [
          ['Firkin 3', '7.00 hours, usually 10.00', '2'],
          ['Firkin 4', 'material 90.00, usually 120.00', '2'],
        ]);
      },
    );

    await t.test(
      '(j) people are suggested for a task by the score the company wrote',
      async () => {
        const option = (type: string, name: string, label: string) =>
          `${N}option.${type}_${name}_${label}`;
        const cooper = (
          name: string,
          can: string,
          years: string,
          away?: string,
        ) =>
          c.create(COOPER, {
            name,
            can_do: option(COOPER, 'can_do', can),
            years,
            ...(away && { away_until: away }),
          });
        const ada = await cooper('Ada', 'hoops', '2');
        await cooper('Bo', 'staves', '9');
        await cooper('Cy', 'hoops', '4');
        await cooper('Dee', 'hoops', '6', '2026-06-02');
        const task = (name: string, day: string, links = {}) =>
          c.create(
            TASK,
            { name, needs: option(TASK, 'needs', 'hoops'), on: day },
            links,
          );
        await task('Taken', '2026-06-02', { given_to: ada });
        const open = await task('Open', '2026-06-02');
        const later = await task('Later', '2026-06-03');
        const best = async (id: string) =>
          (await ask('whom-to-ask', { task: id })).map(
            ({ titles, values: v }) => [titles.person, v.score, v.why],
          );
        assert.deepEqual(await best(open), [
          ['Cy', '70', '50 + 20 - 0'],
          ['Ada', '40', '50 + 10 - 20'],
          ['Bo', '30', '0 + 30 - 0'],
        ]);
        // The next day Dee is back and nobody has a task yet.
        assert.deepEqual(
          (await best(later)).map(([name, score]) => [name, score]),
          [
            ['Dee', '80'],
            ['Cy', '70'],
            ['Ada', '60'],
            ['Bo', '30'],
          ],
        );
      },
    );
    void field;
  }),
);

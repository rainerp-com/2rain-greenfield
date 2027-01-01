// postgres-suite: postgres-895 (estimate 150 s)
/**
 * STANDING-YES-1, slice 4, on PostgreSQL: one supplier's bill is booked as paid, whole,
 * by a company's own program under a standing yes; and by a person at the same button.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { workflowEngines } from '../../packages/postgres-provider/src/workflow-acts.js';
import { COMPANY } from '../agent/agent-world.js';
import { PARTY_ACCOUNT } from '../helpers/bank-file-designs.js';
import { openedRecordKey } from '../../packages/runtime/src/opened-record-run.js';
import {
  BILL_TYPE,
  booksAuthored,
  PAYMENT_TYPE,
  supplierTypes,
  type Json,
} from '../helpers/monthly-books-designs.js';
import { withMonthlyBooks } from '../helpers/monthly-books-world.js';
import { changed } from '../helpers/part-for-record-designs.js';
import { changedAccount, partyAccount } from '../helpers/pay-file-designs.js';
import { standingOver, type YesTerms } from '../helpers/standing-yes-world.js';
import { deskOver } from '../helpers/workflow-flow-desk.js';
import { J, NUDGE, nudgesFor } from '../helpers/workflow-prepared-world.js';

const PAY = 'northstar.steps:act.pay_whole';
/** “Up to 100.00 each, and 150.00 and 5 a day.” */
const TERMS: YesTerms = {
  most_count: 5,
  measure: 'total',
  currency: 'CAD',
  most_one: 10_000,
  most_day: 15_000,
};

test(
  'a supplier’s bill is booked as paid by itself, whole and once, up to what was signed',
  { timeout: 900_000 },
  async () => {
    const authored = booksAuthored([
      supplierTypes(),
      NUDGE,
      partyAccount(),
      changedAccount(),
    ]);
    await withMonthlyBooks(
      'standing-pays',
      [],
      async (w) => {
        const url = new URL(w.databaseUrl);
        const connection = {
          user: url.username,
          host: url.hostname,
          port: Number(url.port),
          database: url.pathname.slice(1),
        };
        const desk = await deskOver(
          w.app.runtime,
          { ...w.connection, compiledApplication: w.compiledApplication },
          connection,
          w.pool,
          ['nudge'],
          (before) => ({ authored: before.reduce<Json>(changed, authored) }),
        );
        const [day] = (
          await w.pool.query<{ day: string; account: string }>(
            'SELECT current_date::text AS day',
          )
        ).rows;
        const cash = w.accounts.get(`${COMPANY} 1010`)!;
        const made = nudgesFor({
          pay: {
            act: PAY,
            of: BILL_TYPE,
            answers: { day: day!.day, account: cash },
          },
          which: { act: PAY, of: BILL_TYPE, answers: { day: day!.day } },
        });
        await desk.automate(made);
        const y = await standingOver(desk, connection, w.pool, {
          asker: `workflow:${made.workflowId}`,
          rights: 'manager',
        });
        const done = async (what: string, bill: string, faults = 0) => {
          const at = await y.nudge(what, bill);
          await y.pass();
          assert.equal(y.faults.splice(0).length, faults);
          return { at, seen: await y.ask(at) };
        };
        const bills = async () =>
          Object.fromEntries(
            (await w.documents(BILL_TYPE)).map((one) => [
              one.name,
              one.balance,
            ]),
          );
        try {
          // The keys of its parts are the same in the database as in the program.
          const some = randomUUID();
          const { rows } = await w.pool.query<{ key: string }>(
            "SELECT north_star_internal.opened_key($1,'settled record')::text AS key",
            [some],
          );
          assert.equal(rows[0]!.key, openedRecordKey(some, 'settled record'));

          const supplier = await w.supplier('Marsh Lane');
          await y.signed(PAY, TERMS);
          const rent = await w.bill(supplier, 'Rent', '80');
          const before = await w.books();
          const one = await done('pay', rent);
          assert.equal(one.seen?.state, 'done', J(one.seen));
          assert.deepEqual([one.seen.figure, one.seen.sum], ['8000', '8000']);
          assert.equal((await bills()).Rent, '0');
          const after = await w.books();
          assert.equal(
            Number(after['1010'] ?? 0) - Number(before['1010'] ?? 0),
            -8000,
          );
          assert.equal(Number(after['2000']) - Number(before['2000']), 8000);
          const payments = async () => (await w.documents(PAYMENT_TYPE)).length;
          assert.equal(await payments(), 1);
          // Every part of it says who did it, who answers, and under which use.
          const grants = async () =>
            (
              await w.pool.query<{ n: number; robot: boolean; one: boolean }>(
                `SELECT count(*)::int AS n, bool_and(g.principal_id=a.robot_principal_id AND g.human_id=a.holder_principal_id) AS robot, count(DISTINCT q.proposal_id)=1 AS one
                   FROM platform.open_item_approval_grants g JOIN platform.standing_yes_asks q ON q.used_lease=g.standing_ask JOIN platform.standing_authorities a USING (authority_id) WHERE g.invocation_id IS NOT NULL`,
              )
            ).rows[0];
          assert.deepEqual(await grants(), { n: 2, robot: true, one: true });

          // It is paid once: asked again, nothing is left to pay.
          const twice = await done('pay', rent);
          assert.match(String(twice.seen?.why), /^The act itself refused/u);
          assert.equal(await payments(), 1);

          // Above the limit, and above the day, nothing of it stays.
          const phone = await w.bill(supplier, 'Phone', '120');
          const above = await done('pay', phone);
          assert.equal(
            above.seen?.why,
            'CAD 120.00 is above 100.00, the most for one.',
          );
          const water = await w.bill(supplier, 'Water', '71');
          const more = await done('pay', water);
          assert.match(
            String(more.seen?.why),
            /^CAD 151\.00 that day would be above 150\.00/u,
          );
          assert.deepEqual(
            [(await bills()).Phone, (await bills()).Water, await payments()],
            ['120', '71', 1],
          );
          // Which of two accounts it leaves only who knows says.
          await y.signed(PAY, { ...TERMS, most_day: 90_000 });
          const power = await w.bill(supplier, 'Power', '10');
          const open = await done('which', power, 1);
          assert.equal(open.seen?.state, 'waits', J(open.seen));
          assert.equal(await payments(), 1);

          // Two wishes for one bill, answered at the same moment: it is paid once.
          const twin = await w.bill(supplier, 'Twin', '10');
          const both = [await y.nudge('pay', twin), await y.nudge('pay', twin)];
          await Promise.all([y.pass(), y.pass()]);
          y.faults.splice(0);
          await y.pass();
          const ends = await Promise.all(both.map((at) => y.ask(at)));
          assert.equal(
            ends.filter((one) => one?.state === 'done').length,
            1,
            J(ends),
          );
          assert.equal((await bills()).Twin, '0');
          assert.equal(await payments(), 2);

          // Who took over the pages pays another bill under this yes: the day sees
          // which one the payment was used on.
          const { prepared } = y.host;
          Object.assign(y.host, {
            prepared: {
              read: (
                view: never,
                act: string,
                thing: object,
                ...rest: [never, never, never]
              ) =>
                prepared.read(
                  view,
                  act,
                  { ...thing, recordId: water } as never,
                  ...rest,
                ),
            },
          });
          y.faults.splice(0);
          const other = await done('pay', power);
          Object.assign(y.host, { prepared });
          assert.equal(other.seen?.why, 'It would also change another record.');
          assert.deepEqual(
            [(await bills()).Power, (await bills()).Water, await payments()],
            ['10', '71', 2],
          );

          // A person at the same button: read, booked, and gone the second time.
          const look = (view: never, recordId: string) =>
            prepared.read(
              view,
              PAY,
              { entityId: BILL_TYPE, recordId, company: COMPANY, rowId: null },
              { day: day!.day, account: cash },
              {},
              { filled: true, search: {} },
            );
          const press = () =>
            y.as('manager', async (_, view) => {
              const seen = await look(view as never, phone);
              if (seen.kind !== 'review') return seen;
              assert.match(J(seen.parts), /1010 Bank/u);
              assert.match(J(seen.parts), /120\.00/u);
              assert.equal((await bills()).Phone, '120', 'a look is no act');
              return seen.run({
                requestKey: randomUUID(),
                proof: null,
                carry: null,
                stillAgreed: () => true,
              });
            });
          assert.equal((await press()).kind, 'done');
          assert.equal((await bills()).Phone, '0');
          assert.equal((await press()).kind, 'refused');
          assert.equal(await payments(), 3);
          assert.equal((await grants())?.n, 4);

          // What the company warns of before a payment stops the program, and the
          // person who is asked instead reads it: at the wish, and at the button.
          const moved = await w.supplier('Moved Lane');
          const party = await w.world.invoke('party_update', {
            recordId: moved,
            expectedRevision: 1,
            patch: { [PARTY_ACCOUNT]: '00002 543' },
          } as never);
          assert.equal(party.outcome, 'succeeded', J(party));
          const lamp = await w.bill(moved, 'Lamp', '12');
          const held = await done('pay', lamp);
          assert.match(String(held.seen?.why), /a warning/u);
          const WARNING =
            /^“Bank account” of .* was changed on .* You can still confirm\.$/u;
          const first = (parts: readonly { readonly kind: string }[]) =>
            (
              parts.findLast(({ kind }) => kind === 'follows') as unknown as {
                readonly sentences: readonly string[];
              }
            ).sentences[0]!;
          await y.as('manager', async (answers, view) => {
            const seen = await look(view as never, lamp);
            assert.ok(seen.kind === 'review', J(seen));
            assert.match(first(seen.parts), WARNING);
            const wish = await workflowEngines(answers, prepared as never)
              .find(({ kind }) => kind === 'sayYes')!
              .read(
                view,
                {
                  entityId: BILL_TYPE,
                  recordId: lamp,
                  company: COMPANY,
                  rowId: held.at,
                },
                {},
                { filled: true, search: {} },
              );
            assert.ok(wish.kind === 'review', J(wish));
            assert.match(first(wish.parts), WARNING);
          });
          assert.equal((await bills()).Lamp, '12');
        } finally {
          await y.close();
        }
      },
      { authored },
    );
  },
);

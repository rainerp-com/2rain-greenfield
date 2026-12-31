// postgres-suite: postgres-864 (estimate 45 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { withOutsideRows } from '../helpers/outside-rows-world.js';

// BATCH-296: a rule books a line (BANK-RULES-1) that a connection brought (BANK-LINK-1).
// Neither lane had both. The one who made the line may not take it back from under what
// was made of it, and an equal payment is one more. Invented names and figures.

const dayOf = (back: number) =>
  new Date(Date.now() - back * 86_400_000).toLocaleDateString('en-CA', {
    timeZone: 'America/Edmonton',
  });

test(
  'a line of a connection that something was made of',
  { timeout: 600_000 },
  async (t) => {
    await withOutsideRows('batch-296-joined', async (w) => {
      const { id, account } = await w.company({ '1000': 'cash' });
      const service = w.services.open('ACC-296');
      const feed = await w.connect(id, {
        accountId: account['1000']!,
        accountThere: 'ACC-296',
        fromDay: dayOf(40),
      });
      const standing = async () => [...(await w.standing(w.owner, id))].sort();
      const lines = async () =>
        (
          await w.pool.query<{ line_id: string; words: string }>(
            'SELECT line_id, words FROM platform.bank_lines WHERE live',
          )
        ).rows;
      const idOf = async (words: string) =>
        (await lines()).find((one) => one.words === words)!.line_id;
      const written = async () =>
        (
          await w.pool.query<{ entries: string; makes: string }>(
            `SELECT (SELECT count(*) FROM platform.ledger_entries)::text AS entries,
               (SELECT count(*) FROM platform.row_makes WHERE live)::text AS makes`,
          )
        ).rows[0]!;
      /** The note that the act "Book" keeps of a line, alone: the match and the entry that
       * must stand beside it are asked at commit (`bank_make_tied`) and have their own tests. */
      const made = async (line: string, books: boolean) => {
        const client = await w.pool.connect();
        try {
          await client.query('BEGIN');
          await client.query('SET LOCAL session_replication_role = replica');
          await client.query(
            `INSERT INTO platform.row_makes(tenant_id, environment_id, company_id, make_id, thing, row_key, source_id,
               record_type_id, record_id, books, rule_id, rule, proof, by_itself, release_id, principal_id, request_id)
             VALUES ($1,$2,$3,$4,'northstar.bank:thing.line',$5,'northstar.bank:source.lines','made.up:entity.slip',$6,$7,
               'made_up', '{}', '{}', false, $8, $9, $10)`,
            [
              ...w.ids,
              id,
              randomUUID(),
              line,
              randomUUID(),
              books,
              w.at.release,
              w.owner,
              randomUUID(),
            ],
          );
          await client.query('COMMIT');
        } finally {
          client.release();
        }
      };
      const move = (number: string, value: number, words: string) => ({
        number,
        day: dayOf(9),
        value,
        words,
      });

      await t.test(
        'two equal payments of one day stay two, also when the first is booked',
        async () => {
          service.put(move('p-1', -4_000, 'Parking'));
          await w.pass();
          await made(await idOf('Parking'), true);
          service.put(move('p-2', -4_000, 'Parking'));
          await w.pass(feed);
          const two = [
            `${dayOf(9)} -40.00 Parking`,
            `${dayOf(9)} -40.00 Parking`,
          ];
          assert.deepEqual(await standing(), two);
          await w.pass(feed);
          assert.deepEqual(await standing(), two);
          assert.deepEqual(await w.lost(), []);
        },
      );

      await t.test(
        'the service says another amount, or takes it back: the line stays, its row waits, nothing is booked anew',
        async () => {
          service.put(
            move('b-1', -1_500, 'Booked'),
            move('b-2', -2_500, 'Asked for its slip'),
            move('b-3', -3_500, 'Free'),
          );
          await w.pass(feed);
          await made(await idOf('Booked'), true);
          await made(await idOf('Asked for its slip'), false);
          const before = await written();
          service.put(
            move('b-1', -1_600, 'Booked'),
            move('b-2', -2_600, 'Asked for its slip'),
            move('b-3', -3_600, 'Free'),
          );
          await w.pass(feed);
          const now = [
            `${dayOf(9)} -15.00 Booked`,
            `${dayOf(9)} -25.00 Asked for its slip`,
            `${dayOf(9)} -36.00 Free`,
            `${dayOf(9)} -40.00 Parking`,
            `${dayOf(9)} -40.00 Parking`,
          ];
          assert.deepEqual(await standing(), now);
          const waits = async () =>
            (await w.outside(id))
              .filter(({ stand }) => stand === 'waits')
              .map(({ words, why }) => `${words}: ${String(why)}`)
              .sort();
          assert.deepEqual(await waits(), [
            'Asked for its slip: held',
            'Booked: held',
          ]);
          service.takeBack('b-1', 'b-2');
          await w.pass(feed);
          assert.deepEqual(await standing(), now);
          assert.deepEqual(await waits(), [
            'Asked for its slip: held',
            'Booked: held',
          ]);
          assert.deepEqual(await written(), before);
        },
      );
    });
  },
);

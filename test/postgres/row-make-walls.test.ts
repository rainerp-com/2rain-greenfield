// postgres-suite: postgres-924 (estimate 90 s)
/**
 * BANK-RULES-1: what the database itself holds of a make, whoever asks: a row is
 * booked once, a make stands only with what it names and goes only with it, it is kept
 * for a record made just now alone, and nobody is told of a type or a company that is
 * not theirs to read.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  NS,
  type Json,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { rowMakePages, second } from '../helpers/row-make-pages.js';
import {
  ASK_PAPER,
  BY_HAND,
  engineButton,
  LINES,
  MADE,
  PAPER,
  rowRuleChain,
} from '../helpers/row-rule-designs.js';

test('what the database holds of a make', { timeout: 900_000 }, async (t) => {
  const chain = rowRuleChain([BY_HAND, ASK_PAPER]);
  const book = engineButton(chain, LINES, 'makeFromRow');
  const undo = engineButton(chain, MADE, 'undoMake');
  await withMonthlyBooks(
    'row-make-walls',
    [...chain, ...([book, undo] as unknown as Json[])],
    async (w) => {
      const g = booksGaps(w);
      const f = await ledgerFileWorld(w);
      const other = await f.company('ROWS4', 'Fourth company');
      const p = await rowMakePages(w, { book, undo });
      const { line, lines, review, yes, bookAs, ruleId } = p;
      const day = second(-1);
      const paperOf = async (row: string) => {
        const asked = await review(row, {
          rule: ruleId('paper_is_missing'),
          day,
        });
        assert.match(await yes(lines, asked.html), /It is made\./u);
      };
      /** One statement as this person, in a transaction that is thrown away. */
      const as = async <T extends object>(
        actor: string,
        sql: string,
        values: readonly unknown[],
      ) => {
        const person = await w.app.runtime.entry.run(
          { headers: { cookie: `northstar-demo-actor=${actor}` } },
          (view) =>
            Promise.resolve(
              trustedContextForRequestRuntimeView(view).principalId,
            ),
        );
        const client = await w.pool.connect();
        try {
          await client.query('BEGIN');
          await client.query(
            `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),
                 set_config('north_star.principal_id',$3,true),set_config('north_star.request_id',$4,true)`,
            [w.tenantId, w.environmentId, person, randomUUID()],
          );
          return (await client.query<T>(sql, [...values])).rows;
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
      };
      /** A make like that one, but for what is said. */
      const copy = (make: string, but: Json) =>
        w.asOwner(
          `INSERT INTO platform.row_makes SELECT (jsonb_populate_record(k, $2::jsonb)).* FROM platform.row_makes k WHERE k.make_id=$1`,
          [make, JSON.stringify({ make_id: randomUUID(), ...but })],
        );
      const makeOf = async (row: string, books: boolean) =>
        (
          await w.asOwner<{ id: string; record: string }>(
            'SELECT make_id AS id, record_id AS record FROM platform.row_makes WHERE row_key=$1 AND books=$2 AND live',
            [row, books],
          )
        )[0]!;

      const booked = await line(day, -1_100, 'SHOP 21');
      await bookAs(booked, 'something_else', day, {
        'parts.0.to': '6100',
        'parts.0.how': 'rest',
      });
      await paperOf(booked);
      const open = await line(day, -2_200, 'SHOP 22');
      await paperOf(open);
      const [entry, paper, loose] = [
        await makeOf(booked, true),
        await makeOf(booked, false),
        await makeOf(open, false),
      ];

      await t.test('a row is booked once, and asked for once', async () => {
        await assert.rejects(
          copy(entry.id, { record_id: randomUUID() }),
          /row_makes_books_once/u,
        );
        await assert.rejects(
          copy(paper.id, { record_id: randomUUID() }),
          /row_makes_type_once/u,
        );
      });

      await t.test(
        'a make that books stands only with its match, and goes only with what was made',
        async () => {
          // The line is open, so nothing books it.
          await assert.rejects(
            copy(loose.id, { record_id: randomUUID(), books: true }),
            /rowMake\.notTied/u,
          );
          // The record still stands.
          await assert.rejects(
            w.asOwner(
              `UPDATE platform.row_makes SET live=false, undone_principal_id=principal_id, undone_request_id=request_id,
                   undone_at=clock_timestamp() WHERE make_id=$1`,
              [loose.id],
            ),
            /rowMake\.notTakenBack/u,
          );
          for (const sql of [
            'DELETE FROM platform.row_makes WHERE make_id=$1',
            `UPDATE platform.row_makes SET rule='{}' WHERE make_id=$1`,
          ])
            await assert.rejects(w.asOwner(sql, [loose.id]), /rowMake\.kept/u);
        },
      );

      await t.test(
        'a make is kept only for a record that was made just now',
        async () => {
          // One that a person made on its own page.
          const before = randomUUID();
          const created = await w.world.invoke(`${PAPER}_create`, {
            recordId: before,
            legalEntityId: COMPANY,
            relations: {},
            values: { [`${NS}:field.${PAPER}_for_what`]: 'SHOP 23' },
          } as never);
          assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
          const made = {
            makeId: randomUUID(),
            thing: 'northstar.bank:thing.line',
            rowKey: await line(day, -3_300, 'SHOP 23'),
            sourceId: 'northstar.bank:source.lines',
            recordTypeId: `${NS}:entity.${PAPER}`,
            recordId: before,
            books: false,
            ruleId: null,
            rule: {},
            proof: {},
            byItself: false,
          };
          await assert.rejects(
            as('manager', 'SELECT platform.row_make_keep($1,$2,$3)', [
              w.releaseId,
              COMPANY,
              JSON.stringify(made),
            ]),
            /rowMake\.refused/u,
          );
        },
      );

      await t.test(
        'another company and a type that is not theirs to read tell nothing',
        async () => {
          const told = async (actor: string, company: string) =>
            (
              await as<{ type: string }>(
                actor,
                'SELECT record_type_id AS type FROM north_star_internal.row_makes_source($1,$2)',
                [company, w.releaseId],
              )
            ).map(({ type }) => type.endsWith(PAPER));
          assert.deepEqual((await told('manager', COMPANY)).sort(), [
            false,
            true,
            true,
          ]);
          assert.deepEqual(await told('manager', other), []);
          await assert.rejects(
            as('manager', 'SELECT platform.row_make_undo($1,$2,$3,false)', [
              w.releaseId,
              other,
              loose.id,
            ]),
            /rowMake\.refused/u,
          );
          await g.holds('buyer', COMPANY, [`${NS}:permission.${PAPER}_read`]);
          assert.deepEqual(await told('buyer', COMPANY), [false]);
          await assert.rejects(
            as('buyer', 'SELECT platform.row_make_undo($1,$2,$3,false)', [
              w.releaseId,
              COMPANY,
              loose.id,
            ]),
            /rowMake\.refused/u,
          );
        },
      );
    },
  );
});

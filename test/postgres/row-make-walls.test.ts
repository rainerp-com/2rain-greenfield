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
        'a robot with every right of a person keeps, undoes, reads and looks at nothing',
        async () => {
          // SMALL-FIXES-1: what a person made by a press, asked for again word for
          // word in one transaction that is thrown away: first as that person,
          // then with nothing else changed than that they are no person.
          const { rows: made } = await w.pool.query<{
            principal_id: string;
            row_key: string;
            thing: string;
            rule: object;
            said: string;
          }>(
            `SELECT principal_id, row_key, thing, rule, jsonb_build_object('makeId',make_id,'thing',thing,'rowKey',row_key,
                 'sourceId',source_id,'recordTypeId',record_type_id,'recordId',record_id,'books',books,'ruleId',rule_id,
                 'rule',rule,'proof',proof,'byItself',by_itself)::text AS said
               FROM platform.row_makes WHERE make_id=$1`,
            [loose.id],
          );
          const { principal_id: person, row_key, thing, rule, said } = made[0]!;
          /** The four questions, each answered or refused by itself. */
          const askedAs = async (what: string, sql: string) => {
            const client = await w.pool.connect();
            const past = async (change: string, values: unknown[]) => {
              await client.query(
                "SET LOCAL session_replication_role='replica'",
              );
              assert.equal((await client.query(change, values)).rowCount, 1);
              await client.query("SET LOCAL session_replication_role='origin'");
            };
            try {
              await client.query('BEGIN');
              await client.query(
                `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),
                     set_config('north_star.principal_id',$3,true),set_config('north_star.request_id',$4,true)`,
                [w.tenantId, w.environmentId, person, randomUUID()],
              );
              if (sql)
                await past(sql, [w.tenantId, w.environmentId, person, COMPANY]);
              const ask = async (question: string, values: unknown[]) => {
                await client.query('SAVEPOINT asked');
                const answer = await client.query(question, values).then(
                  ({ rowCount }) => String(rowCount),
                  (error: Error) => error.message,
                );
                await client.query('ROLLBACK TO SAVEPOINT asked');
                return answer;
              };
              const answers = {
                read: await ask(
                  'SELECT FROM platform.row_makes_of($1,$2,$3,$4)',
                  [COMPANY, w.releaseId, thing, [row_key]],
                ),
                look: await ask('SELECT platform.row_rule_looked($1,$2,$3)', [
                  COMPANY,
                  w.releaseId,
                  JSON.stringify(rule),
                ]),
                undo: await ask(
                  'SELECT platform.row_make_undo($1,$2,$3,true)',
                  [w.releaseId, COMPANY, loose.id],
                ),
                keep: '',
              };
              // The record as if it were made in this very transaction, and
              // nothing kept of it yet.
              await past('DELETE FROM platform.row_makes WHERE make_id=$1', [
                loose.id,
              ]);
              await past(
                'UPDATE platform.trust_business_change_documents SET recorded_at=clock_timestamp() WHERE record_id=$1 AND revision=1',
                [loose.record],
              );
              await client.query(
                "SELECT platform.begin_record_writer_attempt(gen_random_uuid(),'commit')",
              );
              answers.keep = await ask(
                'SELECT platform.row_make_keep($1,$2,$3)',
                [w.releaseId, COMPANY, said],
              );
              return { what, ...answers };
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          };
          assert.deepEqual(await askedAs('a person', ''), {
            what: 'a person',
            read: '1',
            look: '1',
            undo: '1',
            keep: '1',
          });
          for (const [what, sql] of [
            [
              'the robot of a schedule',
              'INSERT INTO platform.standing_robots(tenant_id,environment_id,company_id,principal_id,schedule_id,created_by) VALUES ($1,$2,$4,$3,gen_random_uuid(),gen_random_uuid())',
            ],
            [
              'an AI employee',
              "INSERT INTO platform.ai_employee_accounts(tenant_id,environment_id,principal_id,display_name,created_by) SELECT $1,$2,$3,'Rob Robot',gen_random_uuid() WHERE $4::uuid IS NOT NULL",
            ],
          ] as const)
            assert.deepEqual(
              await askedAs(what, sql),
              {
                what,
                read: '0',
                look: 'rowMake.refused',
                undo: 'rowMake.refused',
                keep: 'rowMake.refused',
              },
              `${what} was taken for a person`,
            );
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

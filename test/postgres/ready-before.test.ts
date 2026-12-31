// postgres-suite: postgres-220 (estimate 69 s)
/**
 * CLOSE-LIST-1 on PostgreSQL: a step waits until lists are empty. A company put
 * its lists of open papers and bank lines before "Close books through", and a
 * list of chores before "Fire" of a record type it made itself. What is open is
 * named, going past needs a reason that is kept, and whatever cannot be known
 * refuses.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import {
  BANK_LEFT_SOURCE,
  UNPOSTED,
  UNPOSTED_SOURCE,
} from '../../packages/canonical-model/src/standing-open-sources.js';
import {
  GONE_PAST,
  GONE_PAST_SOURCE,
} from '../../packages/canonical-model/src/ready-before-source.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import type { ReadyStanding } from '../../packages/runtime/src/ready-before-press.js';
import { COMPANY } from '../agent/agent-world.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  booksAuthored,
  firstOf,
  NS,
  supplierTypes,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';
import {
  CHORE,
  choreColumn,
  choreList,
  FIRING,
  kilnTypes,
  kilnWorld,
  notDoneYet,
  readyBefore,
  tabOf,
} from '../helpers/ready-before-world.js';
import { readSourceView, readyList } from '../helpers/source-lists.js';

const PAPERS = `${NS}:surface.custom_not_in_the_books_yet_list`;
const BANK = `${NS}:surface.custom_not_matched_with_the_bank_list`;
const CLOSE = 'bookkeeping_books_close';
const REOPEN = 'bookkeeping_books_reopen';
const FIRE = `${FIRING}_action_fire`;

function design(): Json[] {
  const chain: Json[] = [supplierTypes(), ...kilnTypes(), notDoneYet];
  for (const source of [UNPOSTED_SOURCE, BANK_LEFT_SOURCE])
    chain.push(readyList(source)(booksAuthored(chain)) as Json);
  const now = booksAuthored(chain);
  chain.push(
    readyBefore(CLOSE, PAPERS, tabOf(now, PAPERS, 'All drafts'), {
      past: 'yes',
      until: UNPOSTED.day,
    }),
    readyBefore(CLOSE, BANK, tabOf(now, BANK, 'All')),
    readyBefore(FIRE, choreList, tabOf(now, choreList, 'Not done yet'), {
      link: `${NS}:relation.${CHORE}_firing`,
      who: choreColumn('has_it'),
      due: choreColumn('until'),
    }),
    readyBefore(REOPEN, choreList, tabOf(now, choreList, 'Not done yet'), {
      who: `${NS}:column.${CHORE}_link_firing`,
    }),
  );
  chain.push(readyList(GONE_PAST_SOURCE)(booksAuthored(chain)) as Json);
  return chain;
}
/** The right to the list of a type. */
const readsList = (type: string) =>
  String(
    (
      (booksAuthored([supplierTypes(), ...kilnTypes()]).queries as Json[]).find(
        ({ queryId }) => queryId === `${NS}:query.${type}_list`,
      )!.permission as Json
    ).targetId,
  );
const readsBills = readsList('custom_office_bill');
const last = (standing: ReadyStanding | null) =>
  standing!.checks.map(({ label, standing: s }) =>
    s.state === 'open'
      ? `${label}: ${String(s.count)}`
      : `${label}: ${s.state}`,
  );

test(
  'a step waits until its lists are empty',
  { timeout: 600_000 },
  async (t) => {
    await withMonthlyBooks('ready-before', design(), async (w) => {
      const g = booksGaps(w);
      const f = await ledgerFileWorld(w);
      const k = kilnWorld(w);
      const shed = await f.company('SHED', 'Tool Shed');
      const day = firstOf(-1);
      const through = new Date(Date.parse(firstOf(0)) - 86_400_000)
        .toISOString()
        .slice(0, 10);
      const own = (local: string) => `${NS}:field.custom_office_bill_${local}`;
      const closing = (more: Json = {}) => ({
        recordId: COMPANY,
        expectedRevision: 1,
        arguments: {
          date: through,
          expectedPrior: '',
          span: 'period',
          acknowledged: '',
          ...more,
        },
      });
      const closed = async (company: string = COMPANY) =>
        (
          await w.pool.query<{ day: string | null }>(
            'SELECT closed_through::text AS day FROM platform.ledger_companies WHERE company_id = $1',
            [company],
          )
        ).rows[0]!.day;
      const supplier = await w.supplier('Rope maker');
      const bill = randomUUID();
      await g.done('custom_office_bill_create', {
        recordId: bill,
        legalEntityId: COMPANY,
        values: {
          [own('name')]: 'Paint',
          [own('currency')]: 'CAD',
          [own('document_date')]: day,
        },
        relations: { [`${NS}:relation.custom_office_bill_supplier`]: supplier },
      });
      // Dated after the month: it holds the close of the month back in no way.
      await g.done('custom_office_bill_create', {
        recordId: randomUUID(),
        legalEntityId: COMPANY,
        values: {
          [own('name')]: 'Nails',
          [own('currency')]: 'CAD',
          [own('document_date')]: firstOf(0),
        },
        relations: { [`${NS}:relation.custom_office_bill_supplier`]: supplier },
      });
      await g.done('bookkeeping_bank_statement', {
        recordId: COMPANY,
        expectedRevision: 1,
        arguments: {
          bankAccountId: '1010',
          currency: 'CAD',
          periodStart: day,
          periodEnd: through,
          openingBalance: '0',
          closingBalance: '-7.50',
          statementCsv: `Date,Amount,Description\n${day},-7.50,Monthly fee\n`,
        },
      });

      await t.test(
        'closing with one unposted bill and one unmatched line names both',
        async () => {
          const said = await k.refusal(k.press(CLOSE, closing()));
          assert.match(said, /Not in the books yet: 1 open \(Paint/u);
          assert.match(said, /Not matched with the bank: 1 open/u);
          assert.match(said, /Nothing was changed/u);
          assert.equal(await closed(), null);
          assert.deepEqual(await k.kept(), []);
        },
      );

      await t.test('a chore of this firing holds it back alone', async () => {
        const [cold, other] = [
          await k.made(FIRING, { name: 'Harbour bricks' }),
          await k.made(FIRING, { name: 'Roof tiles' }),
        ];
        const chore = await k.made(
          CHORE,
          { name: 'Sweep the flue', has_it: 'Ada', until: day },
          { firing: cold },
        );
        const fire = (recordId: string) =>
          k.press(FIRE, { recordId, expectedRevision: 1 });
        const said = await k.refusal(fire(cold));
        assert.match(said, /Sweep the flue, Ada, by /u);
        assert.equal((await fire(other)).outcome, 'succeeded');
        await k.press(`${CHORE}_action_do`, {
          recordId: chore,
          expectedRevision: 1,
        });
        assert.equal((await fire(cold)).outcome, 'succeeded');
      });

      await t.test(
        'who has it is left out for a person who may not read that name',
        async () => {
          const firing = await k.made(FIRING, { name: 'Garden pots' });
          const chore = await k.made(CHORE, { name: 'Stack it' }, { firing });
          const row = async (actor: string) => {
            const { checks } = (await k.standing(REOPEN, COMPANY, { actor }))!;
            const { standing } = checks[0]!;
            assert.equal(standing.state, 'open');
            return standing.state === 'open' && standing.rows[0];
          };
          const due = null;
          assert.deepEqual(await row('manager'), {
            name: 'Stack it',
            who: 'Garden pots',
            due,
          });
          await g.holds('buyer', null, [readsList(FIRING)]);
          assert.deepEqual(await row('buyer'), {
            name: 'Stack it',
            who: null,
            due,
          });
          await k.press(`${CHORE}_action_do`, {
            recordId: chore,
            expectedRevision: 1,
          });
        },
      );

      await t.test('a list that may not be gone past is not', async () => {
        const { checks } = (await k.standing(CLOSE, COMPANY, {
          input: closing(),
        }))!;
        assert.deepEqual(
          checks.map(({ label, mayPass }) => [label, mayPass]),
          [
            ['Not in the books yet', true],
            ['Not matched with the bank', false],
          ],
        );
        const past = checks.map(({ key, standing }) => ({
          key,
          seen: standing.state === 'open' ? standing.seen! : '',
          reason: 'We look at it next month',
        }));
        const said = await k.refusal(k.press(CLOSE, closing(), { past }));
        assert.match(said, /Not matched with the bank” cannot be gone past/u);
        assert.equal(await closed(), null);
        assert.deepEqual(
          (await k.kept()).filter((one) => one.includes('next month')),
          [],
          'a reason was kept without a close',
        );
        // The fee is booked and matched, so only the paper is left.
        await g.posted(day, 'Bank fee', [
          ['6000', 'D', '7.5'],
          ['1010', 'C', '7.5'],
        ]);
        const fee = (await g.entries()).at(-1)!.split(' ')[0]!;
        await g.done('bookkeeping_bank_match', {
          recordId: COMPANY,
          expectedRevision: 1,
          arguments: {
            bankAccountId: '1010',
            pairs: `1=${fee}:2`,
            unmatch: '',
          },
        });
      });

      const paper = async () =>
        (await k.standing(CLOSE, COMPANY, {
          input: closing(),
        }))!.checks.find(({ label }) => label === 'Not in the books yet')!;
      const goes = async (reason: string) => {
        const { key, standing } = await paper();
        assert.ok(standing.state === 'open' && standing.seen);
        return [{ key, seen: standing.seen, reason }];
      };

      await t.test(
        'who may not see all of the list is told only that',
        async () => {
          await g.holds('buyer', null, [readsBills]);
          const said = await k.refusal(
            k.press(CLOSE, closing(), { actor: 'buyer' }),
          );
          assert.match(said, /you may not see all of it/u);
          assert.doesNotMatch(said, /Paint|\d+ open/u);
          const past = await goes('I know what it is');
          assert.match(
            await k.refusal(
              k.press(CLOSE, closing(), { actor: 'buyer', past }),
            ),
            /you may not see all of it/u,
          );
          assert.equal(await closed(), null);
        },
      );

      await t.test('one closes while another posts', async () => {
        // The other one holds the company's row as everybody who posts does.
        const other = await w.pool.connect();
        try {
          await other.query('BEGIN');
          await other.query(
            'SELECT FROM platform.ledger_companies WHERE company_id = $1 FOR SHARE',
            [COMPANY],
          );
          const past = await goes('One paper is late');
          const pressed = k.refusal(k.press(CLOSE, closing(), { past }));
          await new Promise((done) => setTimeout(done, 1_500));
          const bills = w.table(`${NS}:entity.custom_office_bill`);
          await other.query(
            `UPDATE ${bills.name} SET ${bills.column(own('name'))} = 'Paint and brushes', revision = revision + 1 WHERE record_id = $1`,
            [bill],
          );
          await other.query('COMMIT');
          assert.match(await pressed, /changed since you looked/u);
        } finally {
          other.release();
        }
        assert.equal(await closed(), null);
      });

      await t.test('going past needs a reason, and it is kept', async () => {
        assert.match(
          await k.refusal(k.press(CLOSE, closing())),
          /Not in the books yet: 1 open \(Paint and brushes/u,
        );
        const past = await goes('The rope maker sends it next week');
        await assert.rejects(
          k.press(CLOSE, closing(), { past, channel: 'AGENT' }),
          /only a page goes past/u,
        );
        const said = await k.refusal(
          k.press(CLOSE, closing(), { channel: 'AGENT' }),
        );
        assert.match(said, /Not in the books yet” holds it back/u);
        assert.doesNotMatch(said, /Paint/u, 'a log keeps a row of the list');
        const key = randomUUID();
        const done = await k.press(CLOSE, closing(), { past, key });
        assert.equal(done.outcome, 'succeeded');
        assert.equal(await closed(), through);
        const kept = async () =>
          (await k.kept()).filter((one) => one.startsWith('Not '));
        const both = [
          `Not in the books yet | 1 | ${through} | The rope maker sends it next week`,
          `Not matched with the bank | 0 | ${through}`,
        ];
        assert.deepEqual((await kept()).sort(), both);
        // The same form again tells the first answer; with another reason it is
        // another press under the same key.
        await k.press(CLOSE, closing(), { past, key });
        await assert.rejects(
          k.press(CLOSE, closing(), {
            past: [{ ...past[0]!, reason: 'Something else' }],
            key,
          }),
          /idempotency|key/iu,
        );
        assert.deepEqual((await kept()).sort(), both);
        await assert.rejects(
          w.pool.query("UPDATE platform.ready_before_answers SET reason = 'x'"),
          /readyBefore\.kept/u,
        );
      });

      await t.test('the reasons are a list a company places', async () => {
        const read = (actor: string, company: string = COMPANY) =>
          k.as(actor, (view) =>
            readSourceView(
              w.app.runtime.queryGateway,
              view,
              `${NS}:surface.custom_went_past_list`,
              'All',
              company,
            ),
          );
        const { rows } = await read('manager');
        assert.deepEqual(
          rows.map(({ text }) => [
            text[GONE_PAST.press],
            text[GONE_PAST.list],
            text[GONE_PAST.reason],
          ]),
          [
            [
              'Close books through',
              'Not in the books yet',
              'The rope maker sends it next week',
            ],
          ],
        );
        assert.deepEqual((await read('manager', shed)).rows, []);
        // The function by itself keeps the companies apart, whoever asks it.
        const runtime = new pg.Pool({
          ...w.pool.options,
          user: 'north_star_runtime',
          max: 1,
        });
        const reasons = (company: string) =>
          k.as('manager', (view) =>
            withTrustedRequestTransaction(
              runtime,
              trustedContextForRequestRuntimeView(view),
              async (client) =>
                (
                  await client.query<{ reason: string }>(
                    'SELECT reason FROM platform.ready_before_past($1, $2)',
                    [company, [`${NS}:entity.legal_entity`]],
                  )
                ).rows.map(({ reason }) => reason),
            ),
          );
        try {
          assert.deepEqual(await reasons(COMPANY), [
            'The rope maker sends it next week',
          ]);
          assert.deepEqual(await reasons(shed), []);
        } finally {
          await runtime.end();
        }
      });

      await t.test(
        'a close that nobody asked for its lists is refused',
        async () => {
          // The same day again: the answers of the real close do not count for it.
          const event = (boundary: string, days = 0) =>
            w.asOwner(
              `INSERT INTO platform.boundary_lock_events (tenant_id, environment_id, owner_engine, boundary, scope_id, event_number, action, span,
                prior_through, new_through, reason, snapshot_counter, exception_count, principal_id, invocation_id)
             SELECT tenant_id, environment_id, owner_engine, $1, scope_id, event_number + 1, 'close', 'period',
                    CASE WHEN $3::int = 0 THEN prior_through ELSE new_through END, new_through + $3::int, NULL, 0, 0, principal_id, invocation_id
               FROM platform.boundary_lock_events WHERE scope_id = $2 AND action = 'close'`,
              [boundary, COMPANY, days],
            );
          await assert.rejects(event('closedThrough'), /readyBefore\.unasked/u);
          await assert.rejects(
            event('closedThrough', 1),
            /readyBefore\.unasked/u,
          );
          await assert.rejects(
            event('somethingNew'),
            /readyBefore\.boundaryUnnamed/u,
          );
        },
      );

      await t.test('another company closes by its own lists', async () => {
        assert.deepEqual(
          last(
            await k.standing(CLOSE, shed, {
              company: shed,
              input: { ...closing(), recordId: shed },
            }),
          ),
          ['Not in the books yet: empty', 'Not matched with the bank: empty'],
        );
        // What closing refuses today it refuses still, in its own words.
        await assert.rejects(
          k.press(CLOSE, {
            ...closing({ date: '2999-12-31' }),
            recordId: shed,
          }),
          /ledger\.closeFuture/u,
        );
        await k.press(CLOSE, { ...closing(), recordId: shed });
        assert.equal(await closed(shed), through);
      });

      await t.test('a list that does not answer in time refuses', async () => {
        const chores = w.table(`${NS}:entity.${CHORE}`);
        const firing = await k.made(FIRING, { name: 'Slow bricks' });
        const slow = await w.pool.connect();
        try {
          await slow.query('BEGIN');
          await slow.query(
            `LOCK TABLE ${chores.name} IN ACCESS EXCLUSIVE MODE`,
          );
          const said = await k.refusal(
            k.press(FIRE, { recordId: firing, expectedRevision: 1 }),
          );
          assert.match(said, /too large to look at in one go/u);
        } finally {
          await slow.query('ROLLBACK');
          slow.release();
        }
        const { outcome } = await k.press(FIRE, {
          recordId: firing,
          expectedRevision: 1,
        });
        assert.equal(outcome, 'succeeded', 'an empty list still holds it back');
      });

      await t.test(
        'the time counts for the whole list, not for each of its statements',
        async () => {
          const firing = await k.made(FIRING, { name: 'Patient bricks' });
          const chore = await k.made(CHORE, { name: 'Wait' }, { firing });
          // Each table a list reads in turn answers after three seconds: no
          // statement by itself is over the five, the list is.
          const slow = [`${NS}:entity.legal_entity`, `${NS}:entity.${CHORE}`];
          await w.pool.query(`
            CREATE SCHEMA slow_list;
            GRANT USAGE ON SCHEMA slow_list TO PUBLIC;
            CREATE FUNCTION slow_list.waits() RETURNS boolean LANGUAGE plpgsql VOLATILE AS $$ BEGIN
              IF (current_query() LIKE 'SELECT "record_id"::text AS legal_entity_id%' OR current_query() LIKE '%"table_source"%')
                 AND current_setting('slow_list.at', true) IS DISTINCT FROM statement_timestamp()::text THEN
                PERFORM set_config('slow_list.at', statement_timestamp()::text, true), pg_sleep(3); END IF;
              RETURN true; END $$;
            ${slow.map((one) => `CREATE POLICY slow_list ON ${w.table(one).name} AS RESTRICTIVE FOR SELECT USING (slow_list.waits());`).join('\n')}`);
          const press = () =>
            k.refusal(k.press(FIRE, { recordId: firing, expectedRevision: 1 }));
          try {
            assert.match(await press(), /too large to look at in one go/u);
          } finally {
            await w.pool.query(
              `${slow.map((one) => `DROP POLICY slow_list ON ${w.table(one).name};`).join(' ')} DROP SCHEMA slow_list CASCADE`,
            );
          }
          assert.match(await press(), /1 open \(Wait/u);
          await k.press(`${CHORE}_action_do`, {
            recordId: chore,
            expectedRevision: 1,
          });
        },
      );

      await t.test('100,000 rows answer in under a second', async () => {
        const chores = w.table(`${NS}:entity.${CHORE}`);
        const firing = await k.made(FIRING, { name: 'The whole street' });
        const only = await k.made(CHORE, { name: 'Bricks' }, { firing });
        const { rows: columns } = await w.pool.query<{ name: string }>(
          `SELECT quote_ident(attname) AS name FROM pg_attribute
            WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped AND attgenerated = '' AND attname <> 'record_id'`,
          [chores.name],
        );
        const same = columns.map(({ name }) => name).join(', ');
        await w.pool.query(
          `INSERT INTO ${chores.name} (record_id, ${same}) SELECT gen_random_uuid(), ${same}
             FROM ${chores.name}, generate_series(1, 99999) WHERE record_id = $1`,
          [only],
        );
        await w.pool.query(`ANALYZE ${chores.name}`);
        const took = async () => {
          const from = performance.now();
          const standing = await k.standing(FIRE, firing);
          return { ms: performance.now() - from, said: last(standing)[0] };
        };
        const open = await took();
        assert.match(open.said!, /: 100000$/u);
        await w.pool.query(
          `UPDATE ${chores.name} SET ${chores.column(`${NS}:derived_state_field.machine.${CHORE}`)} = $1 WHERE record_id <> $2`,
          [`${NS}:state.${CHORE}_done`, only],
        );
        await w.pool.query(`ANALYZE ${chores.name}`);
        const one = await took();
        assert.match(one.said!, /: 1$/u);
        t.diagnostic(
          `100,000 rows: all open ${open.ms.toFixed(0)} ms, one open ${one.ms.toFixed(0)} ms`,
        );
        assert.ok(
          open.ms < 1_000 && one.ms < 1_000,
          JSON.stringify([open, one]),
        );
        assert.match(
          await k.refusal(
            k.press(FIRE, { recordId: firing, expectedRevision: 1 }),
          ),
          /1 open \(Bricks/u,
        );
      });
    });
  },
);

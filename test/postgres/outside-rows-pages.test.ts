// postgres-suite: postgres-223 (estimate 60 s)
/**
 * BANK-LINK-1 on real pages: a company puts three lists on pages of its own, connects a
 * service with a key that no page ever shows, signs it, sees its lines beside those of a
 * file, answers a row that waits, and ends the connection. By HTTP.
 */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  BANK_LINES,
  BANK_LINES_SOURCE,
  OUTSIDE_FEEDS,
  OUTSIDE_FEEDS_SOURCE,
  OUTSIDE_ROWS,
  OUTSIDE_ROWS_SOURCE,
  NOTICE,
  NOTICE_SOURCE,
} from '../../packages/canonical-model/src/index.js';
import type { StepEngineKind } from '../../packages/canonical-model/src/step-catalog.js';
import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { rowsKeyring } from '../../packages/postgres-provider/src/outside-rows-acts.js';
import {
  registerOutsideRowsWork,
  ROWS_KEK_FILE_VARIABLE,
  ROWS_WORKER_LOGIN,
} from '../../packages/postgres-provider/src/outside-rows-work.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  readCompiledSurfaceDataBinding,
  readCompiledSurfaceManifest,
} from '../../apps/web/src/surface-contract.js';
import { COMPANY } from '../agent/agent-world.js';
import { openSigner } from '../helpers/document-email-signer.js';
import { engineForm, engineHttp } from '../helpers/engine-press.js';
import {
  booksAuthored,
  type Json,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { giveOwnerSeat } from '../helpers/outside-rows-world.js';
import { readSourceView, readyList } from '../helpers/source-lists.js';
import {
  LINES_A,
  SERVICES,
  standInServices,
} from '../helpers/stand-in-rows-service.js';

const list = (local: string) => `northstar.app:surface.custom_${local}_list`;
const LISTS = {
  feeds: list('connections_that_bring_rows'),
  rows: list('rows_from_outside'),
  lines: list('bank_lines'),
  told: list('notices'),
} as const;
const KEY = 'a made up <key> that only reads';
const DAY = new Date(Date.now() - 20 * 86_400_000).toISOString().slice(0, 10);

test(
  'a company connects a service from lists it made itself',
  { timeout: 600_000 },
  async (t) => {
    const directory = mkdtempSync(join(tmpdir(), 'rows-key-'));
    const file = join(directory, 'key');
    writeFileSync(file, `rows-1=${randomBytes(32).toString('base64')}\n`, {
      mode: 0o600,
    });
    const before = process.env[ROWS_KEK_FILE_VARIABLE];
    process.env[ROWS_KEK_FILE_VARIABLE] = file;
    t.after(() => {
      if (before === undefined) delete process.env[ROWS_KEK_FILE_VARIABLE];
      else process.env[ROWS_KEK_FILE_VARIABLE] = before;
      rmSync(directory, { recursive: true });
    });
    const chain = [
      OUTSIDE_FEEDS_SOURCE,
      OUTSIDE_ROWS_SOURCE,
      BANK_LINES_SOURCE,
    ].map((source) => readyList(source)(booksAuthored([]) as never) as Json);
    // “What you are told” is offered once there is something that tells.
    chain.push(readyList(NOTICE_SOURCE)(booksAuthored(chain) as never) as Json);
    await withMonthlyBooks('outside-rows-pages', chain, async (w) => {
      const services = standInServices(KEY);
      const account = services.open('MOVE-778899');
      const MANAGER = { cookie: 'northstar-demo-actor=manager' };
      const manager = await w.app.runtime.entry.run(
        { headers: MANAGER },
        (view) =>
          Promise.resolve(
            trustedContextForRequestRuntimeView(view as never).principalId,
          ),
      );
      const scope = [w.tenantId, w.environmentId, manager] as const;
      for (const service of SERVICES)
        await w.pool.query(
          "INSERT INTO platform.outside_services VALUES ($1,$2,$3,'In the settings of the stand-in, under Keys.')",
          [...service],
        );
      await w.pool.query("SELECT platform.claim_staff_store_mode('demo')");
      const signer = await openSigner(
        w.pool.options,
        w.pool,
        scope,
        'connectionActivate',
      );
      const rowsPool = rolePool(w.databaseUrl, ROWS_WORKER_LOGIN, 2);
      const keyring = await rowsKeyring();
      const pass = async () => {
        await w.pool.query(
          "UPDATE platform.outside_feeds SET next_at = clock_timestamp() - interval '1 second'",
        );
        const worker = registerOutsideRowsWork({
          keyring,
          adapters: services.adapters,
          transport: services.transport,
        })(rowsPool);
        await worker.poll();
        await worker.settled();
      };
      const rows = (surface: keyof typeof LISTS) =>
        w.app.runtime.entry
          .run({ headers: MANAGER }, (view) =>
            readSourceView(
              w.app.runtime.queryGateway,
              view as never,
              LISTS[surface],
              surface === 'told' ? 'For you' : 'All',
              COMPANY,
            ),
          )
          .then(({ rows: found }) => found);
      const at = (surface: keyof typeof LISTS, action: StepEngineKind) =>
        w.app.runtime.entry.run({ headers: MANAGER }, (view) => {
          const found = readCompiledSurfaceManifest(
            view as never,
          ).surfaces.find(({ surfaceId }) => surfaceId === LISTS[surface])!;
          const parameter = readCompiledSurfaceDataBinding(view as never, found)
            .query.legalEntityScope!.operand.parameterId;
          const button = (
            found as unknown as {
              popupActions: {
                revision: { actionId: string; target: { action?: string } };
              }[];
            }
          ).popupActions.find(
            ({ revision }) => revision.target.action === action,
          );
          assert.ok(button, `${action} has no button on ${surface}`);
          return Promise.resolve({
            path: `/?${new URLSearchParams({ surface: LISTS[surface], [parameter]: COMPANY }).toString()}`,
            actionId: button.revision.actionId,
          });
        });
      const text = (html: string) =>
        (/<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html)
          .replaceAll(/<[^>]*>/gu, ' ')
          .replaceAll(/\s+/gu, ' ');
      /** Every page that was answered, to look for the key in. */
      const seen: string[] = [];
      const press = async (
        surface: keyof typeof LISTS,
        action: StepEngineKind,
        typed: Readonly<Record<string, string>> = {},
        rowId?: string,
        headers = MANAGER,
      ) => {
        const http = engineHttp(w.app.baseUrl, headers);
        const { path, actionId } = await at(surface, action);
        const review = await http.review(path, actionId, typed, rowId);
        const form = engineForm(review.html, 'review');
        const done = form.stepDigest ? await http.post(path, form) : review;
        seen.push(review.html, done.html);
        return { review: text(review.html), says: text(done.html) };
      };
      const typed = {
        service: LINES_A,
        there: 'MOVE-778899',
        account: '1010',
        currency: 'cad',
        from: DAY,
        label: 'Day to day',
        key: KEY,
      };
      try {
        await t.test(
          'without the seat of the owner nothing is connected; with it the key is sealed and stands on no page',
          async () => {
            const refused = await press('feeds', 'connectRows', typed);
            assert.match(refused.says, /not yours|cannot|not available/iu);
            assert.equal(
              (await w.pool.query('SELECT FROM platform.outside_feeds'))
                .rowCount,
              0,
            );
            await giveOwnerSeat(w.pool, scope, 'Olive Owner');
            const wrong = await press('feeds', 'connectRows', {
              ...typed,
              account: '',
            });
            assert.match(wrong.says, /Choose the account here/u);
            const far = await press('feeds', 'connectRows', {
              ...typed,
              from: '1900-01-01',
            });
            assert.match(far.says, /Choose a first day from \d{4}-/u);
            const filled = await press('feeds', 'connectRows', typed);
            assert.match(
              filled.review,
              /reads all movements and the balance of this account/u,
            );
            assert.match(filled.review, /part that asks is not running/u);
            assert.match(filled.says, /The connection is filled in/u);
            const [feed] = await rows('feeds');
            assert.equal(feed!.values[OUTSIDE_FEEDS.stands], 'passkey');
            const terms = await signer.review(COMPANY, feed!.rowId);
            assert.match(
              terms.label!,
              /Read all movements and the balance of MOVE-778899 at Stand-in A/u,
            );
            await signer.sign(COMPANY, feed!.rowId);
          },
        );

        await t.test(
          'its lines stand beside those of a file, with the day of the last good fetch',
          async () => {
            await w.pool.query(
              `WITH came AS (INSERT INTO platform.bank_imports (tenant_id,environment_id,company_id,import_id,account_id,currency_code,way,file_name,
                 file_sha256,first_day,last_day,whole,lines_came,lines_here,principal_id,invocation_id)
               SELECT $1,$2,$3,gen_random_uuid(),a.account_id,'CAD','file','may.csv',repeat('ab',32),$4,$4,false,1,0,$5,gen_random_uuid()
                 FROM platform.ledger_accounts a WHERE (a.tenant_id,a.environment_id,a.company_id,a.account_code)=($1,$2,$3,'1010') RETURNING *)
               INSERT INTO platform.bank_lines (tenant_id,environment_id,company_id,account_id,currency_code,import_id,place,day,amount,words)
                 SELECT tenant_id,environment_id,company_id,account_id,'CAD',import_id,1,$4,-4500,'POS 881' FROM came`,
              [w.tenantId, w.environmentId, COMPANY, DAY, manager],
            );
            account.put(
              { number: '1', day: DAY, value: -4_500, words: 'Paint shop' },
              { number: '2', day: DAY, value: 90_000, words: 'Rent in' },
              {
                number: '3',
                day: DAY,
                value: -100,
                words: 'On hold',
                state: 'pending',
              },
            );
            await pass();
            const [feed] = await rows('feeds');
            assert.equal(feed!.values[OUTSIDE_FEEDS.stands], 'works');
            assert.ok(feed!.values[OUTSIDE_FEEDS.good]);
            assert.equal(String(feed!.values[OUTSIDE_FEEDS.waits]), '1');
            const lines = await rows('lines');
            assert.deepEqual(
              lines.map(({ values }) => values[BANK_LINES.words]).sort(),
              ['POS 881', 'Rent in'],
            );
            const became = Object.fromEntries(
              (await rows('rows')).map(({ values }) => [
                String(values[OUTSIDE_ROWS.words]),
                values[OUTSIDE_ROWS.became],
              ]),
            );
            assert.deepEqual(became, {
              'Paint shop': 'waits_alike',
              'Rent in': 'stands',
              'On hold': 'pending',
            });
          },
        );

        await t.test('a person answers the row that waits', async () => {
          const row = (await rows('rows')).find(
            ({ values }) => values[OUTSIDE_ROWS.words] === 'Paint shop',
          )!;
          const asked = await press('rows', 'answerRow', {}, row.rowId);
          assert.match(asked.review, /Paint shop.*POS 881/u);
          const done = await press(
            'rows',
            'answerRow',
            { answer: 'same' },
            row.rowId,
          );
          assert.match(done.says, /The row is answered/u);
          const again = await press(
            'rows',
            'answerRow',
            { answer: 'same' },
            row.rowId,
          );
          assert.match(again.says, /waits for no answer/u);
          assert.equal((await rows('lines')).length, 2);
        });

        await t.test(
          'a refused key is said with what to do; a new one goes on; the end says where the key is taken away',
          async () => {
            const { rowId } = (await rows('feeds'))[0]!;
            services.state.key = 'another';
            await pass();
            const [broken] = await rows('feeds');
            assert.match(
              String(broken!.values[OUTSIDE_FEEDS.why]),
              /Give a new one\. Bring lines in by file meanwhile\./u,
            );
            // It is told to who made it: one row, however often it was tried.
            await pass();
            await pass();
            const told = await rows('told');
            assert.deepEqual(
              told.map(({ values }) => values[NOTICE.title]),
              ['Day to day'],
            );
            assert.match(
              String(told[0]!.values[NOTICE.words]),
              /does not take the key any more.*by file meanwhile/u,
            );
            // Whoever may not read one of the lists is told that, and never another value.
            const { asked } = await oneListAway({
              admin: w.pool,
              gateway: w.app.runtime.queryGateway,
              run: (work) =>
                w.app.runtime.entry.run({ headers: MANAGER }, (view) =>
                  work(view as never),
                ),
              company: COMPANY,
            });
            for (const source of [
              'northstar.outside:source.connections',
              'northstar.outside:source.rows',
              'northstar.notices:source.mine',
            ])
              assert.ok(asked.includes(source), `${source} was not asked`);
            assert.match(
              (await press('feeds', 'askRowsNow', {}, rowId)).says,
              /does not take the key any more/u,
            );
            assert.match(
              (await press('feeds', 'renewRowsKey', { key: 'another' }, rowId))
                .says,
              /has its new key/u,
            );
            await pass();
            const [works] = await rows('feeds');
            assert.equal(works!.values[OUTSIDE_FEEDS.stands], 'works');
            assert.deepEqual(await rows('told'), []);
            // An answer that cannot be read is a break as well, and told once.
            const unread = {
              change: (answer: Record<string, unknown>) => ({
                ...answer,
                bookmark: 'a zero sign \u0000',
              }),
            };
            for (let nth = 0; nth < 2; nth += 1) {
              services.state.turns.push(unread);
              await pass();
              const [one, ...others] = await rows('told');
              assert.deepEqual(others, []);
              assert.match(
                String(one!.values[NOTICE.words]),
                /cannot be used.*by file meanwhile/u,
              );
            }
            await pass();
            assert.deepEqual(await rows('told'), []);
            assert.match(
              String(works!.values[OUTSIDE_FEEDS.key]),
              /under Keys/u,
            );
            assert.match(
              (await press('feeds', 'rowsKeyGone', {}, rowId)).says,
              /taken away there/u,
            );
            const ended = await press('feeds', 'endRows', {}, rowId);
            assert.match(ended.review, /Every line it brought stays/u);
            assert.match(ended.says, /still works at the service/u);
            assert.equal((await rows('lines')).length, 2);
            assert.equal(
              (await rows('feeds'))[0]!.values[OUTSIDE_FEEDS.stands],
              'ended',
            );
          },
        );

        await t.test(
          'the key stands on no page, sealed or not, and nowhere in clear in the database',
          async () => {
            assert.ok(seen.length > 10);
            for (const html of seen) {
              assert.ok(!html.includes(KEY) && !html.includes('made up &lt;'));
            }
            const { rows: kept } = await w.pool.query<{ all: string }>(
              `SELECT string_agg(to_jsonb(s)::text || convert_from(decode(replace(encode(s.ciphertext,'hex'),'00',''),'hex'),'LATIN1'),' ') AS all
                 FROM platform.connection_secret_slots s`,
            );
            assert.ok(!kept[0]!.all.includes('only reads'));
          },
        );
      } finally {
        await signer.close();
        await rowsPool.end();
      }
    });
  },
);

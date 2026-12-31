// postgres-suite: postgres-704 (estimate 195 s)
/**
 * BOOKS-PROOF-1: every answer and act of the assistant shows how. On kettles, a
 * type the test makes, and on the books: the proof and the act are there
 * together or not at all, nobody can change it, a figure of last month still
 * shows what was read then beside what has changed since, each value goes only
 * to who may read it, and one press takes an act back where its engine can.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  TRAIL,
  TRAIL_ACTS_SOURCE,
  TRAIL_READS_SOURCE,
} from '../../packages/canonical-model/src/ai-trail-source.js';
import { reportQueryId } from '../../packages/canonical-model/src/declared-report.js';
import { seenFields } from '../../packages/postgres-provider/src/seen-by-person.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  applied,
  KETTLE,
  KETTLES,
  kettle,
} from '../helpers/books-ask-design.js';
import { fill, person, withoutRight } from '../helpers/books-ask-world.js';
import {
  DID,
  does,
  largestOf,
  BY_MAKER,
  MADE_BY,
  ofKettles,
  ofMetal,
  opened,
  placed,
  READ,
  reportNamed,
  trailReaders,
  type Told,
  withMakers,
} from '../helpers/books-proof-world.js';
import type { Json } from '../helpers/monthly-books-designs.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { LINEAGE_INSTALL_VOLUME } from '../helpers/postgres.js';
import { withResultMarks } from '../helpers/result-marks-world.js';

const LINES = 'northstar.ledger:source.posted_lines';
const NS = 'northstar.app';
const PRICE = kettle('price');
const edit = (target: string, price: string) => ({
  operationId: `${NS}:operation.custom_kettle_update`,
  target,
  patch: { [PRICE]: price },
});

test(
  'BOOKS-PROOF-1: every answer and act of the assistant shows how',
  { timeout: 900_000 },
  async (t) => {
    await withResultMarks(
      'books-proof',
      'bill',
      async (w) => {
        const { company } = await fill(w);
        const app = await opened(w, 'books-proof');
        const { list, ofRecord, as, back } = trailReaders(app.runtime);
        const { session, query } = person(
          { app: app.runtime } as never,
          company,
          {
            approve: () => Promise.resolve(true),
          },
        );
        const count = async (table: string) =>
          Number(
            (
              await w.pool.query<{ n: string }>(
                `SELECT count(*)::text AS n FROM platform.${table}`,
              )
            ).rows[0]!.n,
          );
        const priceOf = async (recordId: string) =>
          (await query(KETTLES.replace('_list', '_get'), { recordId }))
            .records[0].values[PRICE];
        const all = await query(KETTLES);
        assert.equal(all.noProof, undefined, 'the proof was not written');
        const { recordId } = (
          all.records as readonly { readonly recordId: string }[]
        ).find((one) => JSON.stringify(one).includes('Kettle 1'))!;

        await t.test('an act and its proof, in one transaction', async () => {
          session.noteRequest('What did steel cost in May? Then make it 130.');
          const steel = await query(LINES, {
            from: '2025-05',
            through: '2025-05',
            by: ['Account'],
            figures: ['net'],
            conditions: [
              { fieldId: 'account_kind', is: 'equal', value: 'Cost of sales' },
            ],
          });
          assert.equal(steel.outcome, 'exact', JSON.stringify(steel));
          await priceOf(recordId);
          const done = await does(session, [edit(recordId, '130')]);
          assert.match(JSON.stringify(done), /succeeded/u);
          const [act, answer] = (await list(DID, company)) as readonly Told[];
          assert.deepEqual(
            [act!.kind, act!.record_name, act!.under_what, act!.reads],
            ['Did something', 'Kettle 1', 'Your yes', '2'],
          );
          assert.equal(act!.what, 'Change: Kettle');
          assert.equal(act!.taking_back, 'The old values are written again');
          assert.deepEqual(
            [answer!.kind, answer!.record, answer!.taking_back],
            ['Answered', null, 'Nothing was changed'],
          );
          assert.equal(await count('agent_trail_ties'), 1);
          // The words of the person are kept nowhere in it.
          const { rows: found } = await w.pool.query(
            "SELECT 1 FROM platform.agent_trail_contents WHERE body::text LIKE '%What did steel cost%'",
          );
          assert.equal(found.length, 0, 'the person’s own sentence was kept');
        });

        const steelOn = async (record: string, actor?: string) =>
          (await ofRecord(
            TRAIL_READS_SOURCE,
            company,
            KETTLE,
            record,
            actor,
          ))!.find(({ row }) => row === '5000 Steel');
        await t.test('a figure as it was, beside what changed', async () => {
          await (
            await w.journal(
              company,
              [
                ['5000', 'debit', '100.01'],
                ['1010', 'credit', '100.01'],
              ],
              {},
              { date: '2025-05-29' },
            )
          ).post();
          const steel = (await steelOn(recordId))!;
          assert.deepEqual(
            [steel.then, steel.now, steel.changed_by],
            ['3460.74 CAD', '3560.75 CAD', '100.01 CAD'],
          );
          assert.equal(steel.for_which_days, '2025-05-01 to 2025-05-31');
          const seen = (await ofRecord(
            TRAIL_READS_SOURCE,
            company,
            KETTLE,
            recordId,
          ))!.find(({ figure }) => figure === 'Version 1')!;
          assert.match(seen.then!, /Metal: Copper; Price: 120\.1/u);
          assert.deepEqual(
            [seen.now, seen.changed_by],
            ['Version 2', 'Price: 130.00'],
          );
        });

        await t.test('nobody can change or take away a proof', async () => {
          for (const sql of [
            "UPDATE platform.agent_trail SET under='{}'",
            'DELETE FROM platform.agent_trail',
            'TRUNCATE platform.agent_trail CASCADE',
            "UPDATE platform.agent_trail_contents SET body='{}'",
            'DELETE FROM platform.agent_trail_contents',
            'UPDATE platform.agent_trail_ties SET revision=9',
            'DELETE FROM platform.agent_trail_ties',
          ]) {
            const client = await w.pool.connect();
            try {
              await client.query('BEGIN');
              await assert.rejects(
                client.query(sql),
                /agent\.proofKept/u,
                `a proof was changed: ${sql}`,
              );
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          }
          const { rows } = await w.pool.query<{ may: boolean }>(
            `SELECT bool_or(has_table_privilege(r,'platform.'||t,p)) AS may
               FROM unnest(ARRAY['north_star_runtime','north_star_workflow_worker']) r,
                 unnest(ARRAY['agent_trail','agent_trail_contents','agent_trail_ties']) t,
                 unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) p`,
          );
          assert.equal(rows[0]!.may, false);
        });

        const { operationGateway, operationMediation, agentTrail } =
          app.runtime;
        /** The assistant's own way to the gateway, without its session. */
        const direct = (price: string) =>
          as('manager', async (view) => {
            const operationId = `${NS}:operation.custom_kettle_update`;
            const { records } = await app.runtime.queryGateway.invoke(
              view as never,
              {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: KETTLES.replace('_list', '_get'),
                arguments: {
                  recordId,
                  [`${NS}:parameter.custom_kettle_get_legal_entity_scope`]:
                    company,
                },
              },
            );
            const input = {
              recordId,
              expectedRevision: records[0]!.revision,
              patch: { [PRICE]: price },
            };
            const done = await operationGateway.invoke(
              view as never,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                idempotencyKey: randomUUID(),
                confirmationGrant: null,
              },
              operationMediation.issueInvocation(view as never, 'AGENT'),
            );
            return done.outcome;
          });
        await t.test('no act without its proof', async () => {
          const acts = await count('agent_trail_ties');
          await assert.rejects(
            agentTrail.during(randomUUID(), () => direct('1')),
            () => true,
            'an act was done under a proof that is not there',
          );
          assert.equal(await count('agent_trail_ties'), acts);
          assert.equal(await priceOf(recordId), '130');
          // By a way that names none, the row says so itself.
          assert.equal(await direct('131'), 'succeeded');
          const [bare] = await list(DID, company);
          assert.equal(bare!.under_what, 'Its proof was not written down');
          assert.equal(bare!.record_name, 'Kettle 1');
          assert.equal(await direct('130'), 'succeeded');
        });

        await t.test('one press takes it back, once', async () => {
          // Somebody changes it after the assistant did.
          assert.equal(await direct('130.5'), 'succeeded');
          const mine = (await list(DID, company)).find(
            ({ under_what }) => under_what === 'Your yes',
          )!;
          const early = await (await back(company, mine.rowId)).read();
          assert.equal(early?.kind, 'refused', JSON.stringify(early));
          assert.match(
            JSON.stringify(early),
            /was changed after the assistant did this/u,
          );
          await priceOf(recordId);
          await does(session, [edit(recordId, '140')]);
          const [last] = await list(DID, company);
          const button = await back(company, last!.rowId);
          const seen = await button.read();
          assert.ok(seen?.kind === 'review', JSON.stringify(seen));
          assert.match(JSON.stringify(seen), /140\.00.*130\.50/u);
          const done = await button.yes(seen as never);
          assert.equal(done?.kind, 'done', JSON.stringify(done));
          assert.equal(await priceOf(recordId), '130.5');
          const again = await (await back(company, last!.rowId)).read();
          assert.equal(again?.kind, 'refused');
        });

        await t.test('told only to who may read it today', async () => {
          const colleague = await list(DID, company, 'buyer');
          assert.ok(colleague.length > 0, 'a colleague sees no act at all');
          assert.ok(
            colleague.every(({ kind }) => kind !== 'Answered'),
            'a colleague was told of an answer',
          );
          const without = withoutRight(w);
          await without(
            `${NS}:permission.bookkeeping_report_read`,
            async () => {
              const rows = (await ofRecord(
                TRAIL_READS_SOURCE,
                company,
                KETTLE,
                recordId,
              ))!;
              assert.ok(rows.length > 0);
              assert.doesNotMatch(
                JSON.stringify(rows),
                /3460\.74|3560\.75|5000 Steel/u,
                'a figure was told to who may not read it',
              );
              assert.match(JSON.stringify(rows), /Not shown to you/u);
            },
          );
          await without(`${NS}:permission.custom_kettle_read`, async () => {
            const rows = await list(DID, company);
            assert.ok(
              rows.every(({ kind }) => kind === 'Answered'),
              'an act on a record that may not be read was told',
            );
            assert.doesNotMatch(
              JSON.stringify(await list(READ, company)),
              /120\.1|Kettle 1/u,
              'a record was told to who may not read it',
            );
          });
          assert.deepEqual(
            await list(DID, await w.company()),
            [],
            'another company was told of it',
          );
        });
        await t.test(
          'each right away in turn: less, never another',
          async () => {
            const { asked } = await oneListAway({
              admin: w.pool,
              gateway: app.runtime.queryGateway as never,
              run: (work) => as('manager', work),
              company,
              // Judged one by one: a value that is kept back leaves its place empty.
              emptied: [
                TRAIL.what,
                TRAIL.record,
                TRAIL.title,
                TRAIL.from,
                TRAIL.time,
                TRAIL.row,
                TRAIL.figure,
                TRAIL.now,
                TRAIL.change,
              ],
              instead: { [TRAIL.then]: 'Not shown to you' },
            });
            assert.deepEqual([...asked].sort(), [
              'northstar.aitrail:source.acts',
              'northstar.aitrail:source.reads',
            ]);
          },
        );

        // ---- What an old figure came from ------------------------------------
        const authored = w.authored as never;
        const byMaker = reportQueryId(reportNamed(authored, BY_MAKER));
        const income = reportQueryId(reportNamed(authored, 'How we did'));
        const buyerId = await as('buyer', (view) =>
          Promise.resolve(view.principalId),
        );
        const buyerWithout = withoutRight(w, buyerId);
        const made = async (
          type: string,
          values: Record<string, string>,
          relations: Record<string, string> = {},
        ) => {
          const id = randomUUID();
          const done = await w.world.invoke(`custom_${type}_create`, {
            recordId: id,
            legalEntityId: company,
            values,
            relations,
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          return id;
        };
        const named = (name: string) => ({
          [`${NS}:field.custom_maker_name`]: name,
        });
        const makers = [
          await made('maker', named('Twin')),
          await made('maker', named('Twin')),
          await made('maker', named('Solo')),
        ];
        const priced = (maker: string, price: string) =>
          made(
            'kettle',
            { [kettle('name')]: 'Made', [PRICE]: price },
            { [MADE_BY]: maker },
          );
        await priced(makers[0]!, '10');
        await priced(makers[1]!, '20');
        const changed = await priced(makers[2]!, '40');
        const readOn = async (actor?: string) =>
          (await ofRecord(
            TRAIL_READS_SOURCE,
            company,
            KETTLE,
            changed,
            actor,
          ))!;
        const twins = (rows: readonly Told[]) =>
          rows
            .filter(({ row }) => row === 'Twin')
            .map(({ then, now, changed_by }) => [then, now, changed_by])
            .sort(([a], [b]) => (a! < b! ? -1 : 1));

        await t.test('two of one name are told apart', async () => {
          session.noteRequest('Which maker is worth most, and how did we do?');
          const answer = await query(byMaker);
          assert.equal(answer.outcome, 'exact', JSON.stringify(answer));
          assert.doesNotMatch(
            JSON.stringify(answer),
            new RegExp(makers[0]!, 'u'),
            'the AI was given what only the proof keeps',
          );
          const books = await query(income, {
            from: '2025-05-01',
            through: '2025-05-31',
          });
          assert.equal(books.outcome, 'exact', JSON.stringify(books));
          await priceOf(changed);
          await does(session, [edit(changed, '41')]);
          await priced(makers[0]!, '5');
          assert.deepEqual(
            twins(await readOn()),
            [
              ['10.00 CAD', '15.00 CAD', '5.00 CAD'],
              ['20.00 CAD', '20.00 CAD', 'Nothing'],
            ],
            'a figure of another record of the same name stands as “now”',
          );
        });

        const MAKERS = `${NS}:permission.custom_maker_read`;
        const LEDGER = `${NS}:permission.bookkeeping_report_read`;
        /** Whether the buyer may be told this report in a question. */
        const toldOn = (queryId: string) =>
          as('buyer', async (view) =>
            (await seenFields(app.runtime, view, company, [queryId])).get(
              queryId,
            ),
          );
        await t.test(
          'a report by a linked record that is kept is not whole',
          async () => {
            assert.equal(twins(await readOn('buyer')).length, 2);
            assert.equal((await toldOn(byMaker))?.see, 'yes');
            await buyerWithout(MAKERS, async () => {
              // They may open the report all the same.
              assert.equal(
                await as('buyer', (view) =>
                  app.runtime.queryGateway.previewReport(
                    view as never,
                    byMaker,
                    company,
                  ),
                ),
                true,
              );
              const rows = await readOn('buyer');
              assert.doesNotMatch(
                JSON.stringify(rows),
                /Twin|Solo|15\.00/u,
                'a name was told to who may not read that record',
              );
              assert.match(JSON.stringify(rows), /Not shown to you/u);
              assert.equal(
                (await toldOn(byMaker))?.see,
                'hidden',
                'a figure by a kept name passes in a question to a colleague',
              );
            });
          },
        );

        // Each change is made on the design as the one before left it.
        let design = authored as Json;
        const live = async (
          customize: Awaited<ReturnType<typeof placed>>,
          change: (now: Json) => unknown,
        ) => {
          const patch = change(design);
          await customize.live(patch);
          design = applied(design, [patch as Json]);
        };
        await t.test(
          'a report that asks something else now gives no difference',
          async () => {
            const customize = await placed(w, 'books-proof');
            // The same list and fields, but the largest in place of the sum.
            await live(customize, largestOf);
            await customize.close();
            const since = 'The report was changed since';
            assert.deepEqual(
              twins(await readOn()),
              [
                ['10.00 CAD', '10.00 CAD', since],
                ['20.00 CAD', '20.00 CAD', since],
              ],
              'another sum stands as if the records had changed',
            );
          },
        );

        await t.test(
          'a report that reads something else now tells its old figures to who asked alone',
          async () => {
            const sales = (rows: readonly Told[]) =>
              rows.find(({ row }) => row === 'Sales');
            assert.equal(sales(await readOn())!.then, '7250.00 CAD');
            const customize = await placed(w, 'books-proof');
            await live(customize, ofMetal);
            await live(customize, (now) => ofKettles(now, 'How we did'));
            await customize.close();
            const mine = await readOn();
            assert.deepEqual(twins(mine), [
              ['10.00 CAD', 'Cannot be asked again', null],
              ['20.00 CAD', 'Cannot be asked again', null],
            ]);
            assert.deepEqual(
              [sales(mine)!.then, sales(mine)!.now],
              ['7250.00 CAD', 'Cannot be asked again'],
            );
            for (const [right, report] of [
              [MAKERS, byMaker],
              [LEDGER, income],
            ] as const)
              await buyerWithout(right, async () => {
                // What it reads today is theirs to read, whole.
                assert.equal((await toldOn(report))?.see, 'yes');
                const rows = await readOn('buyer');
                assert.match(JSON.stringify(rows), /Not shown to you/u);
                assert.doesNotMatch(
                  JSON.stringify(rows),
                  /Twin|Solo|7250/u,
                  'an old figure was told by a right to what the report reads now',
                );
              });
          },
        );

        await t.test('an act of any age is taken back', async () => {
          await priceOf(changed);
          await does(session, [edit(changed, '42')]);
          const actOn = async () =>
            (await ofRecord(TRAIL_ACTS_SOURCE, company, KETTLE, changed))![0]!;
          const { rowId } = await actOn();
          const { rows: answers } = await w.pool.query<{ reads_of: string }>(
            'SELECT reads_of FROM platform.agent_trail WHERE proof_id=$1',
            [rowId],
          );
          const answerId = answers[0]!.reads_of;
          // More newer rows than any one read of the list takes.
          await w.pool.query(
            `INSERT INTO platform.agent_trail(tenant_id,environment_id,proof_id,company_id,principal_id,kind,under)
               SELECT tenant_id,environment_id,gen_random_uuid(),company_id,principal_id,'answer','{}'
                 FROM platform.agent_trail, generate_series(1,5001) WHERE proof_id=$1`,
            [rowId],
          );
          const old = await actOn();
          assert.deepEqual(
            [old.rowId, old.taking_back],
            [rowId, 'The old values are written again'],
            'an act that is not among the newest is told as no change',
          );
          const button = await back(company, rowId);
          const seen = await button.read();
          assert.ok(seen?.kind === 'review', JSON.stringify(seen));
          assert.equal((await button.yes(seen as never))?.kind, 'done');
          assert.equal(await priceOf(changed), '41');
          // The same rights as in the list: a colleague's answer is not there.
          const other = await as('buyer', (view) =>
            agentTrail.rows(view, company, {
              types: [KETTLE],
              proofIds: [answerId],
              most: 1,
            }),
          );
          assert.deepEqual(other, [], 'an ID alone told an answer to others');
        });
        await app.close();
      },
      false,
      LINEAGE_INSTALL_VOLUME,
      withMakers,
    );
  },
);

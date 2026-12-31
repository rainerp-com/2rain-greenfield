// postgres-suite: postgres-360 (estimate 156 s)
/**
 * BOOKS-READ-1: what the assistant reads is whole. A made-up type with 300 wide
 * records, one of them with 500 lines: read in pages of any size, each comes
 * exactly once; an answer says which part it is; what cannot be gone on with is
 * refused. The books are read in `books-read-report.test.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { person, withoutRight, type Bag } from '../helpers/books-ask-world.js';
import {
  barge,
  BARGES,
  BOUND_FOR,
  CRATES,
  fillHarbour,
  HARBOUR_LINK,
  HARBOUR_READ,
  LINE_LINK,
  toTheEnd,
  withBarges,
} from '../helpers/books-read-world.js';
import { LINEAGE_INSTALL_VOLUME } from '../helpers/postgres.js';
import { withResultMarks } from '../helpers/result-marks-world.js';

const NS = 'northstar.app';
const HARBOUR_NAME = `${NS}:field.custom_harbour_name`;
const BARGE_READ = `${NS}:permission.custom_barge_read`;
const BARGE_CREATES = `${NS}:permission.custom_barge_create`;
const BARGE_CREATE = `${NS}:operation.custom_barge_create`;
const LEDGER = `${NS}:query.bookkeeping_gl_detail`;

test(
  'the assistant reads all of it, or knows that it did not',
  { timeout: 600_000 },
  async (t) => {
    await withResultMarks(
      'books-read',
      'bill',
      async (w) => {
        const company = await w.company();
        const other = await w.company();
        const { harbours, ids, first } = await fillHarbour(w, company, {
          barges: 300,
          crates: 500,
        });
        const { session, query } = person(w, company);
        const refused = async (
          queryId: string,
          input: Bag,
        ): Promise<string> => {
          const { content, isError } = await session.call('erp_query', {
            queryId,
            ...input,
          });
          assert.equal(isError, true, JSON.stringify(content));
          return String((content as Bag).error);
        };

        await t.test('a list in pages of any size', async () => {
          for (const limit of [undefined, 1, 7, 13, 50, 100]) {
            const parts = await toTheEnd(
              (more) => query(BARGES, {}, more),
              limit,
            );
            const seen = parts.flatMap(({ records }) =>
              (records as Bag[]).map(({ recordId }) => String(recordId)),
            );
            assert.equal(seen.length, 300, `limit ${String(limit)}`);
            assert.deepEqual(new Set(seen), new Set(ids.values()));
            // Each says where it stands, and the next begins right behind it.
            let before = 0;
            for (const { given, records } of parts) {
              assert.equal(
                given,
                `${String(before + 1)} to ${String(before + records.length)} of 300`,
              );
              before += records.length;
            }
          }
        });

        await t.test('the lines of one record', async () => {
          const parent = { relationId: LINE_LINK, recordId: first };
          for (const limit of [undefined, 33, 100]) {
            const parts = await toTheEnd(
              (more) => query(CRATES, { parent }, more),
              limit,
            );
            const marks = parts.flatMap(({ records }) =>
              (records as Bag[]).map(
                ({ values }) =>
                  values[`${NS}:field.custom_barge_lines_mark`] as string,
              ),
            );
            assert.equal(marks.length, 500);
            assert.equal(new Set(marks).size, 500);
          }
          const [part] = await toTheEnd((more) =>
            query(CRATES, { parent }, more),
          );
          // The lines on a record show their links by name too.
          assert.deepEqual(part!.records[0].links[BOUND_FOR], {
            [HARBOUR_NAME]: 'Fernmouth',
            recordId: harbours.Fernmouth,
          });
        });

        await t.test('a row that is too wide alone is refused', async () => {
          const { session: small } = person(w, company, {
            maximumResultCharacters: 1_200,
          });
          const { content, isError } = await small.call('erp_query', {
            queryId: BARGES,
          });
          assert.equal(isError, true);
          assert.match(
            JSON.stringify(content),
            /too much for one answer, so nothing of it is given.*"selection\\".*The largest: .*remark_/u,
          );
          const parts = await toTheEnd(async (more) => {
            const answer = await small.call('erp_query', {
              queryId: BARGES,
              selection: ['name'],
              ...more,
            });
            assert.equal(answer.isError, false, JSON.stringify(answer.content));
            return answer.content as Bag;
          });
          assert.equal(
            parts.reduce((sum, { records }) => sum + records.length, 0),
            300,
          );
          assert.deepEqual(Object.keys(parts[0]!.records[0].values), [
            barge('name'),
          ]);
        });

        await t.test('a search says how far it looks', async () => {
          const search = `${NS}:query.custom_barge_search`;
          const parts = await toTheEnd((more) =>
            query(search, { text: 'Barge' }, more),
          );
          const seen = parts.flatMap(({ records }) =>
            (records as Bag[]).map(({ recordId }) => recordId as string),
          );
          assert.equal(new Set(seen).size, seen.length);
          // 300 are called so; it says that it did not look at all of them.
          assert.equal(seen.length, 100);
          assert.match(
            parts[0]!.given,
            /^1 to \d+ of at least 100, there may be more$/u,
          );
          assert.match(parts[0]!.narrow, /Use more words/u);
        });

        await t.test('a mark that is not of this question', async () => {
          const { nextCursor } = await query(BARGES);
          assert.match(
            await refused(CRATES, { cursor: nextCursor }),
            /cursor is of another question/u,
          );
          for (const queryId of [LEDGER, `${NS}:query.custom_barge_search`])
            assert.match(
              await refused(queryId, {
                cursor: 'x',
                arguments: { text: 'Barge' },
              }),
              /cursor cannot be used here/u,
            );
        });

        await t.test('the same words in another order go on', async () => {
          const words: [string, unknown][] = [
            ['by', ['name']],
            [
              'conditions',
              [{ fieldId: 'berth', is: 'notEqual', value: 'Berth 1' }],
            ],
          ];
          const part = await query(BARGES, Object.fromEntries(words), {
            limit: 10,
          });
          assert.equal(part.rows.length, 10, JSON.stringify(part));
          const next = await query(
            BARGES,
            Object.fromEntries(words.toReversed()),
            { limit: 10, cursor: part.nextCursor },
          );
          assert.equal(next.outcome, 'exact', JSON.stringify(next));
          const names = [part, next].flatMap(({ rows }) =>
            (rows as Bag[]).map(({ row }) => String(row)),
          );
          assert.equal(new Set(names).size, 20, JSON.stringify(names));
        });

        await t.test('a mark of one person, sent by another', async () => {
          const { nextCursor } = await query(BARGES);
          assert.ok(nextCursor);
          // Somebody else, who may read barges but not whose they are.
          const {
            rows: [role],
          } = await w.pool.query<{ role_id: string }>(
            `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
             VALUES ($1,$2,gen_random_uuid(),'barges-alone') RETURNING role_id`,
            [...w.scope],
          );
          const colleague = await w.app.entry.run(
            { headers: { cookie: 'northstar-demo-actor=buyer' } },
            (view) => Promise.resolve(view.principalId),
          );
          await w.pool.query(
            `UPDATE platform.current_policy_memberships SET revoked_at=now()
              WHERE tenant_id=$1 AND principal_id=$2 AND revoked_at IS NULL`,
            [w.scope[0], colleague],
          );
          await w.pool.query(
            `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
             SELECT DISTINCT tenant_id,environment_id,$2::uuid,permission_id,resource_id
               FROM platform.current_policy_permission_grants
              WHERE tenant_id=$1 AND permission_id<>$3 AND revoked_at IS NULL`,
            [w.scope[0], role!.role_id, HARBOUR_READ],
          );
          await w.pool.query(
            `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
             VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)`,
            [...w.scope, colleague, role!.role_id, company],
          );
          await w.pool.query(
            'UPDATE platform.current_policy_epochs SET policy_version=policy_version+1 WHERE tenant_id=$1',
            [w.scope[0]],
          );
          const theirs = person(w, company, {
            personHeaders: { cookie: 'northstar-demo-actor=buyer' },
          });
          const own = await theirs.query(BARGES);
          assert.deepEqual(own.keptBack.what, [HARBOUR_LINK]);
          const { content, isError } = await theirs.session.call('erp_query', {
            queryId: BARGES,
            cursor: nextCursor,
          });
          assert.equal(isError, true, JSON.stringify(content));
          assert.match(
            JSON.stringify(content),
            /cursor is of another question/u,
          );
          assert.doesNotMatch(
            JSON.stringify([own, content]),
            /Slatequay|Fernmouth/u,
          );
        });

        await t.test('no example without the right to it', async () => {
          const wrong = {
            erp_query: { queryId: BARGES, arguments: { from_day: 'x' } },
            erp_plan: {
              intents: [{ operationId: BARGE_CREATE, fields: {} }],
            },
          };
          const shape = {
            intents: [{ operationId: BARGE_CREATE, patch: { x: 'y' } }],
          };
          const together = {
            queryId: BARGES,
            arguments: { by: ['name'], search: 'x' },
          };
          const said = async () =>
            Promise.all(
              (
                [
                  ['erp_query', wrong.erp_query],
                  ['erp_query', together],
                  ['erp_plan', wrong.erp_plan],
                  ['erp_plan', shape],
                ] as const
              ).map(async ([tool, input]) => {
                const answer = await person(w, company).session.call(
                  tool,
                  input,
                );
                assert.equal(answer.isError, true);
                return String((answer.content as Bag).error);
              }),
            );
          for (const one of await said())
            assert.match(one, /A right example: .*custom_barge/u);
          await withoutRight(w)(BARGE_READ, () =>
            withoutRight(w)(BARGE_CREATES, async () => {
              for (const one of await said()) {
                assert.match(one, /denied/u);
                assert.doesNotMatch(one, /example|custom_|berth/iu);
              }
            }),
          );
        });

        await t.test(
          'BATCH-298: what is missing is named only to who may use it',
          async () => {
            const said = async () => {
              const one = { operationId: BARGE_CREATE, values: {} };
              const { content } = await person(w, company).session.call(
                'erp_plan',
                { intents: [one, one] },
              );
              return JSON.stringify(content);
            };
            assert.match(await said(), /This is missing: custom_barge_create/u);
            await withoutRight(w)(BARGE_CREATES, async () => {
              const none = await said();
              assert.match(none, /denied/u);
              assert.doesNotMatch(none, /is missing|berth/iu);
            });
          },
        );

        await t.test('a word that is not known gives nothing', async () => {
          for (const input of [
            { arguments: { from_day: '2025-05-01' } },
            { period: '2025-05' },
          ])
            assert.match(
              await refused(BARGES, input),
              /does not know .*, so nothing is given A right example: \{"queryId"/u,
            );
        });

        await t.test('a word of a row is told where it stood', async () => {
          assert.deepEqual(
            [...session.used()].filter((id) => id.includes('harbour')),
            [`${NS}:query.custom_harbour_list`],
          );
        });

        await t.test('whose it is, as far as they may see it', async () => {
          // "Barge 170" is found as well, and not all fit in one answer.
          const found = await toTheEnd((more) =>
            query(BARGES, { search: 'Barge 17' }, more),
          );
          const seventeen = found
            .flatMap(({ records }) => records as Bag[])
            .find(({ recordId }) => recordId === ids.get('Barge 17'))!;
          assert.deepEqual(seventeen.links, {
            [HARBOUR_LINK]: {
              [HARBOUR_NAME]: 'Slatequay',
              recordId: harbours.Slatequay,
            },
          });
          assert.equal(found[0]!.keptBack, undefined);
          await withoutRight(w)(HARBOUR_READ, async () => {
            const parts = await toTheEnd((more) => query(BARGES, {}, more));
            const text = JSON.stringify(parts);
            assert.doesNotMatch(text, /Slatequay|Fernmouth/u);
            for (const id of Object.values(harbours))
              assert.ok(!text.includes(id), 'the ID of a kept record is told');
            assert.equal(
              parts.reduce((sum, { records }) => sum + records.length, 0),
              300,
            );
            assert.deepEqual(parts[0]!.keptBack.what, [HARBOUR_LINK]);
          });
          // Another company finds none of them, by no name.
          const there = await person(w, other).query(BARGES);
          assert.equal(there.outcome, 'not-found');
          assert.deepEqual(there.records, []);
        });
      },
      false,
      LINEAGE_INSTALL_VOLUME,
      withBarges,
    );
  },
);

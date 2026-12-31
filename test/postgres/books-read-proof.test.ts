// postgres-suite: postgres-233 (estimate 70 s)
/**
 * BOOKS-READ-1: what a read gave goes no further than the rights of whoever is
 * told of it: the names of linked records and the figures of the ledger, in the
 * proof of the assistant and in what a colleague may be told.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { TRAIL_READS_SOURCE } from '../../packages/canonical-model/src/ai-trail-source.js';
import { blackedOut } from '../../packages/operations-agent/src/trail-black-out.js';
import { keptFrom } from '../../packages/postgres-provider/src/seen-by-person.js';
import { person, withoutRight } from '../helpers/books-ask-world.js';
import {
  opened,
  READ,
  trailReaders,
  TRAIL_LISTS,
} from '../helpers/books-proof-world.js';
import {
  BARGES,
  fillHarbour,
  HARBOUR_READ,
  withBarges,
} from '../helpers/books-read-world.js';
import { applied } from '../helpers/books-ask-design.js';
import type { Json } from '../helpers/monthly-books-designs.js';
import { LINEAGE_INSTALL_VOLUME } from '../helpers/postgres.js';
import { withResultMarks } from '../helpers/result-marks-world.js';

const NS = 'northstar.app';
const LEDGER = `${NS}:query.bookkeeping_gl_detail`;
const NAME = `${NS}:field.custom_harbour_name`;
const withProof = (authored: Json): Json =>
  [TRAIL_LISTS.acts, TRAIL_LISTS.reads].reduce(
    (design, patch) => applied(design, [patch(design)]),
    withBarges(authored),
  );

test(
  'what was read goes no further than the rights of who is told of it',
  { timeout: 600_000 },
  async (t) => {
    assert.ok(TRAIL_READS_SOURCE);
    await withResultMarks(
      'books-read-proof',
      'bill',
      async (w) => {
        const company = await w.company();
        await fillHarbour(w, company, { barges: 3, crates: 0 });
        await w.pool.query(
          "INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),'1010','northstar.ledger:role.cash',true,'Bank')",
          [...w.scope, company],
        );
        const paper = await w.journal(
          company,
          [
            ...Array.from(
              { length: 59 },
              (_, at) => ['6000', 'debit', String(at + 1)] as const,
            ),
            ['1010', 'credit', '1770'],
          ],
          {},
          { date: '2025-05-10' },
        );
        await paper.post();
        const app = await opened(w, 'books-read-proof');
        const { list, as } = trailReaders(app.runtime);
        const { session, query } = person(
          { app: app.runtime } as never,
          company,
        );
        const without = withoutRight(w);
        /** What a colleague would not be told of what was read. */
        const kept = () =>
          as('manager', (view) =>
            keptFrom(app.runtime, view, company, session.used()),
          );

        await t.test('the name of a linked record', async () => {
          const answer = await query(BARGES);
          assert.equal(answer.noProof, undefined);
          assert.match(JSON.stringify(answer), /Slatequay/u);
          const told = async () =>
            JSON.stringify((await list(READ, company)).map(({ then }) => then));
          assert.match(await told(), /Barge 1.*; Harbour: Slatequay/u);
          assert.deepEqual(await kept(), []);
          await without(HARBOUR_READ, async () => {
            assert.match(await told(), /Barge 1/u);
            assert.doesNotMatch(await told(), /Slatequay|Fernmouth/u);
            assert.deepEqual(await kept(), ['Harbour']);
          });
        });

        await t.test('a name that no list of changes shows', () => {
          const answer = {
            records: [
              { links: { link: { recordId: 'x', [NAME]: 'Slatequay' } } },
            ],
          };
          assert.doesNotMatch(
            JSON.stringify(
              blackedOut(answer, {
                reversibility: new Map([
                  [
                    'any',
                    {
                      fields: [
                        { fieldId: NAME, because: ['oldValueRedacted'] },
                      ],
                    },
                  ],
                ]),
              } as never),
            ),
            /Slatequay/u,
          );
        });

        await t.test(
          'the second part of the ledger, then and now',
          async () => {
            const asked = { from: '2025-05-01', asOf: '2025-05-31' };
            const first = await query(LEDGER, asked);
            const second = await query(LEDGER, asked, {
              cursor: first.nextCursor,
              limit: 100,
            });
            assert.match(
              String(second.given),
              /^Journal lines: \d+ to \d+ of/u,
            );
            const read = async () =>
              (await list(READ, company)).filter(({ read_from }) =>
                /ledger/iu.test(read_from ?? ''),
              );
            const lines = await read();
            const figures = second.rows.flatMap((one: { figures: object }) =>
              Object.values(one.figures),
            );
            assert.ok(figures.length > 20);
            for (const { then, now, changed_by: change } of lines)
              assert.deepEqual([now, change], [then, 'Nothing']);
            assert.ok(
              lines.length >= figures.length,
              `${String(lines.length)} lines`,
            );
            await without(
              `${NS}:permission.bookkeeping_report_read`,
              async () => {
                const hidden = await list(READ, company);
                assert.doesNotMatch(JSON.stringify(hidden), /\d+\.00 CAD/u);
                assert.ok(
                  hidden.some(({ then }) => then === 'Not shown to you'),
                );
                assert.ok((await kept()).length > 0);
              },
            );
          },
        );
        await app.close();
      },
      false,
      LINEAGE_INSTALL_VOLUME,
      withProof,
    );
  },
);

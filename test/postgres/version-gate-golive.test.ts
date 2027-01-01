// postgres-suite: postgres-914 (estimate 150 s)
/**
 * PARTS-2-JOIN-1, the gate before the row of the live version (0519): journals, goods, the company itself, an
 * ending and a go-live in the same seconds. Nobody waits for ever, there is no circle, and nothing is posted after
 * the ending. The press of a reader of PRESS, with goods beside it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, seededId } from '../agent/agent-world.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  booksAuthored,
  firstOf,
  NS,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { drafted as draftedGoods } from '../helpers/followed-world.js';
import { lendingPart } from '../helpers/part-press-world.js';

const POST = `${NS}:operation.bookkeeping_draft_post`;
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
test(
  'money, a company, an ending and a go-live in the same second',
  { timeout: 600_000 },
  () =>
    withMonthlyBooks('version-gate-golive', [], async (w) => {
      const parts = await lendingPart(
        w.pool,
        { tenantId: w.tenantId, environmentId: w.environmentId },
        { acts: [POST], finishes: [] },
      );
      await parts.row(COMPANY, 'begun');
      const authored = booksAuthored([]);
      const { service, close } = await openCustomizeService({
        databaseUrl: w.databaseUrl,
        tenantSlug: 'version-gate-golive',
        compiledApplication: rentalApplication(
          authored as never,
          customPermissionBindings(authored),
        ),
      });
      try {
        const { entry, operationGateway, operationMediation } = w.world.runtime;
        const drafts: string[] = [];
        for (let n = 0; n < 24; n += 1) {
          const id = await w.journal(firstOf(0), 'Rent', [
            ['6000', 'D', '350'],
            ['1010', 'C', '350'],
          ]);
          await w.world.invoke('bookkeeping_draft_ready', {
            recordId: id,
            expectedRevision: 1,
          } as never);
          drafts.push(id);
        }
        const post = (id: string) =>
          entry
            .run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) => {
                const input = { recordId: id, expectedRevision: 2 };
                return operationGateway.invoke(
                  view,
                  {
                    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId: POST,
                    input,
                    idempotencyKey: randomUUID(),
                    confirmationGrant:
                      operationMediation.issueConfirmationGrant(
                        view,
                        POST,
                        input,
                      ),
                  },
                  operationMediation.issueInvocation(view, 'UI', COMPANY),
                );
              },
            )
            .then(
              ({ outcome }) => outcome as string,
              (error: Error) => error.message,
            );
        const entries = async () =>
          Number(
            (
              await w.pool.query<{ n: string }>(
                'SELECT count(*) n FROM platform.ledger_entries',
              )
            ).rows[0]!.n,
          );
        const item = seededId('Field notebook');
        const place = seededId('Calgary warehouse');
        const stock: (() => Promise<void>)[] = [];
        for (let n = 0; n < 16; n += 1)
          stock.push(
            await draftedGoods(w.world, COMPANY, item, place, [[null, '2']]),
          );
        const drafted = await service.draft(
          {
            kind: 'addRecordType',
            label: 'Kite',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
          } as never,
          'visualBuilder',
        );
        assert.equal(
          drafted.status,
          'drafted',
          JSON.stringify(drafted).slice(0, 500),
        );
        const { patchId } = drafted as { patchId: string };
        await service.approve(patchId);

        const round = async (
          ids: readonly string[],
          more: () => Promise<unknown>,
        ) => {
          let then = -1;
          const from = performance.now();
          let slowest = 0;
          const posts = ids.map(async (id, k) => {
            await sleep(k * 30);
            const at = performance.now();
            const said = await post(id);
            slowest = Math.max(slowest, performance.now() - at);
            return said;
          });
          const company = (async () => {
            const said: string[] = [];
            for (let n = 0; n < 6; n += 1) {
              const { revision } = await w.world.read('legal_entity', COMPANY);
              said.push(
                await w.world
                  .invoke('legal_entity_update', {
                    recordId: COMPANY,
                    expectedRevision: revision,
                    patch: {
                      [`${NS}:field.legal_entity_name`]: `Tidewater ${String(n)}`,
                    },
                  } as never)
                  .then(
                    ({ outcome }) => outcome,
                    (error: Error) => error.message,
                  ),
              );
            }
            return said;
          })();
          // Goods come in meanwhile: they take their stock first, and then the row.
          const goods = Promise.all(
            stock.splice(0, 8).map(async (paper, k) => {
              await sleep(k * 40);
              return paper().then(
                () => 'posted',
                (error: Error) => error.message,
              );
            }),
          );
          const other = more();
          await sleep(120);
          let ended = '';
          for (let tries = 1; tries < 9 && !ended; tries += 1)
            await parts
              .alone(async (client) => {
                await parts.add(client, {
                  company: COMPANY,
                  becomes: 'ending',
                });
                then = await entries();
                ended = `ended at try ${String(tries)}`;
              })
              .catch((error: Error) => {
                if (!/part\.busy|statement timeout/u.test(error.message))
                  ended = error.message;
              });
          const told = new Map<string, number>();
          for (const said of await Promise.all(posts))
            told.set(said, (told.get(said) ?? 0) + 1);
          const said = {
            ended,
            posts: [...told.keys()].sort(),
            slowest,
            company: await company,
            goods: await goods,
            other: await other,
          };
          console.log(`# ${JSON.stringify(said)}`);
          assert.match(ended, /^ended at try/u);
          // While a design goes live, what was begun under the older one is done again:
          // nothing of it is saved. Else every one is in.
          const live = said.other !== undefined;
          if (live) assert.equal(said.other, 'activated');
          for (const one of said.goods)
            assert.match(
              one,
              live
                ? /^posted$|^MODULE_WRITE_RELEASE_MOVED|^INVENTORY_POSTING_RELEASE_MISMATCH/u
                : /^posted$/u,
            );
          assert.ok(slowest < 10_000, `a press took ${String(slowest)} ms`);
          for (const one of said.posts)
            assert.match(
              one,
              /^succeeded$|“Lending” is ending|being changed right now/u,
            );
          return [then, await entries()] as const;
        };
        const [then, now] = await round(
          drafts.slice(0, 12),
          async () => undefined,
        );
        assert.equal(now, then, 'posted after the ending');
        await parts.row(COMPANY, 'begun');
        await round(drafts.slice(12), () =>
          service.activate(patchId).then(
            ({ status }) => status,
            (error: Error) => error.message,
          ),
        );
        const { rows } = await w.pool.query<{ d: string }>(
          'SELECT deadlocks::text d FROM pg_stat_database WHERE datname=current_database()',
        );
        assert.equal(rows[0]!.d, '0', 'somebody stood in a circle');
      } finally {
        await close();
      }
    }),
);

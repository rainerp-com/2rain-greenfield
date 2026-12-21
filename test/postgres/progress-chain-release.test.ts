// postgres-suite: postgres-116 (estimate 140 s)
// P2P-2 PROGRESS-CHAIN across releases (fix round 2, confirm item 1): a
// successor release drops the reversal link (design note 3.4's return shape, a
// reduce link on received). Reversed rows posted before stay netted in the
// chained cap, and the older release's reversal types still guard the reader.
// One chain only: a successor compile and activation costs about 40 s here, and
// the generic claims are proven on both chains in progress-chain.test.ts.
import assert from 'node:assert/strict';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { COMPANY } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { SALES_CHAIN } from '../fixtures/progress-chain.js';
import test from 'node:test';
import { chainLabel, id, inChain } from '../helpers/progress-chain-suite.js';

for (const names of [SALES_CHAIN])
  test(
    'P2P-2 chained progress across releases on the ' + chainLabel(names),
    { timeout: 900_000 },
    (t) =>
      inChain(t, names, async (suite) => {
        const {
          t,
          label,
          authored,
          initial,
          databaseUrl,
          kinds,
          order,
          post,
          refusedPost,
          nets,
          pin,
          pinOf,
          sqlRead,
          withoutReadGrant,
          use,
        } = suite;
        // Posted under the first release: 100 received, 20 reversed, 80 billed.
        const reversed = await order();
        await post(kinds.receive, reversed, '100');
        await post(kinds.reverse, reversed, '20');
        await post(kinds.bill, reversed, '80');
        const plain = await order('10');
        await post(kinds.receive, plain, '10');
        // The successor drops the reversal link and its reader entries.
        const next = structuredClone(authored);
        const reverseLink = 'northstar.app:link.' + kinds.reverse;
        next.progressLinks = next.progressLinks.filter(
          (l: { id: string }) => l.id !== reverseLink,
        );
        for (const q of next.queries)
          if (q.readModel?.binding)
            for (const type of [kinds.reverse, kinds.reverse + '_lines'])
              delete q.readModel.queries[id('entity', type)];
        const successor = rentalApplication(
          next,
          customPermissionBindings(next),
          parseCompiledApplication(initial).application,
        );
        const advanced = await startRuntime(databaseUrl, 'progress-chain', {
          compiledApplication: {
            schemaVersion: 'northstar.web:compiled-application-release/v2',
            bootstrap: initial.bootstrap,
            applications: [initial.application, successor.application],
          },
        });
        use(advanced);
        assert.notEqual(
          advanced.activeReleaseId,
          pin.release,
          JSON.stringify(advanced.customizationUpgrade),
        );
        const at = await pinOf(advanced);
        await t.test(
          'a release that drops the reversal link never makes reversed units billable again' +
            ' / ' +
            label,
          async () => {
            assert.match(
              await refusedPost(kinds.bill, reversed, '1'),
              /PROGRESS_QUANTITY_EXCEEDED/u,
              'a reversed unit became billable again',
            );
            assert.deepEqual(await nets(reversed), {
              received: '80',
              billed: '80',
            });
            // The reader withholds a row it cannot attribute (X31 rule).
            assert.equal(
              await sqlRead('billed', reversed, COMPANY, { at }),
              null,
              'a dropped reversal link staged a billable row',
            );
            // A plain line still bills under the successor.
            await post(kinds.bill, plain, '10');
          },
        );
        await t.test(
          'an older release still guards the reader with its reversal link types' +
            ' / ' +
            label,
          async () => {
            const src = await order('10');
            await post(kinds.receive, src, '3');
            assert.equal(
              (await sqlRead('billed', src, COMPANY, { at }))?.remaining,
              '3',
            );
            for (const type of [kinds.reverse, kinds.reverse + '_lines'])
              await withoutReadGrant(type, async () => {
                assert.equal(
                  await sqlRead('billed', src, COMPANY, { at }),
                  null,
                  'an older release reversal type was not guarded: ' + type,
                );
              });
          },
        );
      }),
  );

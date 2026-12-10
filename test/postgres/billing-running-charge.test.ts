// postgres-suite: postgres-96 (estimate 300 s)
/**
 * RUNNING-CHARGE-1 on PostgreSQL (design: docs/design-notes/RUNNING-CHARGE.md,
 * BILLING-BINDINGS §10, acceptance A12). A Customize-built saved view on the
 * agreement list shows "Running charge (before tax)" from the weekly plan the
 * member bound, read by the gateway per row on the page with the viewer's own
 * request view.
 *
 * - The cell is the quote's own charge: the same lines the record's quote
 *   reads and Generate drafts; drafting the bill does not change it (the quote
 *   is stateless). Shown only, never posted: the read writes nothing.
 * - A row whose quote refuses is blank with the quote's reason; the others
 *   still show.
 * - Hidden without the quote grant: the column is withheld, never zero, and
 *   the page does not show it (A12; the declared red probe judges the column
 *   by the list grant instead and must fail here).
 * - A 50-row page reads within the 3 s budget (design §3); a 51st row is
 *   refused, never read.
 *
 * Agreements and fee notes are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { performance } from 'node:perf_hooks';
import test from 'node:test';

import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  AGREEMENT_LIST,
  RUNNING_CHARGE_VIEW,
} from '../helpers/billing-drafts-fixture.js';
import { withBillingDraftsWorld } from '../helpers/billing-drafts-world.js';

const NS = 'northstar.app:';
const LIST_QUERY = `${NS}query.custom_agreement_list`;
const QUOTE = `${NS}query.custom_agreement_billing_quote`;
const QUOTE_GRANT = `${NS}permission.custom_agreement_billing_quote`;
const LIST_SCOPE = `${NS}parameter.custom_agreement_list_legal_entity_scope`;
const buyer = { headers: { cookie: 'northstar-demo-actor=buyer' } };

const listen = async (server: Server) => {
  await new Promise<void>((resolve, reject) =>
    server.once('error', reject).listen(0, '127.0.0.1', resolve),
  );
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return address.port;
};

test(
  'RUNNING-CHARGE-1: the agreement list shows each row its running charge from the bound plan, under the viewer’s grants',
  { timeout: 1_800_000 },
  async (t) => {
    await withBillingDraftsWorld(
      'billing-running-charge',
      { member: true, runningCharge: true },
      { daily: '30' },
      async (w) => {
        const runtime = () => w.world.runtime;
        const charges = (recordIds: readonly string[]) =>
          runtime().entry.run(buyer, (view) =>
            runtime().queryGateway.readRunningCharges(view, {
              listQueryId: LIST_QUERY,
              quoteQueryId: QUOTE,
              recordIds,
              company: COMPANY,
            }),
          );
        const server = createSurfaceRuntimeServer(runtime().entry, {
          queryGateway: runtime().queryGateway,
          operationGateway: runtime().operationGateway,
          operationMediation: runtime().operationMediation,
        });
        const origin = `http://127.0.0.1:${String(await listen(server))}`;
        const page = async () => {
          const url = new URL(origin);
          url.searchParams.set('surface', AGREEMENT_LIST);
          url.searchParams.set('view', RUNNING_CHARGE_VIEW);
          url.searchParams.set(LIST_SCOPE, COMPANY);
          const response = await fetch(url, { headers: buyer.headers });
          assert.equal(response.status, 200);
          return response.text();
        };
        /** The buyer's demo role holds every released grant: revoke one. */
        const quoteGrant = async (revoked: boolean) => {
          const changed = await w.pool.query(
            `UPDATE platform.current_policy_permission_grants g
                SET revoked_at = ${revoked ? 'transaction_timestamp()' : 'NULL'}
               FROM platform.current_policy_roles r
              WHERE (r.tenant_id, r.environment_id, r.role_id) = (g.tenant_id, g.environment_id, g.role_id)
                AND r.role_key = 'local-demo-full-release'
                AND g.tenant_id = $1 AND g.environment_id = $2 AND g.permission_id = $3`,
            [w.tenant, w.environment, QUOTE_GRANT],
          );
          assert.equal(changed.rowCount, 1, 'the buyer holds the quote grant');
        };
        const quoteCents = async (recordId: string) => {
          const quoted = await w.readQuote(recordId);
          const lines = ('quote' in quoted && quoted.quote
            ? quoted.quote
            : quoted) as unknown as {
            lines: readonly { entitlementCents: string }[];
          };
          return lines.lines.reduce(
            (sum, line) => sum + BigInt(line.entitlementCents),
            0n,
          );
        };
        const aspen = await w.service('Aspen');
        try {
          await t.test(
            'the list shows the charge to now; it is the quote’s and the bill’s, and reading it writes nothing',
            async () => {
              const recordId = aspen.hire.recordId;
              const before = await charges([recordId]);
              assert.equal(before.status, 'read', JSON.stringify(before));
              if (before.status !== 'read') return;
              const cell = before.cells[recordId]!;
              assert.equal(cell.status, 'charge', JSON.stringify(cell));
              if (cell.status !== 'charge') return;
              assert.equal(cell.currency, 'CAD');
              assert.equal(
                BigInt(cell.amount.replace('.', '')),
                await quoteCents(recordId),
                'the column must add up the quote’s own lines',
              );
              assert.equal(cell.amount, '210.00');
              const html = await page();
              assert.match(html, /Running charge \(before tax\)/u);
              assert.match(html, /210\.00 CAD/u);
              // Shown only, never posted: nothing was drafted by the read.
              assert.deepEqual(await aspen.lines(), []);
              assert.equal(await w.generate(recordId), 'succeeded');
              const drafted = (await aspen.lines()).reduce(
                (sum, line) => sum + BigInt(line.amount.replace('.', '')),
                0n,
              );
              assert.equal(
                drafted,
                BigInt(cell.amount.replace('.', '')),
                'the running charge must equal the drafted bill before tax',
              );
              const after = await charges([recordId]);
              assert.deepEqual(after, before, 'the drafted bill moved it');
            },
          );

          await t.test(
            'a row whose quote refuses is blank with its reason; the others still show',
            async () => {
              const later = await w.service('Birch', undefined, {
                starts: 5,
                ends: null,
              });
              const read = await charges([
                later.hire.recordId,
                aspen.hire.recordId,
              ]);
              assert.equal(read.status, 'read', JSON.stringify(read));
              if (read.status !== 'read') return;
              const refused = read.cells[later.hire.recordId]!;
              assert.equal(refused.status, 'refused', JSON.stringify(refused));
              if (refused.status !== 'refused') return;
              assert.ok(refused.reason.length > 0);
              assert.equal(read.cells[aspen.hire.recordId]!.status, 'charge');
              const html = await page();
              assert.ok(
                html.includes('data-charge-refused') &&
                  html.includes(refused.reason.replaceAll("'", '&#39;')),
                'the blank cell says why',
              );
            },
          );

          await t.test(
            'hidden without the quote grant: withheld, never zero, and not on the page',
            async () => {
              await quoteGrant(true);
              try {
                const read = await charges([aspen.hire.recordId]);
                assert.deepEqual(
                  read,
                  { status: 'withheld' },
                  'a viewer without the quote grant must not get the column',
                );
                const html = await page();
                assert.doesNotMatch(html, /Running charge/u);
                assert.doesNotMatch(html, /210\.00/u);
              } finally {
                await quoteGrant(false);
              }
            },
          );

          await t.test(
            'a 50-row page reads within the 3 s budget; a 51st row is refused',
            async () => {
              const ids = [aspen.hire.recordId];
              while (ids.length < 50)
                ids.push(
                  (await w.service(`Row ${String(ids.length)}`)).hire.recordId,
                );
              const started = performance.now();
              const read = await charges(ids);
              const elapsed = performance.now() - started;
              assert.equal(read.status, 'read');
              if (read.status !== 'read') return;
              assert.equal(Object.keys(read.cells).length, 50);
              assert.ok(
                Object.values(read.cells).every(
                  (cell) => cell.status === 'charge',
                ),
              );
              t.diagnostic(
                `50 running charges read in ${elapsed.toFixed(0)} ms`,
              );
              assert.ok(
                elapsed < 3_000,
                `50 rows took ${elapsed.toFixed(0)} ms (budget 3000 ms)`,
              );
              await assert.rejects(
                charges([...ids, randomUUID()]),
                /at most 50 distinct records/u,
              );
            },
          );
        } finally {
          await new Promise((resolve) => server.close(resolve));
        }
      },
    );
  },
);

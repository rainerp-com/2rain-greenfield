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
import { AGREEMENT } from '../helpers/role-binding-fixture.js';
import { runningChargeOf } from '../../packages/canonical-model/src/billing-running-charge.js';
import { BillingPlanSchema } from '../../packages/canonical-model/src/billing.js';
import { billingPricingPlan } from '../../packages/canonical-model/src/billing-normalization.js';
import { canonicalize } from '../../packages/canonical-model/src/canonicalize.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import {
  civil,
  withBillingDraftsWorld,
  type BillingDraftsWorld,
} from '../helpers/billing-drafts-world.js';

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
            'a row of another company is blank on the page; the others still show their own charge',
            async () => {
              // Option A reads the page once (one snapshot, one grant set, one
              // terms check); each row's record is still read in the page's
              // company. The declared red probe drops that per-row company
              // check, so the page's decision stands for every row.
              const other = randomUUID();
              const created = await w.world.invoke('legal_entity_create', {
                recordId: other,
                relations: {},
                values: {
                  [`${NS}field.legal_entity_name`]: 'Second company',
                  [`${NS}field.legal_entity_code`]: 'SECOND',
                  [`${NS}field.legal_entity_is_default`]: false,
                  [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
                },
              });
              assert.equal(
                created.outcome,
                'succeeded',
                JSON.stringify(created),
              );
              const moved = await w.service('Cedar');
              const table = w.physical(AGREEMENT);
              const changed = await w.pool.query(
                `UPDATE ${table.table} SET ${table.company} = $1 WHERE record_id = $2`,
                [other, moved.hire.recordId],
              );
              assert.equal(changed.rowCount, 1);
              const read = await charges([
                aspen.hire.recordId,
                moved.hire.recordId,
              ]);
              assert.equal(read.status, 'read', JSON.stringify(read));
              if (read.status !== 'read') return;
              assert.equal(
                read.cells[moved.hire.recordId]!.status,
                'refused',
                `a row of another company must be blank, got ${JSON.stringify(read.cells[moved.hire.recordId])}`,
              );
              assert.deepEqual(read.cells[aspen.hire.recordId], {
                status: 'charge',
                amount: '210.00',
                currency: 'CAD',
              });
            },
          );

          let priced: { readonly own: string; readonly base: string } | null =
            null;
          await t.test(
            'the page’s numbers are the single quote’s and Generate’s, row by row',
            async () => {
              // Four customers; Elm has its own price (a customer rate table)
              // and Hazel has Elm's dates on the base price, so a batched
              // terms read that gave a row another customer's terms moves a
              // number. Each row's cell must be its single quote's charge.
              const dogwood = await w.service('Dogwood', undefined, {
                starts: -3,
                ends: null,
              });
              const elm = await w.service('Elm', undefined, {
                starts: -10,
                ends: null,
              });
              const hazel = await w.service('Hazel', undefined, {
                starts: -10,
                ends: null,
              });
              const fir = await w.service('Fir', undefined, {
                starts: -17,
                ends: null,
              });
              await w.overrideRates(elm.customer, { daily: '40' });
              priced = { own: elm.customer, base: dogwood.customer };
              const rows = [dogwood, elm, hazel, fir];
              const page = await charges(rows.map((r) => r.hire.recordId));
              assert.equal(page.status, 'read', JSON.stringify(page));
              if (page.status !== 'read') return;
              const amounts = new Set<string>();
              const cells = page.cells;
              for (const row of rows) {
                const cell = cells[row.hire.recordId]!;
                const single = runningChargeOf(
                  await w.readQuote(row.hire.recordId),
                );
                assert.deepEqual(
                  cell,
                  single,
                  'the page must show the single quote’s charge',
                );
                assert.equal(cell.status, 'charge', JSON.stringify(cell));
                if (cell.status !== 'charge') return;
                amounts.add(cell.amount);
                const alone = await charges([row.hire.recordId]);
                assert.deepEqual(
                  alone.status === 'read' && alone.cells[row.hire.recordId],
                  cell,
                  'a one-row page must equal the many-row page',
                );
                // Not yet billed: the charge to date is what Generate drafts.
                assert.equal(await w.generate(row.hire.recordId), 'succeeded');
                const drafted = (await row.lines()).reduce(
                  (sum, line) => sum + BigInt(line.amount.replace('.', '')),
                  0n,
                );
                assert.equal(
                  drafted,
                  BigInt(cell.amount.replace('.', '')),
                  'the page’s charge must equal what Generate drafts',
                );
              }
              assert.equal(
                amounts.size,
                4,
                `rows differ: ${[...amounts].join(', ')}`,
              );
              const [, own, base] = rows.map(
                (r) =>
                  cells[r.hire.recordId] as {
                    readonly amount: string;
                  },
              );
              assert.notEqual(
                own!.amount,
                base!.amount,
                'Elm’s own price must apply, not the base price',
              );
            },
          );

          await t.test(
            'the page function checks the viewer’s quote grant and refuses more than 50 customers itself',
            async () => {
              // billing_quote_terms_page called directly, as the runtime role
              // with the buyer's identity: the gateway's own checks are not in
              // the way, so its RAISEs are what refuses.
              assert.ok(priced, 'the previous case set the customers');
              const { own, base } = priced;
              const ids = await runtime().entry.run(buyer, async (v) => ({
                principal: v.principalId,
                release: v.release.releaseId,
              }));
              const db = await w.pool.connect();
              let pricing = '';
              const page = (customers: readonly string[]) =>
                db.query<{
                  customer: string;
                  tables: { selector: { kind: string; customerId?: string } }[];
                }>(
                  'SELECT * FROM platform.billing_quote_terms_page($1,$2,$3,$4)',
                  [ids.release, COMPANY, pricing, customers],
                );
              const refused = async (
                customers: readonly string[],
                expected: Record<string, unknown>,
                message: string,
              ) => {
                await db.query('SAVEPOINT refused');
                await assert.rejects(page(customers), expected, message);
                await db.query('ROLLBACK TO SAVEPOINT refused');
              };
              try {
                await db.query('BEGIN');
                await db.query(
                  "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                  [w.tenant, w.environment, ids.principal],
                );
                // The plan exactly as the quote prices it: the release's own.
                const declared = (
                  await db.query<{ plans: unknown[] }>(
                    `SELECT north_star_internal.billing_projection($1,'surface-manifest')->'billingPlans' AS plans`,
                    [ids.release],
                  )
                ).rows[0]!.plans.map((p) => BillingPlanSchema.parse(p));
                const bound = declared.find(
                  (p) => p.bindings?.quoteQueryId === QUOTE,
                );
                assert.ok(bound, 'the release binds the quote');
                pricing = canonicalize(
                  billingPricingPlan(compileRatePlan(bound).plan),
                );
                await db.query('SET LOCAL ROLE north_star_runtime');
                // With the grant: each customer gets its own rate tables.
                const read = await page([own, base]);
                const byCustomer = new Map(
                  read.rows.map((r) => [
                    r.customer,
                    r.tables.map((t) => t.selector),
                  ]),
                );
                assert.deepEqual(
                  byCustomer.get(own)?.filter((x) => x.kind === 'customer'),
                  [{ kind: 'customer', customerId: own }],
                  'a customer’s own table must be in its own row',
                );
                assert.deepEqual(
                  byCustomer.get(base)?.filter((x) => x.kind === 'customer'),
                  [],
                  'another customer’s table must not be in this row',
                );
                await refused(
                  Array.from({ length: 51 }, () => randomUUID()),
                  { message: /BILLING_TERMS_PAGE_INVALID/u },
                  'a page function call with 51 customers must be refused',
                );
                await db.query('RESET ROLE');
                await quoteGrant(true);
                await db.query('SET LOCAL ROLE north_star_runtime');
                await refused(
                  [own],
                  { code: '42501' },
                  'the page function must refuse a viewer without the quote grant',
                );
              } finally {
                await db.query('ROLLBACK');
                db.release();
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

const HOUR = 3_600_000;
test(
  'RUNNING-CHARGE-1: a 50-row page on a possession plan (service-use arrears) reads within the 3 s budget',
  { timeout: 1_800_000 },
  async (t) => {
    await withBillingDraftsWorld(
      'billing-running-charge-possession',
      { possession: { maxBackdateDays: 2 }, runningCharge: true },
      { daily: '30' },
      async (w: BillingDraftsWorld) => {
        // Booking's decision clock, held by the test (billing-binding-possession).
        await w.pool.query(
          'CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)',
        );
        await w.pool.query(
          'INSERT INTO public.booking_test_clock VALUES (now())',
        );
        await w.pool.query(
          'CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$',
        );
        const clock = (at: number) =>
          w.pool.query('UPDATE public.booking_test_clock SET instant=$1', [
            new Date(at).toISOString(),
          ]);
        const midnight = async (days: number) => {
          const value = civil(days, true) as { civil: string; zone: string };
          return (
            await w.pool.query<{ at: Date }>(
              'SELECT ($1::timestamp AT TIME ZONE $2) AS at',
              [value.civil, value.zone],
            )
          ).rows[0]!.at.getTime();
        };
        // Agreed 5 days from 60 days ago (before America/Edmonton's November
        // 2026 rule change; see linked-step-return T19g), handed over at its
        // start and returned 2 days later: a closed cycle, due, CAD 60 a row.
        const start = await midnight(-60);
        const back = await midnight(-58);
        const rental = async (name: string) => {
          const s = await w.service(name, undefined, {
            starts: -60,
            ends: -55,
            midnight: true,
          });
          const unit = await s.equipment();
          await clock(start - HOUR);
          const held = await s.book('hold', {
            resourceId: unit,
            quantity: '1',
            interval: {
              kind: 'time',
              start: (civil(-60, true) as { civil: string }).civil,
              end: (civil(-55, true) as { civil: string }).civil,
            },
          });
          const confirmed = await s.book('confirm', {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
          });
          await clock(start);
          const out = await s.book('start', {
            bookingId: confirmed.bookingId,
            bookingRevision: confirmed.revision,
            reason: null,
          });
          await clock(back);
          await s.book('return', {
            bookingId: out.bookingId,
            bookingRevision: out.revision,
            reason: null,
          });
          return s.hire.recordId;
        };
        const ids: string[] = [];
        while (ids.length < 50)
          ids.push(await rental(`Possession ${String(ids.length)}`));
        const charges = () =>
          w.world.runtime.entry.run(buyer, (view) =>
            w.world.runtime.queryGateway.readRunningCharges(view, {
              listQueryId: LIST_QUERY,
              quoteQueryId: QUOTE,
              recordIds: ids,
              company: COMPANY,
            }),
          );
        const timings: number[] = [];
        let first: Awaited<ReturnType<typeof charges>> | undefined;
        for (let run = 0; run < 3; run += 1) {
          const started = performance.now();
          const read = await charges();
          timings.push(performance.now() - started);
          first ??= read;
        }
        assert.ok(first && first.status === 'read', JSON.stringify(first));
        if (first.status !== 'read') return;
        assert.equal(Object.keys(first.cells).length, 50);
        for (const id of ids)
          assert.deepEqual(
            first.cells[id],
            { status: 'charge', amount: '60.00', currency: 'CAD' },
            `a possession row must show its two days held, got ${JSON.stringify(first.cells[id])}`,
          );
        assert.deepEqual(
          first.cells[ids[0]!],
          runningChargeOf(await w.readQuote(ids[0]!)),
          'the page must show the single quote’s charge',
        );
        t.diagnostic(
          `50 possession running charges read in ${timings.map((ms) => ms.toFixed(0)).join(', ')} ms`,
        );
        assert.ok(
          timings[0]! < 3_000,
          `50 possession rows took ${timings[0]!.toFixed(0)} ms (budget 3000 ms)`,
        );
      },
    );
  },
);

/** RUNNING-CHARGE-2: the reads its PostgreSQL scenarios share. */
import assert from 'node:assert/strict';
import type { Server } from 'node:http';

import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import type { ChargesSoFar } from '../../packages/canonical-model/src/billing-running-charge.js';
import { COMPANY } from '../agent/agent-world.js';
import { AGREEMENT_LIST, CHARGE_VIEW } from './billing-drafts-fixture.js';
import { civil, type BillingDraftsWorld } from './billing-drafts-world.js';
import { AGREEMENT } from './role-binding-fixture.js';

const NS = 'northstar.app:';
export const QUOTE = `${NS}query.custom_agreement_billing_quote`;
export const buyer = { headers: { cookie: 'northstar-demo-actor=buyer' } };

export const cents = (amount: string) => BigInt(amount.replace('.', ''));

/** The cells of one page, or a failure that prints what came back. */
export function cellsOf(read: ChargesSoFar) {
  assert.equal(read.status, 'read', JSON.stringify(read));
  return read.status === 'read' ? read.cells : {};
}

export function chargeReads(w: BillingDraftsWorld) {
  const agreements = w.physical(AGREEMENT).table;
  const read = async (
    recordIds: readonly string[],
    company: string | null = COMPANY,
  ) => {
    const { rows } = await w.pool.query<{ id: string; revision: number }>(
      `SELECT record_id::text AS id, revision::int AS revision FROM ${agreements} WHERE record_id = ANY($1::uuid[])`,
      [recordIds],
    );
    const revisions = new Map(rows.map((row) => [row.id, row.revision]));
    const { runtime } = w.world;
    return runtime.entry.run(buyer, (view) =>
      runtime.chargesSoFar.read(view, {
        quoteQueryId: QUOTE,
        records: recordIds.map((recordId) => ({
          recordId,
          revision: revisions.get(recordId) ?? 1,
        })),
        company,
      }),
    );
  };
  return {
    read,
    /** One record's charge so far, as a person who may see it reads it. */
    async charge(recordId: string) {
      const cell = cellsOf(await read([recordId]))[recordId];
      assert.ok(cell?.status === 'charge', JSON.stringify(cell));
      return cell;
    },
    drafted: async (service: {
      lines: () => Promise<readonly { readonly amount: string }[]>;
    }) =>
      (await service.lines()).reduce(
        (sum, line) => sum + cents(line.amount),
        0n,
      ),
  };
}

/** Take a permission from the everyday role, or give it back. */
export async function permissionGrant(
  w: BillingDraftsWorld,
  permission: string,
  revoked: boolean,
) {
  const changed = await w.pool.query(
    `UPDATE platform.current_policy_permission_grants g
        SET revoked_at = ${revoked ? 'transaction_timestamp()' : 'NULL'}
       FROM platform.current_policy_roles r
      WHERE (r.tenant_id, r.environment_id, r.role_id) = (g.tenant_id, g.environment_id, g.role_id)
        AND r.role_key = 'local-demo-full-release'
        AND g.tenant_id = $1 AND g.environment_id = $2 AND g.permission_id = $3`,
    [w.tenant, w.environment, `${NS}permission.${permission}`],
  );
  assert.equal(changed.rowCount, 1, permission);
}

const HOUR = 3_600_000;
/** Rentals of the possession fixture, with Booking's clock held by the test. */
export async function chargeRentals(w: BillingDraftsWorld) {
  await w.pool.query(
    'CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)',
  );
  await w.pool.query('INSERT INTO public.booking_test_clock VALUES (now())');
  await w.pool.query(
    'CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$',
  );
  const clock = async (days: number, offset = 0) => {
    const value = civil(days, true) as { civil: string; zone: string };
    await w.pool.query(
      "UPDATE public.booking_test_clock SET instant = ($1::timestamp AT TIME ZONE $2) + $3 * interval '1 millisecond'",
      [value.civil, value.zone, offset],
    );
  };
  const day = (days: number) => (civil(days, true) as { civil: string }).civil;
  // Agreed for five days from `ago` days ago, back after `held` days.
  return async (name: string, held: number, ago = 20) => {
    const s = await w.service(name, undefined, {
      starts: -ago,
      ends: 5 - ago,
      midnight: true,
    });
    const unit = await s.equipment();
    await clock(-ago, -HOUR);
    const hold = await s.book('hold', {
      resourceId: unit,
      quantity: '1',
      interval: { kind: 'time', start: day(-ago), end: day(5 - ago) },
    });
    const confirmed = await s.book('confirm', {
      bookingId: hold.bookingId,
      bookingRevision: hold.revision,
    });
    const start = async () => {
      await clock(-ago);
      return s.book('start', {
        bookingId: confirmed.bookingId,
        bookingRevision: confirmed.revision,
        reason: null,
      });
    };
    const back = async (out: { bookingId: string; revision: number }) => {
      await clock(held - ago);
      return s.book('return', {
        bookingId: out.bookingId,
        bookingRevision: out.revision,
        reason: null,
      });
    };
    return { s, start, back };
  };
}

/** The pages a person opens, over HTTP. */
export async function chargePages(w: BillingDraftsWorld) {
  const { runtime } = w.world;
  const server: Server = createSurfaceRuntimeServer(runtime.entry, {
    chargesSoFar: runtime.chargesSoFar,
    queryGateway: runtime.queryGateway,
    operationGateway: runtime.operationGateway,
    operationMediation: runtime.operationMediation,
  });
  await new Promise<void>((resolve, reject) =>
    server.once('error', reject).listen(0, '127.0.0.1', resolve),
  );
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const get = async (parameters: Record<string, string>) => {
    const url = new URL(`http://127.0.0.1:${String(address.port)}`);
    for (const [key, value] of Object.entries(parameters))
      url.searchParams.set(key, value);
    const response = await fetch(url, { headers: buyer.headers });
    const html = await response.text();
    assert.equal(response.status, 200, html.slice(0, 800));
    return html;
  };
  return {
    /** Where the pages are served, for a test that opens them in a browser. */
    baseUrl: `http://127.0.0.1:${String(address.port)}`,
    list: (page = '1') =>
      get({
        surface: AGREEMENT_LIST,
        view: CHARGE_VIEW,
        page,
        [`${NS}parameter.custom_agreement_list_legal_entity_scope`]: COMPANY,
      }),
    record: (recordId: string) =>
      get({
        surface: `${NS}surface.custom_agreement_detail`,
        record: recordId,
        [`${NS}parameter.custom_agreement_get_legal_entity_scope`]: COMPANY,
      }),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

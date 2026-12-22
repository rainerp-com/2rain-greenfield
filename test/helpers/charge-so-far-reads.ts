/** RUNNING-CHARGE-2: the reads its PostgreSQL scenarios share. */
import assert from 'node:assert/strict';
import type { Server } from 'node:http';

import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import type { ChargesSoFar } from '../../packages/canonical-model/src/billing-running-charge.js';
import { COMPANY } from '../agent/agent-world.js';
import { AGREEMENT_LIST, CHARGE_VIEW } from './billing-drafts-fixture.js';
import type { BillingDraftsWorld } from './billing-drafts-world.js';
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

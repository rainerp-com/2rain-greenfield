// postgres-suite: postgres-650 (estimate 60 s)
/**
 * PARTS-1, slice 2: a button that makes a draft invoice stores the invoice and its
 * lines by itself. What the company put on them and then put away is filled in
 * there too, a yes as well as a text; a box without a filler stays empty. On an
 * invoice and a service call that an owner builds in Customize.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { applyChain, baseAuthored } from '../helpers/change-history-fixture.js';
import {
  billServiceCall,
  DOCGEN_BILL as b,
  docgenBillTypes,
  docgenServiceCallType,
} from '../helpers/docgen-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { fixed, kitePart, without } from '../helpers/parts-away-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const TYPES = [b.invoice, b.invoiceLines];
const own = (entity: string, name: string) =>
  `${entity.replace(':entity.', ':field.')}_${name}`;
const LABELS = kitePart('Labels', {
  boxes: () =>
    TYPES.flatMap((entity) => [
      { fieldId: own(entity, 'shelf'), fill: fixed('No shelf') },
      { fieldId: own(entity, 'checked'), fill: fixed(true) },
      { fieldId: own(entity, 'remark') },
    ]),
});

function release() {
  const call = billServiceCall() as {
    target: { lines: Record<string, unknown> };
  };
  const {
    role: _role,
    taxCode: _tax,
    copy: _copy,
    ...lines
  } = call.target.lines;
  void [_role, _tax, _copy];
  const made = applyChain([
    docgenBillTypes(),
    docgenServiceCallType(),
    { ...call, target: { ...call.target, lines } },
    ...TYPES.flatMap((entity) =>
      [
        { label: 'Shelf', type: 'text' },
        { label: 'Checked', type: 'yesNo' },
        { label: 'Remark', type: 'text' },
      ].map((field) => ({ kind: 'addField', entity, field })),
    ),
  ] as never);
  assert.ok(made.status === 'applied', JSON.stringify(made));
  const design = { ...made.authored, package: baseAuthored().package };
  return rentalApplication(
    without(design, LABELS) as never,
    customPermissionBindings(design),
  );
}

test(
  'a draft invoice that a button makes holds the fillers of what is away',
  { timeout: 600_000 },
  async () => {
    await withEphemeralPostgres(
      'parts-away-bill',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const app = await startComposedApplication({
          databaseUrl,
          tenantSlug: 'parts-away-bill',
          port: 0,
          compiledApplication: release(),
        });
        try {
          const world = worldOver(app.runtime, String(connection.database));
          const rows = async (entity: string) =>
            (
              await pool.query<Record<string, unknown>>(
                `SELECT ${['shelf', 'checked', 'remark']
                  .map(
                    (name) =>
                      `${physicalNameFor('column', own(entity, name))} AS ${name}`,
                  )
                  .join(
                    ', ',
                  )} FROM north_star_module.${physicalNameFor('table', entity)} WHERE archived_at IS NULL`,
              )
            ).rows;
          const add = async (
            operation: string,
            values: Record<string, string>,
            relations: Record<string, string> = {},
            company = true,
          ) => {
            const recordId = randomUUID();
            const done = await world.invoke(operation, {
              recordId,
              ...(company && { legalEntityId: COMPANY }),
              values: Object.fromEntries(
                Object.entries(values).map(([name, value]) => [
                  b.field(name),
                  value,
                ]),
              ),
              relations,
            });
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return recordId;
          };
          const client = await add(
            'custom_client_create',
            { client_name: 'Noor' },
            {},
            false,
          );
          const call = await add(
            'custom_service_call_create',
            { service_call_name: 'SC-1', service_call_currency: 'CAD' },
            { [b.callClient]: client },
          );
          for (const [at, amount] of [
            ['1', '20'],
            ['2', '5'],
          ] as const)
            await add(
              'custom_service_call_lines_create',
              {
                service_call_lines_line_number: at,
                service_call_lines_amount: amount,
              },
              { [b.callLinesParent]: call },
            );
          const pressed = await world.invoke(
            'custom_service_call_invoice_generate',
            {
              recordId: call,
              expectedRevision: (await world.read('custom_service_call', call))
                .revision,
            },
          );
          assert.equal(pressed.outcome, 'succeeded', JSON.stringify(pressed));
          const filled = { shelf: 'No shelf', checked: true, remark: null };
          assert.deepEqual(await rows(b.invoice), [filled]);
          assert.deepEqual(await rows(b.invoiceLines), [filled, filled]);
        } finally {
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

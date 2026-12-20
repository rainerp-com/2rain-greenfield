// postgres-suite: postgres-119 (estimate 150 s)
/**
 * SHARED-RECORD-TYPE-1: two business setups share one record type through
 * Customize only. Business A builds an Invoice (with a lifecycle) and a
 * Rental order linking to it; business B brings its own Invoice and a Job.
 * The owner's "use the existing Invoice" choice is resolved into an ordinary
 * draft (preview, approval, release): only B's missing field and links are
 * added. Records saved before the merge are unchanged and readable, both
 * businesses' other records link to the one Invoice, and a conflicting
 * lifecycle and a conflicting unit are refused by name.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
const ent = (l: string) => `${NS}:entity.custom_${l}`;
const invoiceFields = (unit = 'kg') => [
  { label: 'Name', type: 'text', required: true },
  { label: 'Currency', type: 'currency', required: true },
  { label: 'Weight', type: 'quantity', scale: 2, unit },
];
const invoice = (fields: unknown[]) => ({
  kind: 'addRecordType',
  label: 'Invoice',
  companyOwnership: 'entityOwned',
  fields,
});
const lifecycle = (states: string[]) => ({
  kind: 'declareLifecycle',
  entity: ent('invoice'),
  initial: states[0],
  states: states.map((label) => ({ label })),
  transitions: [{ label: 'Issue', from: states[0], to: states[1] }],
});
const named = (label: string) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
});
const useExisting = [
  { incoming: 'Invoice', use: { kind: 'existing', entity: ent('invoice') } },
];
/** Business B's incoming set: its own Invoice, a Job and their links. */
const businessB = (states = ['Draft', 'Open'], unit = 'kg') => ({
  kind: 'changeSet',
  patches: [
    named('Job'),
    invoice([...invoiceFields(unit), { label: 'Notes', type: 'longText' }]),
    lifecycle(states),
    {
      kind: 'addLink',
      entity: ent('invoice'),
      label: 'Job',
      target: ent('job'),
    },
    {
      kind: 'addLink',
      entity: ent('job'),
      label: 'Invoice',
      target: ent('invoice'),
    },
  ],
});

test(
  'two setups share one Invoice through Customize: old records unchanged, both businesses link to it, conflicts refused by name',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'shared-record-type',
      async ({ connection }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'shared-record-type',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        const { service } = opened;
        try {
          // Business A.
          const a = await service.draft(
            {
              kind: 'changeSet',
              patches: [
                invoice(invoiceFields()),
                lifecycle(['Draft', 'Open']),
                named('Rental order'),
                {
                  kind: 'addLink',
                  entity: ent('rental_order'),
                  label: 'Invoice',
                  target: ent('invoice'),
                },
              ],
            },
            'visualBuilder',
          );
          assert.ok(a.status === 'drafted', JSON.stringify(a));
          await service.approve(a.patchId);
          await service.activate(a.patchId);
          const world = worldOver(app.runtime, String(connection.database));
          const first = await world.create('custom_invoice', {
            name: 'INV-A1',
            currency: 'CAD',
          });
          const order = await world.create(
            'custom_rental_order',
            { name: 'R1' },
            { invoice: first.recordId },
          );
          const before = await world.read('custom_invoice', first.recordId);

          // Without the choice, B's Invoice is still the duplicate it was.
          const plain = await service.draft(businessB(), 'visualBuilder');
          assert.equal(plain.status, 'refused');
          assert.equal(
            (plain as { code?: string }).code,
            'CUSTOMIZE_RECORD_TYPE_EXISTS',
          );
          // A conflicting lifecycle and a conflicting unit are refused by name.
          const states = await service.draft(
            { ...businessB(['Draft', 'Sent']), reuse: useExisting },
            'visualBuilder',
          );
          assert.equal(states.status, 'refused');
          assert.equal(
            (states as { code?: string }).code,
            'CUSTOMIZE_REUSE_CHOICE_NEEDED',
          );
          assert.match(
            (states as { message: string }).message,
            /rule declareLifecycle \(differs from the existing Invoice's declareLifecycle/u,
          );
          const unit = await service.draft(
            { ...businessB(['Draft', 'Open'], 'lb'), reuse: useExisting },
            'visualBuilder',
          );
          assert.equal(unit.status, 'refused');
          assert.match(
            (unit as { message: string }).message,
            /field Weight \(unit differ: quantity in lb here, quantity in kg on Invoice/u,
          );

          // The owner sees what "use existing" would do, then chooses it.
          const [proposal] = await service.proposeRecordTypeReuse(businessB());
          assert.deepEqual(
            proposal!.parts
              .filter((p) => 'outcome' in p && p.outcome === 'added')
              .map((p) => p.name),
            ['Notes', 'Job'],
          );
          const b = await service.draft(
            { ...businessB(), reuse: [proposal!.reuse] },
            'visualBuilder',
          );
          assert.ok(b.status === 'drafted', JSON.stringify(b));
          assert.deepEqual(
            b.reuse?.[0]?.parts.map((p) => `${p.name}:${p.outcome}`),
            [
              'Name:same',
              'Currency:same',
              'Weight:same',
              'Notes:added',
              'Job:added',
              'declareLifecycle:same',
            ],
          );
          // An ordinary draft: its preview names only the additions.
          assert.match(b.renderedDiff, /Notes/u);
          assert.doesNotMatch(b.renderedDiff, /Sent/u);
          await service.approve(b.patchId);
          await service.activate(b.patchId);

          // Records saved before the merge are unchanged and readable.
          const after = await world.read('custom_invoice', first.recordId);
          assert.deepEqual(
            {
              values: after.values,
              revision: (after as { revision?: unknown }).revision,
            },
            {
              values: {
                ...before.values,
                // The added optional field reads empty; nothing was rewritten.
                ...(`${NS}:field.custom_invoice_notes` in after.values
                  ? { [`${NS}:field.custom_invoice_notes`]: null }
                  : {}),
              },
              revision: (before as { revision?: unknown }).revision,
            },
          );
          // Business B's Job links to the one Invoice, and a new Invoice
          // carries B's field and its Job link; A's orders still link too.
          const job = await world.create(
            'custom_job',
            { name: 'J1' },
            { invoice: first.recordId },
          );
          const second = await world.create(
            'custom_invoice',
            { name: 'INV-B1', currency: 'CAD', notes: 'Repair visit' },
            { job: job.recordId },
          );
          const order2 = await world.create(
            'custom_rental_order',
            { name: 'R2' },
            { invoice: second.recordId },
          );
          // Each record page shows the record its link points at.
          const detail = async (local: string, recordId: string) => {
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', `${NS}:surface.${local}_detail`);
            url.searchParams.set('record', recordId);
            url.searchParams.set(
              `${NS}:parameter.${local}_get_legal_entity_scope`,
              COMPANY,
            );
            const response = await fetch(url, {
              headers: { cookie: 'northstar-demo-actor=manager' },
            });
            const html = await response.text();
            assert.equal(response.status, 200, html.slice(0, 600));
            return html;
          };
          assert.match(
            await detail('custom_rental_order', order.recordId),
            /INV-A1/u,
            'a record saved before the merge keeps its link',
          );
          assert.match(await detail('custom_job', job.recordId), /INV-A1/u);
          const shown = await detail('custom_invoice', second.recordId);
          assert.match(shown, /J1/u);
          assert.match(shown, /Repair visit/u);
          assert.match(
            await detail('custom_rental_order', order2.recordId),
            /INV-B1/u,
          );
          const invoices = await world.list(`${NS}:query.custom_invoice_list`);
          assert.deepEqual(
            invoices.map((r) => r.recordId).sort(),
            [first.recordId, second.recordId].sort(),
          );
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

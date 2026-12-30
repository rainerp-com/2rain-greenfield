"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-292 (estimate 369 s)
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
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app';
const ent = (l) => `${NS}:entity.custom_${l}`;
const invoiceFields = (unit = 'kg') => [
    { label: 'Name', type: 'text', required: true },
    { label: 'Currency', type: 'currency', required: true },
    { label: 'Weight', type: 'quantity', scale: 2, unit },
];
const invoice = (fields) => ({
    kind: 'addRecordType',
    label: 'Invoice',
    companyOwnership: 'entityOwned',
    fields,
});
const lifecycle = (states) => ({
    kind: 'declareLifecycle',
    entity: ent('invoice'),
    initial: states[0],
    states: states.map((label) => ({ label })),
    transitions: [{ label: 'Issue', from: states[0], to: states[1] }],
});
const named = (label) => ({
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
(0, node_test_1.default)('two setups share one Invoice through Customize: old records unchanged, both businesses link to it, conflicts refused by name', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('shared-record-type', async ({ connection }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'shared-record-type',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        const { service } = opened;
        try {
            // Business A.
            const a = await service.draft({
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
            }, 'visualBuilder');
            strict_1.default.ok(a.status === 'drafted', JSON.stringify(a));
            await service.approve(a.patchId);
            await service.activate(a.patchId);
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const first = await world.create('custom_invoice', {
                name: 'INV-A1',
                currency: 'CAD',
            });
            const order = await world.create('custom_rental_order', { name: 'R1' }, { invoice: first.recordId });
            const before = await world.read('custom_invoice', first.recordId);
            // Without the choice, B's Invoice is still the duplicate it was.
            const plain = await service.draft(businessB(), 'visualBuilder');
            strict_1.default.equal(plain.status, 'refused');
            strict_1.default.equal(plain.code, 'CUSTOMIZE_RECORD_TYPE_EXISTS');
            // A conflicting lifecycle and a conflicting unit are refused by name.
            const states = await service.draft({ ...businessB(['Draft', 'Sent']), reuse: useExisting }, 'visualBuilder');
            strict_1.default.equal(states.status, 'refused');
            strict_1.default.equal(states.code, 'CUSTOMIZE_REUSE_CHOICE_NEEDED');
            strict_1.default.match(states.message, /rule declareLifecycle \(differs from Invoice's declareLifecycle/u);
            const unit = await service.draft({ ...businessB(['Draft', 'Open'], 'lb'), reuse: useExisting }, 'visualBuilder');
            strict_1.default.equal(unit.status, 'refused');
            strict_1.default.match(unit.message, /field Weight \(unit differs: quantity, in lb, scale 2 here, quantity, in kg, scale 2 on Invoice/u);
            // The owner sees what "use existing" would do, then chooses it.
            const [proposal] = await service.proposeRecordTypeReuse(businessB());
            strict_1.default.deepEqual(proposal.parts
                .filter((p) => 'outcome' in p && p.outcome === 'added')
                .map((p) => p.name), ['Notes', 'Job']);
            const b = await service.draft({ ...businessB(), reuse: [proposal.reuse] }, 'visualBuilder');
            strict_1.default.ok(b.status === 'drafted', JSON.stringify(b));
            strict_1.default.deepEqual(b.reuse?.[0]?.parts.map((p) => `${p.name}:${p.outcome}`), [
                'Name:same',
                'Currency:same',
                'Weight:same',
                'Notes:added',
                'Job:added',
                'declareLifecycle:same',
            ]);
            // An ordinary draft: its preview names only the additions.
            strict_1.default.match(b.renderedDiff, /Notes/u);
            strict_1.default.doesNotMatch(b.renderedDiff, /Sent/u);
            // Review H4 / owner ruling 3: the report is stored with the change
            // and bound to the approval: the review text names each target;
            // the status list, a reload (a second approver) and the approval
            // all carry the same report.
            strict_1.default.match(b.renderedDiff, /Sharing a record type\nIncoming Invoice uses the existing record type Invoice \(northstar\.app:entity\.custom_invoice\)/u);
            strict_1.default.match(b.renderedDiff, /- field Weight: already there as Weight \(northstar\.app:field\.custom_invoice_weight\)/u);
            const listed = (await service.status()).patches.find((p) => p.patchId === b.patchId);
            strict_1.default.deepEqual(listed?.reuse, b.reuse);
            strict_1.default.match(listed?.displayLabel ?? '', /^Shares Invoice as Invoice/u);
            const reloaded = await service.reviewChange(b.patchId);
            strict_1.default.equal(reloaded.renderedDiff, b.renderedDiff);
            strict_1.default.deepEqual(reloaded.reuse, b.reuse);
            // A report sent with a change is refused: only the check makes one.
            const forged = await service.draft({
                kind: 'changeSet',
                patches: [named('Forged')],
                reuseReport: b.reuse,
            }, 'visualBuilder');
            strict_1.default.equal(forged.status, 'refused');
            const approved = await service.approve(b.patchId);
            strict_1.default.equal(approved.renderedDiff, b.renderedDiff);
            await service.activate(b.patchId);
            // Records saved before the merge are unchanged and readable.
            const after = await world.read('custom_invoice', first.recordId);
            strict_1.default.deepEqual({
                values: after.values,
                revision: after.revision,
            }, {
                values: {
                    ...before.values,
                    // The added optional field reads empty; nothing was rewritten.
                    ...(`${NS}:field.custom_invoice_notes` in after.values
                        ? { [`${NS}:field.custom_invoice_notes`]: null }
                        : {}),
                },
                revision: before.revision,
            });
            // Business B's Job links to the one Invoice, and a new Invoice
            // carries B's field and its Job link; A's orders still link too.
            const job = await world.create('custom_job', { name: 'J1' }, { invoice: first.recordId });
            const second = await world.create('custom_invoice', { name: 'INV-B1', currency: 'CAD', notes: 'Repair visit' }, { job: job.recordId });
            const order2 = await world.create('custom_rental_order', { name: 'R2' }, { invoice: second.recordId });
            // Each record page shows the record its link points at.
            const detail = async (local, recordId) => {
                const url = new URL('/', app.baseUrl);
                url.searchParams.set('surface', `${NS}:surface.${local}_detail`);
                url.searchParams.set('record', recordId);
                url.searchParams.set(`${NS}:parameter.${local}_get_legal_entity_scope`, agent_world_js_1.COMPANY);
                const response = await fetch(url, {
                    headers: { cookie: 'northstar-demo-actor=manager' },
                });
                const html = await response.text();
                strict_1.default.equal(response.status, 200, html.slice(0, 600));
                return html;
            };
            strict_1.default.match(await detail('custom_rental_order', order.recordId), /INV-A1/u, 'a record saved before the merge keeps its link');
            strict_1.default.match(await detail('custom_job', job.recordId), /INV-A1/u);
            const shown = await detail('custom_invoice', second.recordId);
            strict_1.default.match(shown, /J1/u);
            strict_1.default.match(shown, /Repair visit/u);
            strict_1.default.match(await detail('custom_rental_order', order2.recordId), /INV-B1/u);
            const invoices = await world.list(`${NS}:query.custom_invoice_list`);
            strict_1.default.deepEqual(invoices.map((r) => r.recordId).sort(), [first.recordId, second.recordId].sort());
            // Keep both: a third setup's Invoice becomes its own record type
            // under another name; every own identity follows it; the shared
            // Invoice and its records are untouched.
            const c = await service.draft({
                kind: 'changeSet',
                patches: [
                    invoice([
                        ...invoiceFields('lb'),
                        { label: 'Batch no', type: 'text' },
                    ]),
                    lifecycle(['Draft', 'Sent']),
                    named('Delivery'),
                    {
                        kind: 'addLink',
                        entity: ent('delivery'),
                        label: 'Invoice',
                        target: ent('invoice'),
                    },
                ],
                reuse: [
                    {
                        incoming: 'Invoice',
                        use: { kind: 'keepBoth', label: 'Freight invoice' },
                    },
                ],
            }, 'visualBuilder');
            strict_1.default.ok(c.status === 'drafted', JSON.stringify(c));
            strict_1.default.match(c.renderedDiff, /Incoming Invoice is kept as a separate record type named Freight invoice/u);
            await service.approve(c.patchId);
            await service.activate(c.patchId);
            const freight = await world.create('custom_freight_invoice', {
                name: 'FI-1',
                currency: 'CAD',
                batch_no: 'B7',
            });
            const delivery = await world.create('custom_delivery', { name: 'D1' }, { invoice: freight.recordId });
            strict_1.default.match(await detail('custom_delivery', delivery.recordId), /FI-1/u, "the kept type's link follows it");
            strict_1.default.deepEqual((await world.read('custom_invoice', first.recordId)).values, after.values, 'the shared Invoice is untouched by keep both');
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});

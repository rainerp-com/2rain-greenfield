"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-200 (estimate 427 s)
/**
 * BOOKED-STAGES-1 on PostgreSQL: a stage in which records cannot be edited.
 * What was approved stays as it was approved, on the page, by a direct request
 * and by the assistant, and so do the lines of a record. Revise takes it back
 * to Quote: then the approval no longer counts, a document sent before can no
 * longer be signed, and one signed before no longer lets Contract through.
 * Change the contract does the same to a contracted record.
 * The passkey result is supplied, as in signed-move.test.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const date_time_field_js_1 = require("../../packages/canonical-model/src/date-time-field.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const move_approval_service_js_1 = require("../../packages/postgres-provider/src/move-approval-service.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const customer_link_fixture_js_1 = require("../helpers/customer-link-fixture.js");
const signed_record_js_1 = require("../helpers/signed-record.js");
const id = (suffix) => 'northstar.app:' + suffix;
const LOCAL = 'custom_visit';
const NOTE = 'custom_work_note';
const LINES = 'custom_work_note_lines';
const APPROVE = id(`operation.${LOCAL}_action_approve`);
const ONLY_APPROVED = /^Service agreement can be made only while the record is “Approved”/u;
const REFUSED = /MODULE_OPERATION_PRECONDITION_REFUSED/u;
(0, node_test_1.default)('what was approved cannot be edited, and Revise asks for a new approval and a new signature', { timeout: 1_200_000 }, async (t) => {
    await (0, customer_link_fixture_js_1.withCustomerLink)('booked-stages-lock', async (f) => {
        await f.enroll();
        const live = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
        const design = (0, index_js_1.draftBookedRecord)(live, {
            label: 'Visit',
            customer: { target: id('entity.party'), label: 'Customer' },
            booked: { newLabel: 'Tool' },
            stages: true,
            approval: { requesterMayDecide: true },
            amounts: ['Agreed price'],
            contract: {
                title: 'Service agreement',
                text: '',
                fields: ['Agreed price', 'Currency'],
                number: null,
                signsAs: 'Customer',
                consentTitle: 'Service agreement consent',
                consentText: 'I agree to the terms of this service agreement.',
                slotName: 'Customer signature',
                action: 'Contract',
            },
        }, 1);
        const note = [
            {
                kind: 'addRecordType',
                label: 'Work note',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
                kind: 'addLineTable',
                entity: id('entity.' + NOTE),
                label: 'Lines',
                fields: [{ label: 'Description', type: 'text', required: true }],
            },
            {
                kind: 'declareLifecycle',
                entity: id('entity.' + NOTE),
                initial: 'Open',
                states: [{ label: 'Open' }, { label: 'Checked', locked: true }],
                transitions: [
                    { label: 'Check', from: 'Open', to: 'Checked' },
                    { label: 'Reopen', from: 'Checked', to: 'Open' },
                ],
            },
        ];
        const patches = [...design.patches, ...note];
        const applied = (0, index_js_1.applyCustomizationPatches)(live, [{ kind: 'changeSet', patches }], undefined, true);
        strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
        await f.live({ kind: 'changeSet', patches });
        const { tenantId, environmentId } = f.staff;
        for (const [permission, resource] of [
            ...['view', 'download', 'upload'].map((name) => [
                'northstar.documents:permission.' + name,
                'northstar.documents:resource.attachments',
            ]),
            [id('permission.document_attach_' + LOCAL), id('entity.' + LOCAL)],
            [id(`permission.${LOCAL}_approve_approve`), id('entity.' + LOCAL)],
            ...['agreed_price', 'currency'].map((name) => [
                id(`permission.customer_disclose_${LOCAL}_${name}`),
                id(`field.${LOCAL}_${name}`),
            ]),
        ])
            await f.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
           WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`, [tenantId, environmentId, f.principalId, permission, resource]);
        const part = (kind) => design.patches.find((m) => m.kind === kind);
        const templateId = part('addDocumentTemplateRevision').templateId;
        const definition = part('declareCustomerLink').definitionId;
        const { request, sign, voidSignature } = (0, signed_record_js_1.signerOf)(f);
        const attempt = async (operation, input, channel = 'UI') => {
            try {
                return (await f.world.invoke(operation, input, { channel })).outcome;
            }
            catch (error) {
                const { code, message } = error;
                return `${String(code)}: ${message}`;
            }
        };
        const revisionOf = async (local, record) => (await f.world.read(local, record)).revision;
        const move = async (record, action, local = LOCAL) => attempt(`${local}_action_${action}`, {
            recordId: record,
            expectedRevision: await revisionOf(local, record),
        });
        const price = async (record, amount, channel) => attempt(`${LOCAL}_update`, {
            recordId: record,
            expectedRevision: await revisionOf(LOCAL, record),
            patch: { [id(`field.${LOCAL}_agreed_price`)]: amount },
        }, channel);
        const stored = async (record) => Number((await f.world.read(LOCAL, record)).values[id(`field.${LOCAL}_agreed_price`)]);
        const at = (civil) => ({
            schemaVersion: date_time_field_js_1.DATE_TIME_VALUE_VERSION,
            civil,
        });
        const quote = async (name) => (await f.world.create(LOCAL, {
            name,
            currency: 'CAD',
            agreed_price: '1450',
            starts_at: at('2027-03-08T09:30'),
            ends_at: at('2027-03-09T17:00'),
        }, { customer: f.morgan })).recordId;
        const pageOf = async (record, surface = 'detail') => {
            const query = new URLSearchParams({
                surface: id(`surface.${LOCAL}_${surface}`),
                record,
                [id(`parameter.${LOCAL}_get_legal_entity_scope`)]: customer_link_fixture_js_1.company,
            });
            const response = await fetch(`${f.app.baseUrl}/?${query.toString()}`, {
                headers: { cookie: 'northstar-demo-actor=manager' },
            });
            return response.text();
        };
        /** Ask for the approval and give it, on the record as it is now. */
        const decide = async (record) => {
            const login = new URL(f.databaseUrl);
            login.username = 'north_star_runtime';
            const pool = new pg_1.default.Pool({ connectionString: login.href });
            const approvals = new move_approval_service_js_1.PostgresMoveApprovalService(pool);
            const context = await new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
                tenantId,
                environmentId,
                principalId: f.principalId,
            })).enter({});
            const target = { operationId: APPROVE, recordId: record };
            try {
                const approvalId = await f.app.runtime.entry.run({}, async (view) => approvals.request(view, context, {
                    ...target,
                    expectedRevision: await revisionOf(LOCAL, record),
                }));
                strict_1.default.equal(await f.app.runtime.entry.run({}, (view) => approvals.decide(view, context, {
                    ...target,
                    approvalId,
                    decision: 'APPROVED',
                })), 'decided');
            }
            finally {
                await pool.end();
            }
        };
        const approve = async (record) => {
            await decide(record);
            strict_1.default.equal(await move(record, 'approve'), 'succeeded');
        };
        /** The documents the record's page offers to send for signature. */
        const offered = async (record) => (await f.app.runtime.entry.run({}, (view) => f.app.runtime.documents.contactAccess(view, {
            surfaceId: id(`surface.${LOCAL}_detail`),
            recordId: record,
            companyId: customer_link_fixture_js_1.company,
        }))).commands
            .filter((command) => command.kind === 'sign')
            .flatMap((command) => command.versions.map((v) => v.id));
        const print = async (record) => {
            try {
                return (await f.publish(record, LOCAL, templateId)).versionId;
            }
            catch (error) {
                return error.message;
            }
        };
        await t.test('approved at 1,450: the page and a request refuse 1,000', async () => {
            const record = await quote('First');
            strict_1.default.equal(await price(record, '1400'), 'succeeded', 'a quote is edited');
            strict_1.default.equal(await price(record, '1450'), 'succeeded');
            const page = () => pageOf(record);
            strict_1.default.match(await page(), />Edit</u);
            await approve(record);
            strict_1.default.doesNotMatch(await page(), />Edit</u, 'the page offers Edit');
            strict_1.default.match(await price(record, '1000'), REFUSED, 'a direct request');
            strict_1.default.match(await price(record, '1000', 'AGENT'), REFUSED, 'the assistant');
            strict_1.default.equal(await stored(record), 1450);
        });
        await t.test('the lines of a record are fixed with it', async () => {
            const { recordId: note } = await f.world.create(NOTE, { name: 'N-1' });
            const line = (await f.world.create(LINES, { description: 'As agreed', line_number: '1' }, { parent: note })).recordId;
            const rename = async (channel = 'UI') => attempt(`${LINES}_update`, {
                recordId: line,
                expectedRevision: await revisionOf(LINES, line),
                patch: { [id(`field.${LINES}_description`)]: 'Something else' },
            }, channel);
            const add = () => f.world
                .create(LINES, { description: 'One more', line_number: '2' }, { parent: note })
                .then(() => 'succeeded', (error) => `${String(error.code)}: ${error.message}`);
            const remove = async () => attempt(`${LINES}_archive`, {
                recordId: line,
                expectedRevision: await revisionOf(LINES, line),
            });
            strict_1.default.equal(await move(note, 'check', NOTE), 'succeeded');
            strict_1.default.match(await rename(), REFUSED, 'a line changed');
            strict_1.default.match(await rename('AGENT'), REFUSED, 'by the assistant');
            strict_1.default.match(await add(), REFUSED, 'a line added');
            strict_1.default.match(await remove(), REFUSED, 'a line removed');
            strict_1.default.equal(await move(note, 'reopen', NOTE), 'succeeded');
            strict_1.default.equal(await rename(), 'succeeded');
        });
        await t.test('Revise ends the approval: Contract and sending wait for a new one', async () => {
            const record = await quote('Second');
            strict_1.default.match(await print(record), ONLY_APPROVED, 'made from a Quote');
            await approve(record);
            const version = await print(record);
            strict_1.default.deepEqual(await offered(record), [version]);
            const open = await request(definition, record, version);
            strict_1.default.equal(await move(record, 'revise'), 'succeeded');
            // Approved once more at 1,450, and only then changed.
            await decide(record);
            strict_1.default.equal(await price(record, '1000'), 'succeeded');
            await strict_1.default.rejects(sign(open), 'the old request is signed');
            // The page offers nothing to send; a request made by hand for the old
            // document cannot be signed either.
            await strict_1.default.rejects(sign(await request(definition, record, version)), 'an old document sent again is signed');
            strict_1.default.deepEqual(await offered(record), [], 'it can be sent');
            strict_1.default.match(await print(record), ONLY_APPROVED, 'made from a Quote');
            strict_1.default.notEqual(await move(record, 'contract'), 'succeeded');
            strict_1.default.match(await move(record, 'approve'), /MODULE_MOVE_APPROVAL_REQUIRED/u, 'the approval of 1,450 counts for 1,000');
            await approve(record);
            await sign(await request(definition, record, await print(record)));
            strict_1.default.equal(await move(record, 'contract'), 'succeeded');
            strict_1.default.match(await price(record, '900'), REFUSED, 'contracted');
            strict_1.default.equal(await move(record, 'close'), 'succeeded');
            strict_1.default.match(await price(record, '900'), REFUSED, 'closed');
            strict_1.default.equal(await stored(record), 1000);
        });
        await t.test('a document signed before Revise no longer lets Contract through', async () => {
            const record = await quote('Third');
            await approve(record);
            const outcome = await sign(await request(definition, record, await print(record)));
            strict_1.default.equal(await move(record, 'revise'), 'succeeded');
            strict_1.default.equal(await price(record, '1000'), 'succeeded');
            await approve(record);
            strict_1.default.match(await move(record, 'contract'), /Contract waits for the customer's signature on this version/u);
            strict_1.default.match(await pageOf(record), /This document was signed for an earlier version of the record/u);
            await voidSignature(definition, record, outcome);
            await sign(await request(definition, record, await print(record)));
            strict_1.default.equal(await move(record, 'contract'), 'succeeded');
        });
        await t.test('Change the contract ends the approval and the signature it was made on', async () => {
            const record = await quote('Fourth');
            await approve(record);
            const outcome = await sign(await request(definition, record, await print(record)));
            strict_1.default.equal(await move(record, 'contract'), 'succeeded');
            strict_1.default.equal(await move(record, 'change_the_contract'), 'succeeded');
            strict_1.default.equal(await price(record, '1200'), 'succeeded');
            strict_1.default.match(await move(record, 'approve'), /MODULE_MOVE_APPROVAL_REQUIRED/u, 'the approval of the first contract counts for the second');
            await approve(record);
            strict_1.default.match(await move(record, 'contract'), /Contract waits for the customer's signature on this version/u, 'the first signature counts for the second contract');
            await voidSignature(definition, record, outcome);
            await sign(await request(definition, record, await print(record)));
            strict_1.default.equal(await move(record, 'contract'), 'succeeded');
            strict_1.default.equal(await stored(record), 1200);
        });
    });
});

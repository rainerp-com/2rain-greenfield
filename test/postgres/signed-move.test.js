"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-34 (estimate 739 s)
/**
 * SIGNED-MOVE-1: a person's move waits for the contact's signature on the
 * record as it is now. Both record types below are built through Customize;
 * no code names a business.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const signature_slot_draft_js_1 = require("../../packages/customization/src/signature-slot-draft.js");
const customer_link_fixture_js_1 = require("../helpers/customer-link-fixture.js");
const signed_design_js_1 = require("../helpers/signed-design.js");
const signed_record_js_1 = require("../helpers/signed-record.js");
const id = (suffix) => 'northstar.app:' + suffix;
const GUARD = 'MODULE_TRANSITION_GUARD_REFUSED';
const WAITS = `${GUARD}: Accept waits for the customer's signature on this version. If it was signed before the last change or move, void that signature, make a new PDF and ask again.`;
const EDIT_LOCKED = 'MODULE_OPERATION_PRECONDITION_REFUSED';
(0, node_test_1.default)('a move waits for the signature on the record as it is now (SIGNED-MOVE-1)', { timeout: 1_200_000 }, async (t) => {
    await (0, customer_link_fixture_js_1.withCustomerLink)('signed-move', async (f) => {
        await f.enroll();
        const { tenantId, environmentId } = f.staff;
        const PLAIN = 'custom_order_form';
        const LINED = 'custom_job_sheet';
        const designs = {
            [PLAIN]: (0, signed_design_js_1.signedDesign)(PLAIN, 'Order Form', false),
            [LINED]: (0, signed_design_js_1.signedDesign)(LINED, 'Job Sheet', true),
        };
        const all = Object.values(designs);
        // Type, stages, document, slot and guard go live in one change.
        await f.live({
            kind: 'changeSet',
            patches: all.flatMap(({ patches }) => patches),
        });
        const targets = (await f.customize.service.targets()).customerLinkTargets ?? [];
        const links = all.map((d) => (0, customer_link_js_1.draftCustomerLink)(targets, {
            kind: 'declareCustomerLink',
            revisionId: d.revisionId,
            label: 'Send for signature',
            contactRelationId: d.customer,
            maximumLifetimeHours: 2,
            signatureFieldId: d.slot,
        }));
        await f.live({ kind: 'changeSet', patches: links });
        const linkOf = (local) => links[local === PLAIN ? 0 : 1].definitionId;
        for (const [permission, resource] of [
            ...all.flatMap((d) => d.printed.map((field) => [
                field.replace(':field.', ':permission.customer_disclose_'),
                field,
            ])),
            ...['view', 'download', 'void-signature'].map((name) => [
                'northstar.documents:permission.' + name,
                'northstar.documents:resource.attachments',
            ]),
        ])
            await f.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
           WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`, [tenantId, environmentId, f.principalId, permission, resource]);
        const { request, sign, voidSignature } = (0, signed_record_js_1.signerOf)(f);
        const create = async (local, name) => (await f.world.create(local, { name }, { customer: f.morgan }))
            .recordId;
        const revisionOf = async (local, record) => (await f.world.read(local, record)).revision;
        const attempt = async (operation, input) => {
            try {
                const result = await f.world.invoke(operation, input);
                return result.outcome;
            }
            catch (error) {
                const { code, message } = error;
                return message.startsWith(String(code))
                    ? message
                    : `${String(code)}: ${message}`;
            }
        };
        const move = async (local, record, action) => attempt(`${local}_action_${action}`, {
            recordId: record,
            expectedRevision: await revisionOf(local, record),
        });
        const rename = async (local, record, name) => attempt(`${local}_update`, {
            recordId: record,
            expectedRevision: await revisionOf(local, record),
            patch: { [id(`field.${local}_name`)]: name },
        });
        const publish = async (local, record) => (await f.publish(record, local, designs[local].templateId)).versionId;
        const signCurrent = async (local, record) => sign(await request(linkOf(local), record, await publish(local, record)));
        const section = async (local, record) => (await f.app.runtime.entry.run({}, (view) => f.app.runtime.documents.signatures(view, {
            surfaceId: id(`surface.${local}_detail`),
            recordId: record,
            companyId: customer_link_fixture_js_1.company,
        }, []))).lines[0];
        await t.test('Accept is refused without a signature, and a person makes it once signed', async () => {
            const record = await create(PLAIN, 'First order');
            strict_1.default.equal(await move(PLAIN, record, 'offer'), 'succeeded');
            strict_1.default.equal(await move(PLAIN, record, 'accept'), WAITS, 'unsigned');
            const invite = await request(linkOf(PLAIN), record, await publish(PLAIN, record));
            strict_1.default.equal(await move(PLAIN, record, 'accept'), WAITS, 'requested');
            const before = await revisionOf(PLAIN, record);
            await sign(invite);
            strict_1.default.equal(await revisionOf(PLAIN, record), before, 'signing moved the record');
            strict_1.default.equal(await move(PLAIN, record, 'accept'), 'succeeded');
        });
        await t.test('another record’s signature does not count, and every move into the state waits', async () => {
            const record = await create(PLAIN, 'Second order');
            strict_1.default.equal(await move(PLAIN, record, 'accept_at_once'), WAITS, 'the other move into Accepted');
        });
        await t.test('a voided signature does not count', async () => {
            const record = await create(PLAIN, 'Voided order');
            await move(PLAIN, record, 'offer');
            const outcome = await signCurrent(PLAIN, record);
            await voidSignature(linkOf(PLAIN), record, outcome);
            strict_1.default.equal(await move(PLAIN, record, 'accept'), WAITS, 'voided');
            // A new signature after the void counts again.
            await signCurrent(PLAIN, record);
            strict_1.default.equal(await move(PLAIN, record, 'accept'), 'succeeded');
        });
        await t.test('a void that is not yet committed holds the move, which then refuses', async () => {
            const record = await create(PLAIN, 'Void race');
            await move(PLAIN, record, 'offer');
            const outcome = await signCurrent(PLAIN, record);
            let settled = false;
            let accepting = Promise.resolve('not started');
            await voidSignature(linkOf(PLAIN), record, outcome, async () => {
                accepting = move(PLAIN, record, 'accept').finally(() => {
                    settled = true;
                });
                await new Promise((resolve) => setTimeout(resolve, 500));
                strict_1.default.equal(settled, false, 'the move did not wait for the void');
            });
            strict_1.default.equal(await accepting, WAITS, 'void race');
        });
        await t.test('a record changed after signing must be signed again', async () => {
            const record = await create(PLAIN, 'Revised order');
            await move(PLAIN, record, 'offer');
            const outcome = await signCurrent(PLAIN, record);
            strict_1.default.equal(await move(PLAIN, record, 'revise'), 'succeeded');
            strict_1.default.equal((await section(PLAIN, record)).changedSince, false, 'a move alone reads as changed terms');
            strict_1.default.equal(await rename(PLAIN, record, 'New terms'), 'succeeded');
            strict_1.default.equal(await move(PLAIN, record, 'offer'), 'succeeded');
            strict_1.default.equal(await move(PLAIN, record, 'accept'), WAITS, 'revised');
            strict_1.default.equal((await section(PLAIN, record)).changedSince, true, 'changed terms read as unchanged');
            await voidSignature(linkOf(PLAIN), record, outcome);
            await signCurrent(PLAIN, record);
            strict_1.default.equal(await move(PLAIN, record, 'accept'), 'succeeded');
        });
        await t.test('after Accept the terms cannot change, and the section does not say they did', async () => {
            const record = await create(PLAIN, 'Locked order');
            strict_1.default.equal(await rename(PLAIN, record, 'Locked order, priced'), 'succeeded', 'editable in the first state');
            await move(PLAIN, record, 'offer');
            strict_1.default.equal(await rename(PLAIN, record, 'Changed while offered'), 'succeeded', 'editable until the move that waits');
            await signCurrent(PLAIN, record);
            // An edit in the same stage after signing asks for a new signature.
            const early = (await section(PLAIN, record)).outcomes.at(-1);
            strict_1.default.equal(await rename(PLAIN, record, 'Changed after signing'), 'succeeded');
            strict_1.default.equal(await move(PLAIN, record, 'accept'), WAITS, 'edited');
            await voidSignature(linkOf(PLAIN), record, early.outcomeId);
            await signCurrent(PLAIN, record);
            strict_1.default.equal(await move(PLAIN, record, 'accept'), 'succeeded');
            strict_1.default.match(await rename(PLAIN, record, 'Changed after accept'), new RegExp(EDIT_LOCKED, 'u'), 'terms changed after Accept');
            strict_1.default.equal(await move(PLAIN, record, 'close'), 'succeeded');
            strict_1.default.match(await rename(PLAIN, record, 'Changed after close'), new RegExp(EDIT_LOCKED, 'u'), 'terms changed after Close');
            const line = await section(PLAIN, record);
            strict_1.default.equal(line.status, 'complete');
            strict_1.default.equal(line.changedSince, false, 'moves read as changed terms');
        });
        await t.test('printed lines count: a line changed or added after signing needs a new signature', async () => {
            const lines = LINED + '_lines';
            const record = await create(LINED, 'Lined job');
            const addLine = (number, description) => f.world.create(lines, { line_number: number, description }, { parent: record });
            await addLine('1', 'Scissor lift');
            const outcome = await signCurrent(LINED, record);
            await addLine('2', 'Extra harness');
            strict_1.default.equal(await move(LINED, record, 'accept_at_once'), WAITS, 'a line was added after signing');
            await voidSignature(linkOf(LINED), record, outcome);
            await signCurrent(LINED, record);
            strict_1.default.equal(await move(LINED, record, 'accept_at_once'), 'succeeded', 'two signed lines');
        });
        // Review B1: the type and its records come first, the signature later.
        await t.test('a slot alone freezes no record; its rule fixes the accepted ones, and retiring both frees them', async () => {
            const WORK = 'custom_work_order';
            const work = (0, signed_design_js_1.signedDesign)(WORK, 'Work Order', false);
            const at = (index) => work.patches.at(index);
            await f.live({
                kind: 'changeSet',
                patches: work.patches.slice(0, -2),
            });
            const offered = await create(WORK, 'Work in progress');
            const accepted = await create(WORK, 'Work accepted');
            strict_1.default.equal(await move(WORK, offered, 'offer'), 'succeeded');
            strict_1.default.equal(await move(WORK, accepted, 'accept_at_once'), 'succeeded');
            const edits = async () => [
                await rename(WORK, offered, 'Edited ' + (0, node_crypto_1.randomUUID)()),
                await rename(WORK, accepted, 'Edited ' + (0, node_crypto_1.randomUUID)()),
            ];
            await f.live(at(-2));
            strict_1.default.deepEqual(await edits(), ['succeeded', 'succeeded'], 'a slot froze records already past the first stage');
            await f.live(at(-1));
            const [first, second] = await edits();
            strict_1.default.equal(first, 'succeeded', 'the rule froze a stage before it');
            strict_1.default.match(second, new RegExp(EDIT_LOCKED, 'u'), 'an accepted record can still change');
            const { signatureSlots } = await f.customize.service.targets();
            await f.live((0, signature_slot_draft_js_1.draftSlotRetire)({}, signatureSlots ?? [], work.slot));
            strict_1.default.deepEqual(await edits(), ['succeeded', 'succeeded'], 'the records stayed frozen after the slot was retired');
            const unsigned = await create(WORK, 'Work without a signature');
            strict_1.default.equal(await move(WORK, unsigned, 'accept_at_once'), 'succeeded');
        });
        await t.test('the reader answers for the moved record’s own company, to the module runtime only', async () => {
            const record = await create(PLAIN, 'Company order');
            await signCurrent(PLAIN, record);
            const answer = async (scope, tenant = tenantId, slot = designs[PLAIN].slot) => {
                const client = await f.pool.connect();
                try {
                    await client.query('BEGIN');
                    await client.query("SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true)", [tenant, environmentId]);
                    await client.query('SET LOCAL ROLE north_star_module_runtime');
                    return (await client.query('SELECT north_star_internal.transition_guard_signature($1,$2,$3,$4) AS signed', [id('entity.' + PLAIN), scope, record, slot])).rows[0].signed;
                }
                finally {
                    await client.query('ROLLBACK');
                    client.release();
                }
            };
            strict_1.default.equal(await answer(customer_link_fixture_js_1.company), true, 'its own company');
            strict_1.default.equal(await answer((0, node_crypto_1.randomUUID)()), false, 'another company’s signature counted');
            strict_1.default.equal(await answer(customer_link_fixture_js_1.company, tenantId, designs[LINED].slot), false, 'another slot’s signature counted');
            strict_1.default.equal(await answer('shared'), false);
            strict_1.default.equal(await answer(customer_link_fixture_js_1.company, (0, node_crypto_1.randomUUID)()), false);
            const { rows } = await f.pool.query(`SELECT r.rolname AS role FROM pg_roles r
              WHERE NOT r.rolsuper AND r.rolname LIKE 'north\\_star%'
                AND has_function_privilege(r.oid,'north_star_internal.transition_guard_signature(text,text,uuid,text)','EXECUTE')
                AND NOT pg_has_role(r.oid,'north_star_module_runtime','MEMBER')`);
            strict_1.default.deepEqual(rows, [], 'another login may read signatures');
        });
    });
});

"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-58 (estimate 650 s)
/**
 * BATCH-273, joined tests on PostgreSQL: a paper of linked records that the
 * customer signed (PAPERS-LINKED-1), and the office that bills those records in
 * shares (SECTIONS-ONE-BILL-1). What is billed is not printed, so it opens
 * nothing; a stage, a job or an archive that the paper prints or counts does.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const document_template_schema_js_1 = require("../../packages/canonical-model/src/document-template-schema.js");
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const batch_273_signed_design_js_1 = require("../helpers/batch-273-signed-design.js");
const customer_link_fixture_js_1 = require("../helpers/customer-link-fixture.js");
const document_pdf_text_js_1 = require("../helpers/document-pdf-text.js");
const linked_paper_design_js_1 = require("../helpers/linked-paper-design.js");
const proof2_make_contract_js_1 = require("../helpers/proof2-make-contract.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const sections_tables_js_1 = require("../helpers/sections-tables.js");
const signed_record_js_1 = require("../helpers/signed-record.js");
const WAITS = /waits for the customer's signature on this version/u;
(0, node_test_1.default)('BATCH-273: a job that the customer signed, and its sections are billed', { timeout: 1_200_000 }, async (t) => (0, customer_link_fixture_js_1.withCustomerLink)('batch-273-signed', async (f) => {
    await f.enroll();
    const { papers, patches } = (0, batch_273_signed_design_js_1.signedDesign)();
    await f.live({
        kind: 'changeSet',
        patches: patches.flatMap((patch) => {
            const set = patch;
            return set.kind === 'changeSet' ? set.patches : [patch];
        }),
    });
    const targets = (await f.customize.service.targets()).customerLinkTargets ?? [];
    const names = Object.keys(batch_273_signed_design_js_1.PAPERS);
    const links = Object.fromEntries(names.map((name) => [
        name,
        (0, customer_link_js_1.draftCustomerLink)(targets, {
            kind: 'declareCustomerLink',
            revisionId: papers[name].revisionId,
            label: `Sign the ${batch_273_signed_design_js_1.PAPERS[name].label}`,
            contactRelationId: `${proof_names_js_1.N}relation.${proof2_make_contract_js_1.DEAL}_signer`,
            maximumLifetimeHours: 2,
            signatureFieldId: batch_273_signed_design_js_1.PAPERS[name].slot,
        }),
    ]));
    await f.live({ kind: 'changeSet', patches: names.map((n) => links[n]) });
    const { tenantId, environmentId } = f.staff;
    const grant = (permission, resource) => f.pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
           WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`, [tenantId, environmentId, f.principalId, permission, resource]);
    for (const shown of new Set([
        ...names.flatMap((name) => (0, document_template_schema_js_1.templateFieldIds)(papers[name])),
        (0, linked_paper_design_js_1.stageField)(proof2_make_contract_js_1.SECTION),
    ]))
        await grant((0, document_template_schema_js_1.customerDisclosePermission)(shown), shown);
    for (const name of ['view', 'download'])
        await grant(`northstar.documents:permission.${name}`, 'northstar.documents:resource.attachments');
    const { world, pool } = f;
    const { request, sign } = (0, signed_record_js_1.signerOf)(f);
    const revision = async (type, id) => (await world.read(type, id)).revision;
    const press = async (operation, input) => {
        const done = await world.invoke(operation, input);
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return done;
    };
    const act = async (type, id, action) => press(`${type}_action_${action}`, {
        recordId: id,
        expectedRevision: await revision(type, id),
    });
    const said = (run) => run.then(() => 'done', (error) => error.message);
    const create = async (type, values, to) => (await world.create(type, values, to)).recordId;
    const section = async (project, name, price) => {
        const id = await create(proof2_make_contract_js_1.SECTION, { name, currency: 'CAD', price }, { project, customer: f.morgan });
        const line = await create(proof2_make_contract_js_1.PRICE, { line_number: '1', work: name, agreed: price }, { parent: id });
        await act(proof2_make_contract_js_1.SECTION, id, 'include');
        return { id, line };
    };
    /** A job of 2,400.00, 1,500.00 and 700.00, agreed; its first in work. */
    const job = async (name) => {
        const id = await create(proof2_make_contract_js_1.DEAL, { name, currency: 'CAD' }, { customer: f.morgan, signer: f.morgan });
        const sections = [
            await section(id, 'Posts', '2400'),
            await section(id, 'Frame', '1500'),
            await section(id, 'Doors', '700'),
        ];
        await act(proof2_make_contract_js_1.DEAL, id, 'agree');
        await act(proof2_make_contract_js_1.SECTION, sections[0].id, 'start_work');
        return { id, sections };
    };
    const publish = async (id, name) => (await f.publish(id, proof2_make_contract_js_1.DEAL, papers[name].templateId)).versionId;
    const ask = async (id, name) => request(links[name].definitionId, id, await publish(id, name));
    const signed = async (name) => {
        const made = await job(name);
        await sign(await ask(made.id, 'named'));
        await sign(await ask(made.id, 'every'));
        return made;
    };
    const billUpTo = async ({ id, line }, upTo) => press(`${proof2_make_contract_js_1.SECTION}_bill_generate`, {
        recordId: id,
        expectedRevision: await revision(proof2_make_contract_js_1.SECTION, id),
        shares: [{ lineId: line, upTo }],
    });
    const billed = async (bill) => (await world.list(`${proof_names_js_1.N}query.${proof2_make_contract_js_1.BILL}_lines_list`, {
        parentScope: {
            recordId: bill,
            relationId: `${proof_names_js_1.N}relation.${proof2_make_contract_js_1.BILL}_lines_parent`,
        },
    })).map(({ values }) => Number(values[(0, proof_names_js_1.field)(`${proof2_make_contract_js_1.BILL}_lines_amount`)]).toFixed(2));
    const deadlocks = async () => (await pool.query('SELECT deadlocks::text AS n FROM pg_stat_database WHERE datname = current_database()')).rows[0].n;
    await t.test('half of a section is billed after the signature: both signed moves are still open', async () => {
        for (const move of ['close', 'settle']) {
            const { id, sections } = await signed(`Billed ${move}`);
            const done = await billUpTo(sections[0], '50');
            const { documentId } = done.capabilityResult;
            strict_1.default.deepEqual(await billed(documentId), ['1200.00']);
            strict_1.default.equal(await said(act(proof2_make_contract_js_1.DEAL, id, move)), 'done', 'a bill opened a paper that prints nothing of it');
        }
    });
    await t.test('a section changes its stage: open where the paper leaves stages out, refused where it prints every one', async () => {
        const { id, sections } = await signed('Stage');
        await act(proof2_make_contract_js_1.SECTION, sections[0].id, 'finish');
        strict_1.default.match(await said(act(proof2_make_contract_js_1.DEAL, id, 'settle')), WAITS, 'moved on a paper whose printed stage is another one now');
        const read = await f.app.runtime.entry.run({}, (view) => f.app.runtime.documents.signatures(view, {
            surfaceId: `${proof_names_js_1.N}surface.${proof2_make_contract_js_1.DEAL}_detail`,
            recordId: id,
            companyId: customer_link_fixture_js_1.company,
        }, []));
        strict_1.default.deepEqual(read.lines
            .map((line) => [line.fieldId, line.changedSince])
            .toSorted(), [
            [batch_273_signed_design_js_1.PAPERS.named.slot, false],
            [batch_273_signed_design_js_1.PAPERS.every.slot, true],
        ].toSorted());
        strict_1.default.equal(await said(act(proof2_make_contract_js_1.DEAL, id, 'close')), 'done');
    });
    await t.test('a section that moved to another job, was archived or was cancelled is no longer what was signed', async () => {
        const other = await create(proof2_make_contract_js_1.DEAL, { name: 'Another job', currency: 'CAD' }, { customer: f.morgan });
        const tables = (await (0, sections_tables_js_1.recordTables)(pool))(proof2_make_contract_js_1.SECTION);
        const changes = {
            // Customize makes no action that sets this link later; a
            // hand-written design may have one.
            moved: (id) => pool.query(`UPDATE ${tables.name} SET ${tables.link('project')}=$1 WHERE record_id=$2`, [other, id]),
            // A section goes after its own lines, as on its page.
            archived: async (id, line) => {
                for (const [type, one] of [
                    [proof2_make_contract_js_1.PRICE, line],
                    [proof2_make_contract_js_1.SECTION, id],
                ])
                    await press(`${type}_archive`, {
                        recordId: one,
                        expectedRevision: await revision(type, one),
                    });
            },
        };
        for (const [name, change] of Object.entries(changes)) {
            const { id, sections } = await signed(`Section ${name}`);
            await change(sections[1].id, sections[1].line);
            strict_1.default.match(await said(act(proof2_make_contract_js_1.DEAL, id, 'close')), WAITS, `a section was ${name} and the signed job still closed`);
        }
        // An extra that was approved, signed for and then dropped.
        const { id } = await job('Section cancelled');
        const extra = await create(proof2_make_contract_js_1.SECTION, { name: 'Extra', currency: 'CAD', price: '300', answer: 'Yes' }, { project: id, customer: f.morgan });
        await act(proof2_make_contract_js_1.SECTION, extra, 'ask');
        await act(proof2_make_contract_js_1.SECTION, extra, 'approve');
        await sign(await ask(id, 'named'));
        await act(proof2_make_contract_js_1.SECTION, extra, 'drop');
        strict_1.default.match(await said(act(proof2_make_contract_js_1.DEAL, id, 'close')), WAITS, 'a section was cancelled and the signed job still closed');
    });
    await t.test('a cancelled section that was made again is printed once, or with its stage', async () => {
        const { id } = await job('Again');
        for (const drop of [true, false]) {
            const extra = await create(proof2_make_contract_js_1.SECTION, { name: 'Awning', currency: 'CAD', price: '300', answer: 'Yes' }, { project: id, customer: f.morgan });
            await act(proof2_make_contract_js_1.SECTION, extra, 'ask');
            await act(proof2_make_contract_js_1.SECTION, extra, drop ? 'decline' : 'approve');
        }
        const text = async (name) => {
            const { rows } = await pool.query(`SELECT b.bytes FROM platform.document_versions v JOIN platform.document_blobs b
                USING (tenant_id,environment_id,owner_scope,digest) WHERE v.version_id=$1`, [await publish(id, name)]);
            return (0, document_pdf_text_js_1.documentPdfText)(rows[0].bytes);
        };
        const once = await text('named');
        strict_1.default.equal(once.split('Awning').length - 1, 1, once);
        strict_1.default.ok(once.includes('4,900.00'), once);
        const both = await text('every');
        strict_1.default.equal(both.split('Awning').length - 1, 2, both);
        for (const stage of ['Declined', 'Approved'])
            strict_1.default.equal(both.split(stage).length - 1, 1, both);
    });
    await t.test('the customer signs while the office bills: both go through, neither ends the other', async () => {
        const before = await deadlocks();
        for (const round of ['1', '2', '3']) {
            const { id, sections } = await job(`At once ${round}`);
            const invite = await ask(id, 'named');
            const [bill] = await Promise.all([
                billUpTo(sections[0], '50'),
                sign(invite),
            ]);
            strict_1.default.equal(bill.outcome, 'succeeded');
            strict_1.default.equal(await said(act(proof2_make_contract_js_1.DEAL, id, 'close')), 'done');
        }
        strict_1.default.equal(await deadlocks(), before, 'a signature and a bill waited for each other');
    });
}));

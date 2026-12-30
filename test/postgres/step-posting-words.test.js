"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-305 (estimate 361 s)
/**
 * STEPS-2, review round 1: a list that issues an invoice tells for whom, dated
 * when and due when, to the person and to the approver, and says of each
 * refusal what to do. Here no step dates the invoice, so a new one has no
 * document date: each sentence is followed until the job is Done.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const approval_linked_step_js_1 = require("../../apps/web/src/approval-linked-step.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const docgen_fixture_js_1 = require("../helpers/docgen-fixture.js");
const step_posting_fixture_js_1 = require("../helpers/step-posting-fixture.js");
const step_posting_world_js_1 = require("../helpers/step-posting-world.js");
const ben = { headers: { cookie: 'northstar-demo-actor=buyer' } };
const INVOICE_READ = `${agent_world_js_1.NS}:permission.custom_invoice_read`;
const LINES = `${agent_world_js_1.NS}:entity.custom_invoice_lines`;
(0, node_test_1.default)('for whom, dated when and due when; and each refusal says what to do', async (t) => {
    const [posting, tax] = (0, docgen_fixture_js_1.docgenBillPosting)();
    const before = (0, step_posting_fixture_js_1.postingBefore)([tax, posting], { due: true, ways: true });
    const first = (0, step_posting_fixture_js_1.postingRelease)(before, (0, step_posting_fixture_js_1.settleSteps)(before));
    const s = await (0, step_posting_world_js_1.stepPostingWorld)('step-posting-words', first);
    await s.stock('100');
    await s.books();
    const { review, confirm, newOrder, left, billByHand } = s;
    const parts = { kind: `${agent_world_js_1.NS}:option.custom_work_order_lines_kind_parts` };
    const finish = (id) => review('work_order', 'finish', id);
    /** One more line of an order, made after it was billed. */
    const addLine = (label, id, amount) => s.create('work_order_lines', {
        line_number: '9',
        part: `${label} 9`,
        qty: '1',
        amount,
        done_on: '2026-01-05',
        ...parts,
    }, { parent: id, item: s.item });
    /** Billed by hand onto a draft dated and due in the past, then one more
     * line: the example of the review. */
    const partlyBilled = async (label, dates = {
        [step_posting_fixture_js_1.DOCUMENT_DATE]: '2026-01-28',
        [step_posting_fixture_js_1.DUE_DATE]: '2026-02-11',
    }) => {
        const { id } = await newOrder(label, [['1', '100']], parts);
        const invoice = await billByHand(label, id, dates);
        await addLine(label, id, '50');
        return { id, invoice };
    };
    const postedOn = async () => (await s.admin.query('SELECT max(accounting_date)::text AS day FROM platform.ledger_entries')).rows[0].day;
    await t.test('W1: a draft dated and due by hand: the review says the customer, both dates, the month it counts in and that it is overdue; a due date changed since is named and nothing is done', async () => {
        const { id, invoice } = await partlyBilled('W1');
        const shown = await s.page(id);
        strict_1.default.match(shown.text, /Total CAD 157\.50/u);
        strict_1.default.match(shown.text, /Customer: Acme\. Document date: 2026-01-28\. Due date: 2026-02-11\./u, 'the person posts on a day nobody told');
        strict_1.default.match(shown.text, /in another month: it counts in 2026-01, not in \d{4}-\d\d\./u);
        strict_1.default.match(shown.text, /already overdue/u);
        const prepared = await finish(id);
        await s.press('invoice', 'update', invoice, {
            patch: { [step_posting_fixture_js_1.DUE_DATE]: '2099-01-31' },
        });
        const refused = await confirm('work_order', 'finish', prepared);
        strict_1.default.equal(refused.outcome, 'MODULE_LINKED_STEP_REFUSED:stale', 'issued with a due date nobody read');
        strict_1.default.match(refused.why, /What changed: the due date\. .*Due date: 2099-01-31\./u);
        strict_1.default.equal((await left('W1', id)).stage, 'open');
        const again = await s.page(id);
        strict_1.default.doesNotMatch(again.text, /overdue/u);
        await again.confirm();
        strict_1.default.equal((await left('W1', id)).stage, 'done');
        strict_1.default.equal(await postedOn(), '2026-01-28');
    });
    await t.test('W2: a blank due date is said', async () => {
        const { id } = await partlyBilled('W2', {
            [step_posting_fixture_js_1.DOCUMENT_DATE]: '2026-01-28',
        });
        const shown = await s.page(id);
        strict_1.default.match(shown.text, /Document date: 2026-01-28\. No due date\./u);
        await shown.confirm();
        strict_1.default.equal((await left('W2', id)).stage, 'done');
    });
    await t.test('W3: no document date: the page names it and never sends the person to a record that is not there; dated on the draft that exists, the job is Done', async () => {
        const { id, invoice } = await partlyBilled('W3', {});
        const shown = await s.page(id);
        strict_1.default.match(shown.text, /Nothing was done\. The invoice has no document date, so it cannot be issued, and no step of “Finish” sets one\. If lines of this work order are on a draft invoice already, set the document date there, then press “Finish” again\./u);
        strict_1.default.doesNotMatch(shown.text, /Open the record and choose/u);
        await s.press('invoice', 'update', invoice, {
            patch: { [step_posting_fixture_js_1.DOCUMENT_DATE]: '2026-01-28' },
        });
        await (await s.page(id)).confirm();
        strict_1.default.equal((await left('W3', id)).stage, 'done');
    });
    await t.test('W4: nothing new to bill: taken off the draft, or voided when issued, the lines are billed by the press and the job is Done', async () => {
        const said = /Nothing new to bill .*“Finish” also bills, so nothing of it was done: a work order that was already billed by hand cannot be moved by it\. To have it billed here, take its lines off the draft they are on, or void the issued one, and press “Finish” again\. Or press “Write off”, which leads to the same stage without it; it takes no parts either\./u;
        const drafted = await newOrder('W4a', [['1', '20']], parts);
        const draft = await billByHand('W4a', drafted.id, {});
        strict_1.default.match((await s.page(drafted.id)).text, said);
        const { rows } = await s.admin.query(`SELECT record_id::text AS id FROM ${s.table(LINES)}
          WHERE ${s.relation(`${agent_world_js_1.NS}:relation.custom_invoice_lines_parent`)}=$1 AND archived_at IS NULL`, [draft]);
        await s.press('invoice_lines', 'archive', rows[0].id);
        // It is dated by hand again: no step does it here.
        await addLine('W4a', drafted.id, '1');
        await billByHand('W4a', drafted.id);
        await addLine('W4a', drafted.id, '2');
        await (await s.page(drafted.id)).confirm();
        strict_1.default.equal((await left('W4a', drafted.id)).stage, 'done');
        const issued = await newOrder('W4b', [['1', '30']], parts);
        strict_1.default.equal(await (await s.draftByHand('W4b', issued.id))(), 'done');
        strict_1.default.match((await s.page(issued.id)).text, said);
        const invoice = await s.invoiceOf('W4b');
        await s.press('invoice', 'action_void', invoice, { arguments: {} });
        await billByHand('W4b', issued.id);
        await addLine('W4b', issued.id, '3');
        await (await s.page(issued.id)).confirm();
        strict_1.default.equal((await left('W4b', issued.id)).stage, 'done');
    });
    await t.test('W8: nothing to take: a job whose parts were taken by hand is Done once that slip is back, one without parts by the button the sentence names', async () => {
        const said = /left to take from stock\. “Finish” also takes parts, so nothing of it was done: a work order without parts, or whose parts were all taken by hand, cannot be moved by it\. .*put that slip back and press “Finish” again\. Or press “Write off”, which leads to the same stage without it; it does not bill either\./u;
        const { id } = await partlyBilled('W8a');
        await s.takeByHand(id);
        strict_1.default.match((await s.page(id)).text, said);
        await s.putBack(id);
        await (await s.page(id)).confirm();
        strict_1.default.equal((await left('W8a', id)).stage, 'done');
        const free = await newOrder('W8c', [['1', '0']], parts);
        strict_1.default.match((await s.page(free.id)).text, /0\.00 or blank; nothing was billed\. “Finish” also bills, .*Or press “Write off”/u);
        await s.press('work_order', 'action_write_off', free.id);
        strict_1.default.equal((await left('W8c', free.id)).stage, 'done');
        const none = await newOrder('W8b', [], parts);
        strict_1.default.match((await s.page(none.id)).text, said);
        await s.press('work_order', 'action_write_off', none.id);
        strict_1.default.equal((await left('W8b', none.id)).stage, 'done');
    });
    await t.test('W5: a job finished by another action claims nothing; one finished by the list names its own invoice and slip, until they are undone', async () => {
        const off = await newOrder('W5a', [['1', '20']], parts);
        await s.press('work_order', 'action_write_off', off.id);
        const undo = async (id) => /data-known="northstar\.presses:source\.how_to_undo".*?<\/section>/su.exec((await s.pageOf(id)).html)?.[0] ?? '';
        strict_1.default.equal(await undo(off.id), '', 'it claims postings that never happened');
        const { id } = await partlyBilled('W5b');
        await (await s.page(id)).confirm();
        strict_1.default.equal((await left('W5b', id)).stage, 'done');
        const told = (0, step_posting_world_js_1.textOf)(`<p ${await undo(id)}`);
        strict_1.default.match(told, /“Finish” also posted\./u);
        strict_1.default.match(told, /Void the Invoice FN-\d{6}, on its own page, or credit it\..*Put the parts back that are still out, from the .+\./u);
        await s.press('invoice', 'action_void', await s.invoiceOf('W5b'), {
            arguments: {},
        });
        const half = (0, step_posting_world_js_1.textOf)(`<p ${await undo(id)}`);
        strict_1.default.doesNotMatch(half, /Void the/u, 'a void invoice is voided again');
        strict_1.default.match(half, /Put the parts back/u);
        await s.putBack(id);
        strict_1.default.equal(await undo(id), '', 'what is undone is undone again');
    });
    await t.test('W6: an approved list that issues: the approver reads the customer, the dates and the lines; a date moved since is asked again; approved again, it is issued once', async () => {
        const { runtime } = s.world;
        const approvals = runtime.recordApprovals;
        const [tenantId, environmentId, benId] = await runtime.entry.run(ben, async (view) => [view.tenantId, view.environmentId, view.principalId]);
        const { rows: known } = await s.admin.query(`SELECT DISTINCT permission_id AS permission, resource_id AS resource FROM platform.current_policy_permission_grants
          WHERE revoked_at IS NULL AND (permission_id LIKE '%custom_invoice%read' OR permission_id LIKE '%custom_client%read'
             OR permission_id LIKE '%custom_work_order_read' OR permission_id LIKE '%custom_work_order_approve_settle')`);
        const roleId = (0, node_crypto_1.randomUUID)();
        const give = async (grants) => {
            for (const [permission, resource] of grants)
                await s.admin.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1,$2,$3,$4,$5)`, [tenantId, environmentId, roleId, permission, resource]);
        };
        await s.admin.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1,$2,$3,$4)`, [tenantId, environmentId, roleId, `sw-${roleId.slice(0, 8)}`]);
        await s.admin.query(`INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id) VALUES ($1,$2,$3,$4,$5,$6)`, [tenantId, environmentId, (0, node_crypto_1.randomUUID)(), benId, roleId, agent_world_js_1.COMPANY]);
        const lineReads = known.filter(({ resource }) => resource === LINES);
        strict_1.default.ok(lineReads.length, JSON.stringify(known));
        // Ben approves; every read but the one of the invoice's lines.
        await s.admin.query(`UPDATE platform.current_policy_permission_grants g SET revoked_at=now()
          WHERE g.resource_id=$2 AND g.revoked_at IS NULL AND g.role_id IN
            (SELECT role_id FROM platform.current_policy_memberships WHERE principal_id=$1)`, [benId, LINES]);
        const wanted = new Map();
        for (const [permission, resource] of [
            [`${agent_world_js_1.NS}:permission.custom_work_order_approve_settle`, step_posting_fixture_js_1.ORDER],
            [INVOICE_READ, `${agent_world_js_1.NS}:entity.custom_invoice`],
            ...known.map((g) => [g.permission, g.resource]),
        ])
            if (resource !== LINES)
                wanted.set(`${permission} ${resource}`, [permission, resource]);
        await give([...wanted.values()]);
        const { id, invoice } = await partlyBilled('W6');
        const told = await s.page(id, 'settle');
        strict_1.default.match(told.text, /Settle needs an approval/u);
        strict_1.default.match(told.text, /Customer: Acme\. Document date: 2026-01-28/u);
        strict_1.default.match(told.text, /It holds only for \d{4}-\d\d-\d\d, the day it was asked in the company/u);
        const ask = async () => {
            const asked = await s.page(id, 'settle', { askApproval: 'yes' });
            strict_1.default.match(asked.text, /Approval asked for|waiting/u, asked.text);
        };
        const seen = () => runtime.entry.run(ben, async (view) => (await approvals.worklist(view)).findLast((request) => request.recordId === id && request.status === 'PENDING'));
        const reads = (request) => (0, step_posting_world_js_1.textOf)((0, approval_linked_step_js_1.recordApprovalSteps)([], request, () => 'Invoice', String, surface_composition_js_1.reviewPairs));
        const approve = (approvalId) => runtime.entry.run(ben, (view) => approvals.decide(view, approvalId, 'APPROVED', 'Checked'));
        await strict_1.default.rejects(runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => approvals.submit(view, `${agent_world_js_1.NS}:operation.custom_work_order_action_settle`, {
            recordId: id,
            expectedRevision: await s.revisionOf('work_order', id),
        }, agent_world_js_1.COMPANY)), /covers the lines of the invoice it issues/u, 'asked for without the lines an approver has to read');
        await ask();
        let request = await seen();
        strict_1.default.equal(request.linkedSteps.at(-1).access, 'policy', 'it is approved without its lines being read');
        strict_1.default.equal(await approve(request.approvalId), 'linkedReadRequired', 'approved by a person who may not read its lines');
        await give([...new Set(lineReads.map(({ permission }) => permission))].map((permission) => [permission, LINES]));
        request = await seen();
        const page = reads(request);
        strict_1.default.match(page, /Total CAD 157\.50.*Customer: Acme\. Document date: 2026-01-28\. Due date: 2026-02-11\./u, 'the approver is not told the dates');
        strict_1.default.match(page, /already overdue/u);
        for (const line of [/W6 1 100\.00/u, /W6 9 50\.00/u])
            strict_1.default.match(page, line, `the lines are not told: ${page}`);
        strict_1.default.match(page, /It holds only for/u);
        strict_1.default.equal(await approve(request.approvalId), 'decided');
        await s.press('invoice', 'update', invoice, {
            patch: { [step_posting_fixture_js_1.DUE_DATE]: '2099-01-31' },
        });
        const moved = await review('work_order', 'settle', id);
        strict_1.default.equal(moved.grant, undefined, 'an approval of one due date covers another');
        strict_1.default.equal(moved.review.needsApproval, true);
        await ask();
        strict_1.default.equal(await approve((await seen()).approvalId), 'decided');
        strict_1.default.match((await s.page(id, 'settle')).text, /It holds only for .*Confirm Settle/u, 'the person who confirms is not told until when the approval holds');
        const prepared = await review('work_order', 'settle', id);
        strict_1.default.ok(prepared.grant, JSON.stringify(prepared.review));
        const key = (0, node_crypto_1.randomUUID)();
        for (const press of [1, 2]) {
            const done = await confirm('work_order', 'settle', prepared, key);
            strict_1.default.equal(done.outcome, 'done', `${String(press)} ${done.why}`);
        }
        strict_1.default.deepEqual((await s.invoices('W6')).map((row) => row.slice(1)), [['157.5', 'open']]);
    });
    await t.test('BATCH-263: a button the person may not press is left out of the refusal, which says whom to ask instead', async () => {
        const none = await newOrder('W9', [], parts);
        strict_1.default.match((await s.page(none.id)).text, /Or press “Write off”/u);
        await s.revoke('custom_work_order_action_write_off');
        const { text } = await s.page(none.id);
        strict_1.default.doesNotMatch(text, /press “Write off”/u, 'a button this person may not press is named');
        strict_1.default.match(text, /left to take from stock\. .*No other action that you may press leads to the stage of “Finish”: ask whoever may change the application/u);
    });
    await t.test('W7: the owner adds the step the sentence names: a new job is dated the day it is confirmed, and Done', async () => {
        const { id } = await newOrder('W7', [['1', '70']], parts);
        const shown = await s.page(id);
        strict_1.default.match(shown.text, /ask whoever may change the application to add a step to “Finish” in Customize that sets the date of the invoice “Bill work order” makes to the day they confirm/u);
        const next = await (0, composition_root_js_1.openComposedApplicationRuntime)({
            compiledApplication: (0, step_posting_fixture_js_1.postingRelease)(before, [...(0, step_posting_fixture_js_1.settleSteps)(before), (0, step_posting_fixture_js_1.dateInvoice)(before)], undefined, first),
            databaseUrl: s.world.databaseUrl,
            tenantSlug: s.world.tenantSlug,
        });
        try {
            const dated = await s.page(id, 'finish', {}, next);
            strict_1.default.match(dated.text, /Document date: \d{4}-\d\d-\d\d\. No due date\./u);
            await dated.confirm();
            strict_1.default.deepEqual((await s.invoices('W7')).map((row) => row.slice(1)), [['73.5', 'open']]);
        }
        finally {
            await next.close();
        }
    });
});

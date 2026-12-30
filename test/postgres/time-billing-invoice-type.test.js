"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-319 (estimate 355 s)
/**
 * HOURS-TO-BILL-1, review round 1 (B1), on PostgreSQL: the owner publishes a
 * button that bills time onto one invoice type, rolls that back in Customize
 * and publishes it onto another. Time drafted before the change is never lost
 * and never on two invoices:
 *
 * - while its old draft is live it stays there, and the press names the draft;
 * - once the draft or its line was removed it is billed on the new type;
 * - on an issued invoice it is billed until that invoice is voided;
 * - CLOCK-FIX-1: what a correction added to invoiced time keeps to the same.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const time_billing_fixture_js_1 = require("../helpers/time-billing-fixture.js");
const time_billing_world_js_1 = require("../helpers/time-billing-world.js");
const time_correctors_js_1 = require("../helpers/time-correctors.js");
const time_words_js_1 = require("../../packages/runtime/src/time-words.js");
const LINE = '2 h at CAD 90.00 an hour, 3 Feb 2025';
(0, node_test_1.default)('time drafted onto an invoice type the button no longer uses is not lost, and never billed twice', async (t) => {
    const began = performance.now();
    const mark = (phase) => t.diagnostic(`${phase}: ${String(Math.round((performance.now() - began) / 1000))} s`);
    const { release, button } = (0, time_billing_fixture_js_1.twoInvoiceTypes)([
        () => ({ kind: 'declareTimeCorrections', entity: `${agent_world_js_1.NS}:entity.${time_billing_fixture_js_1.VISIT}` }),
    ]);
    await (0, postgres_js_1.withEphemeralPostgres)('time-billing-invoice-type', async ({ connection }) => {
        const database = String(connection.database);
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${database}`;
        const tenantSlug = 'time-billing-invoice-type';
        const runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)({
            compiledApplication: release,
            databaseUrl,
            tenantSlug,
        });
        const s = await (0, time_billing_world_js_1.timeBillingWorld)(tenantSlug, release, Object.assign((0, agent_world_js_1.worldOver)(runtime, database, databaseUrl, tenantSlug), {
            close: () => runtime.close(),
        }));
        const { w } = s;
        const { service, close } = await (0, composition_root_js_1.openCustomizeService)({
            compiledApplication: release,
            databaseUrl,
            tenantSlug,
        });
        try {
            const publish = async (document) => {
                const drafted = await service.draft(button(document), 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await service.approve(drafted.patchId);
                const live = await service.activate(drafted.patchId);
                strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
            };
            const rollBack = async () => strict_1.default.equal((await service.rollback()).status, 'rolledBack');
            const onto = (document) => `${time_billing_fixture_js_1.VISIT}_${document.replace('custom_', '')}_time_generate`;
            const press = (visit, document) => s.press(time_billing_fixture_js_1.VISIT, visit, w.ana, onto(document));
            const refused = (visit, document) => s.refusedPress(time_billing_fixture_js_1.VISIT, visit, w.ana, onto(document));
            const archive = async (local, recordId) => s.invoke(`${local}_archive`, {
                recordId,
                expectedRevision: await s.revisionOf(local, recordId),
            });
            /** What one record has on invoices, by the job's own "Invoiced" figure. */
            const totals = async (visit) => {
                const read = await s.invoicedFrom(time_billing_fixture_js_1.VISIT, visit);
                return read?.status === 'ready' && read.totals;
            };
            const drafted = (amount) => [
                {
                    currency: 'CAD',
                    invoiced: '0.00',
                    draft: amount,
                    credited: '0.00',
                    booked: '0.00',
                },
            ];
            mark('installed');
            await publish(time_billing_fixture_js_1.BILL);
            const visits = {};
            let minute = 0;
            for (const name of [
                'Live',
                'Line removed',
                'Draft removed',
                'Issued',
                'Corrected',
            ]) {
                const visit = await s.visit(name, '90');
                // One sign-in clocks one visit at a time: two hours, then the next.
                const start = new Date(Date.UTC(2025, 1, 3, 8, minute));
                const entryId = await s.clocked(w.ben, time_billing_fixture_js_1.VISIT, visit, start.toISOString(), 120);
                minute += 121;
                const { documentId } = await press(visit, time_billing_fixture_js_1.BILL);
                strict_1.default.deepEqual(await s.lines(documentId), [[LINE, '180.00']]);
                visits[name] = { visit, draft: documentId, entryId, start };
            }
            const [live, line, draft, issued, corrected] = Object.values(visits);
            const sent = await s.issue(issued.draft, '180');
            strict_1.default.equal(sent.outcome, 'succeeded', JSON.stringify(sent));
            // Invoiced, then corrected to 2:30: 45.00 waits on a draft.
            const { visit: put, entryId, start } = corrected;
            const out = await s.issue(corrected.draft, '180');
            strict_1.default.equal(out.outcome, 'succeeded', JSON.stringify(out));
            const drop = await (0, time_correctors_js_1.nameFor)(w, w.ana, [time_billing_fixture_js_1.VISIT]);
            await w.clock('2025-02-04T18:00:00Z');
            const [row] = await w.entries('manager', time_billing_fixture_js_1.VISIT, put);
            const wall = (minutes) => (0, time_words_js_1.wallMinute)(new Date(start.getTime() + minutes * 60_000).toISOString(), row.zone);
            const fixed = await w.invoke(w.ana.actor, `${time_billing_fixture_js_1.VISIT}_correct_time`, {
                recordId: put,
                arguments: {
                    act: 'correct',
                    entryId,
                    entryRevision: 2,
                    // The last visit of the day, so nothing is clocked after it.
                    startedAt: wall(0),
                    endedAt: wall(150),
                    reason: 'Stayed longer',
                },
            });
            strict_1.default.equal(fixed.outcome, 'succeeded', JSON.stringify(fixed));
            await drop();
            const difference = (await press(put, time_billing_fixture_js_1.BILL)).documentId;
            strict_1.default.deepEqual((await s.lines(difference)).map(([, amount]) => amount), ['45.00']);
            mark('drafted on the first type');
            await rollBack();
            await publish(time_billing_fixture_js_1.SERVICE_INVOICE);
            mark('moved to the second type');
            // The old draft is live: it is named, and nothing is drafted twice.
            strict_1.default.match(await refused(live.visit, time_billing_fixture_js_1.SERVICE_INVOICE), /No new time to bill on Live\. 2 h of Live is already on the draft customer bill of CAD 180\.00 \(it has no number yet\) and is not billed here\. Issue that draft, or remove the line there and press again\./u, 'the draft that holds the hours is not named');
            // Its total is only for somebody who may read that invoice whole.
            const grant = [
                w.tenant,
                w.environment,
                `${agent_world_js_1.NS}:permission.${time_billing_fixture_js_1.BILL}_lines_read`,
            ];
            const taken = await w.admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL RETURNING role_id::text', grant);
            strict_1.default.ok(taken.rowCount, 'nobody could read those lines');
            try {
                const words = await refused(live.visit, time_billing_fixture_js_1.SERVICE_INVOICE);
                strict_1.default.match(words, /Time of this record is already on another draft invoice\. Ask someone who may see the time on this record and that invoice\./u);
                strict_1.default.doesNotMatch(words, /180\.00/u, 'the total of an invoice was told to somebody who may not read its lines');
            }
            finally {
                await w.admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND role_id=ANY($4::uuid[])', [...grant, taken.rows.map((row) => row.role_id)]);
            }
            strict_1.default.deepEqual(await totals(live.visit), drafted('180.00'));
            // A difference that waits on the old draft is named there too, and is
            // billed here once that draft's line was removed.
            strict_1.default.match(await refused(put, time_billing_fixture_js_1.SERVICE_INVOICE), /No new time to bill on Corrected\. What a correction added to the time of 3 Feb 2025 on Corrected is already on the draft customer bill of CAD 45\.00 \(it has no number yet\) and is not billed here\. Issue that draft, or remove the line there and press again\./u, 'the draft that holds the difference is not named');
            const [waits] = await s.lineRecords(difference);
            await archive(`${time_billing_fixture_js_1.BILL}_lines`, waits.recordId);
            const moved = await press(put, time_billing_fixture_js_1.SERVICE_INVOICE);
            strict_1.default.deepEqual((await s.lines(moved.documentId, time_billing_fixture_js_1.SERVICE_INVOICE)).map(([, amount]) => amount), ['45.00']);
            strict_1.default.deepEqual(moved.notes, [
                'What a correction added to the time of 3 Feb 2025 on Corrected was on another draft invoice that was removed, so it is free to bill again.',
            ]);
            // Its line, or then the whole draft, was removed: the hours are free.
            for (const { draft: removed } of [line, draft]) {
                const [old] = await w.world.list(`${agent_world_js_1.NS}:query.${time_billing_fixture_js_1.BILL}_lines_list`, {
                    parentScope: {
                        recordId: removed,
                        relationId: `${agent_world_js_1.NS}:relation.${time_billing_fixture_js_1.BILL}_lines_parent`,
                    },
                });
                await archive(`${time_billing_fixture_js_1.BILL}_lines`, old.recordId);
            }
            await archive(time_billing_fixture_js_1.BILL, draft.draft);
            for (const [name, { visit }] of [
                ['Line removed', line],
                ['Draft removed', draft],
            ]) {
                const again = await press(visit, time_billing_fixture_js_1.SERVICE_INVOICE).catch((error) => strict_1.default.fail(`hours were lost: ${String(error)}`));
                strict_1.default.equal(again.drafted, 1);
                strict_1.default.deepEqual(again.notes, [
                    `2 h of ${name} was on another draft invoice that was removed, so it is free to bill again.`,
                ]);
                strict_1.default.deepEqual(await s.lines(again.documentId, time_billing_fixture_js_1.SERVICE_INVOICE), [
                    [LINE, '180.00'],
                ]);
                strict_1.default.match(await refused(visit, time_billing_fixture_js_1.SERVICE_INVOICE), /No new time to bill/u);
                strict_1.default.deepEqual(await totals(visit), drafted('180.00'));
            }
            // Issued there: billed until it is voided, then billed here.
            strict_1.default.match(await refused(issued.visit, time_billing_fixture_js_1.SERVICE_INVOICE), /No new time to bill on Issued\./u);
            await s.invoke(`${time_billing_fixture_js_1.BILL}_action_void`, {
                recordId: issued.draft,
                expectedRevision: await s.revisionOf(time_billing_fixture_js_1.BILL, issued.draft),
                arguments: {},
            });
            const freed = await press(issued.visit, time_billing_fixture_js_1.SERVICE_INVOICE);
            strict_1.default.deepEqual(await s.lines(freed.documentId, time_billing_fixture_js_1.SERVICE_INVOICE), [
                [LINE, '180.00'],
            ]);
            // The button goes back to the first type: still once.
            mark('billed on the second type');
            await rollBack();
            await publish(time_billing_fixture_js_1.BILL);
            mark('moved back');
            strict_1.default.match(await refused(line.visit, time_billing_fixture_js_1.BILL), /already on the draft service invoice of CAD 180\.00/u);
            strict_1.default.deepEqual(await totals(line.visit), drafted('180.00'));
        }
        finally {
            await close();
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});

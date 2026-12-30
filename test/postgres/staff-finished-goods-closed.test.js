"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-418 (estimate 303 s)
/**
 * BATCH-267: "What it makes goes into stock" stands on the form "Add to a
 * record type", whose shapes a staff review admits without the list of kinds.
 * The owner opens money, stock and bookings one by one, so this part waits for
 * a row of its own: without it the worker and the database refuse the change in
 * words, with it neither does.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const finish_designs_js_1 = require("../helpers/finish-designs.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_pairs_company_js_1 = require("../helpers/part-pairs-company.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_parts_js_1 = require("../helpers/staff-parts.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
(0, node_test_1.default)('finished goods are refused in words until the installer opens them by name, with a ruling', async () => {
    const authored = { ...(0, finish_designs_js_1.finishBase)(), package: (0, part_pairs_company_js_1.shipped)().package };
    // As the form and the worker read it: the live definition's own projection.
    const served = (0, index_js_1.canonicalAuthoredProjection)((0, index_js_1.normalizeApplicationPackage)(authored));
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const review = f.review;
        const { realm, pool } = f;
        const { tenantId, environmentId } = realm;
        const handle = await (0, staff_preview_client_js_1.ownerSession)(f);
        const owner = await (0, request_context_js_1.staffRequestEntry)(review.runtime, () => ({
            tenantId,
            environmentId,
            digest: (0, staff_protocol_js_1.digest)(handle),
            foreground: false,
        })).enter({});
        const live = await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, owner);
        strict_1.default.ok(live);
        const base = {
            pointerId: live.pointerId,
            releaseId: live.releaseId,
            fence: live.fence,
        };
        const command = (mode) => (0, staff_parts_js_1.setStaffPart)(f, mode, 'finishedGoods');
        const drafted = async (label) => {
            const outcome = await review.drafting.draftStaffPreview((0, index_js_2.draftRecordAdditions)(served, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), {
                finishedGoods: {
                    label,
                    undoLabel: `${label} undone`,
                    makes: {
                        item: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_makes`),
                        quantity: `${part_for_record_designs_js_1.ns}field.${part_for_record_designs_js_1.JOB}_how_many`,
                    },
                },
            }), owner, base);
            strict_1.default.equal(outcome.status, 'drafted', JSON.stringify(outcome));
            return outcome.patchId;
        };
        const wall = async (patch) => (await pool.query(`SELECT north_star_internal.staff_change_admitted($1,$2,k.channel,convert_from(k.payload,'UTF8')::jsonb) AS admitted
               FROM platform.customization_patches k WHERE k.patch_id=$3`, [tenantId, environmentId, patch])).rows[0].admitted;
        // Every stock part by its own name, and by no other.
        const held = {
            finishedGoods: {
                kind: 'declareLifecycle',
                receiveStock: { gathers: {} },
            },
            goodsBack: { kind: 'declareLifecycle', sendStockBack: {} },
            approvalStock: {
                kind: 'extendLifecycle',
                entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
                states: [],
                transitions: [],
                stock: { lines: 'lines', takeIn: ['Open'] },
            },
            // BATCH-268: the two money parts of the price rule form.
            pricedBy: { kind: 'bindRatePlan', pricedBy: { item: {} } },
            fillGaps: { kind: 'bindRatePlan', gaps: 'fromList' },
        };
        const waits = async () => {
            const { rows } = await pool.query(`SELECT part FROM jsonb_each($3::jsonb) held(part,member)
            WHERE north_star_internal.staff_part_waits($1,$2,jsonb_build_object('kind','changeSet','patches',jsonb_build_array(member)))
            ORDER BY part`, [tenantId, environmentId, JSON.stringify(held)]);
            return rows.map(({ part }) => part);
        };
        const all = [
            'approvalStock',
            'fillGaps',
            'finishedGoods',
            'goodsBack',
            'pricedBy',
        ];
        strict_1.default.deepEqual(await waits(), all);
        for (const part of all) {
            const change = { kind: 'changeSet', patches: [held[part]] };
            strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(change, (0, staff_review_kinds_js_1.openedKinds)([])), true, part);
            strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(change, (0, staff_review_kinds_js_1.openedKinds)([part])), false, part);
            await (0, staff_parts_js_1.setStaffPart)(f, 'open-kinds', part);
            strict_1.default.deepEqual(await waits(), all.filter((one) => one !== part));
            await (0, staff_parts_js_1.setStaffPart)(f, 'close-kinds', part);
        }
        // What no form writes is opened by no name.
        for (const member of [
            { kind: 'declareDocumentGeneration', target: { perLinked: {} } },
            {
                kind: 'declareDocumentGeneration',
                target: { lines: { share: { describe: 'x' } } },
            },
            { kind: 'declareDocumentGeneration', target: { kind: 'unusedTime' } },
            // SMALL-GAPS-275: the list of what is ready to bill.
            { kind: 'declareDocumentGeneration', target: { kind: 'ready' } },
            // STAGE-BILLS-1: what the lines of a bill button are.
            { kind: 'declareDocumentGeneration', target: { kind: 'rules' } },
            // SEVERAL-UNITS-1: a price on a line, and a later version of it.
            { kind: 'bindRatePlan', within: { record: 'r' } },
            { kind: 'addRatePlanVersion', ratePlan: { drafts: { within: {} } } },
            // RHYTHM-CUSTOMER-1: how often is billed as a customer or a record says,
            // and a month that ends with a day of its own.
            { kind: 'bindRatePlan', rhythm: {} },
            { kind: 'addRatePlanVersion', ratePlan: { bindings: { rhythm: {} } } },
            {
                kind: 'addRatePlanVersion',
                ratePlan: { schedule: { closingDay: 5 } },
            },
            // FEE-AT-28-1: a fee charged once that goes with the first bill of its time.
            {
                kind: 'addRatePlanVersion',
                ratePlan: { schedule: { orWith: 'firstTimeBill' } },
            },
            // CLOCK-FIX-1
            {
                kind: 'declareDocumentGeneration',
                target: { kind: 'correctedTime' },
            },
            { kind: 'addBookingSlotTasks', choices: { stock: {}, downTime: {} } },
            { kind: 'addBookingSlotTasks', choices: { stock: {}, chargeStop: {} } },
            // BATCH-268
            {
                kind: 'addBookingSlotTasks',
                choices: { stock: {}, corrections: {} },
            },
            { kind: 'addBookingSlotTasks', choices: { stock: {}, dates: {} } },
            // MOVE-IN-BOOKS-1
            {
                kind: 'addBookingSlotTasks',
                choices: { stock: { placeChanges: true } },
            },
            { kind: 'addBookingSlotTasks', choices: { stock: {}, byKind: {} } },
            {
                kind: 'addRatePlanVersion',
                ratePlan: { bindings: { drafts: { prepared: 'whenDue' } } },
            },
            // PREPAID-SPREAD-1
            {
                kind: 'declareOpenItemPosting',
                spreadCosts: 'northstar.ledger:role.prepaid_expense',
            },
            // BATCH-272: income over months.
            { kind: 'declareOpenItemPosting', recognizeOverTime: 'periods' },
            { kind: 'declareOpenItemPosting', recognizeOverTime: 'endDate' },
            { kind: 'declareOpenItemPosting', lineAccounts: true },
            // BATCH-276: a credit on the accounts its lines were billed to.
            { kind: 'declareOpenItem', creditsLines: { eachAccount: true } },
        ]) {
            const change = { kind: 'changeSet', patches: [member] };
            const name = JSON.stringify(member);
            strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(change, (0, staff_review_kinds_js_1.openedKinds)([...all])), true, name);
            const { rows } = await pool.query(`SELECT north_star_internal.staff_change_admitted($1,$2,'visualBuilder',$3::jsonb) AS admitted`, [tenantId, environmentId, JSON.stringify(change)]);
            strict_1.default.equal(rows[0].admitted, false, name);
        }
        const closed = await drafted('Frames');
        strict_1.default.equal(await wall(closed), false, 'the database admits finished goods that nobody opened');
        await review.drafting.requestStaffReview(closed, owner, base);
        strict_1.default.deepEqual((await review.prepareRequested()).map(({ code }) => code), ['KIND_NOT_ADMITTED'], 'the worker prepared finished goods that nobody opened');
        const line = ((await review.drafting.staffReviewRequestLines(owner)) ?? []).find(({ patchId }) => patchId === closed);
        strict_1.default.match(String(line?.sentence), /this kind of change cannot be reviewed this way yet/u);
        await command('open-kinds');
        const open = await drafted('Gates');
        strict_1.default.equal(await wall(open), true);
        // This app was installed in one go. Its storage once had columns no live
        // design explained, so nothing could be prepared on it; since
        // ROLLBACK-DRIFT-2 a design that was live before explains what it left.
        await review.drafting.requestStaffReview(open, owner, base);
        strict_1.default.deepEqual((await review.prepareRequested()).map(({ status }) => status), ['PREPARED']);
        const { rows } = await pool.query(`SELECT preparation_id::text AS id FROM platform.staff_customize_review_requests
          WHERE patch_id=$1 AND preparation_id IS NOT NULL`, [open]);
        strict_1.default.equal(rows.length, 1);
        /** What an approver reads of it; nothing, and nobody can approve it. */
        const terms = async () => (await pool.query(`SELECT to_jsonb(t) AS terms FROM north_star_internal.staff_release_terms($1,$2,$3,'customize') t`, [tenantId, environmentId, rows[0].id])).rows[0]?.terms ?? null;
        strict_1.default.match(JSON.stringify(await terms()), /Gates/u);
        await command('close-kinds');
        strict_1.default.equal(await wall(open), false);
        strict_1.default.equal(await terms(), null, 'finished goods that were closed again can still be approved');
        await strict_1.default.rejects(review.approve(rows[0].id, owner.principalId), /pending field missing from reviewer choices/u);
        strict_1.default.deepEqual(await review.activations(), []);
    }, {
        drafts: true,
        initial: {
            authored,
            compiled: (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored)),
        },
    });
});

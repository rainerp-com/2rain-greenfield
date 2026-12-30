"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * LINE-HOST-1, review round 1: what an owner and an approver read about the
 * hours of lines is true, and what it promises works when it is done. Asked of
 * every type of lines of the configured company that sells, repairs and rents.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const progress_js_1 = require("../../packages/canonical-model/src/progress.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const time_totals_fixture_js_1 = require("../helpers/time-totals-fixture.js");
const normalized = (definition) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(definition));
const bound = (definition) => (0, line_totals_js_1.bindLineTotals)(normalized(definition));
/** A definition with these changes, without replaying what it already holds. */
const after = (definition, ...changes) => {
    const result = (0, index_js_2.applyCustomizationPatches)(definition, changes);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
    return result.authored;
};
const refusedBy = (definition, change) => {
    const result = (0, index_js_2.applyCustomizationPatches)(definition, [
        change,
    ]);
    strict_1.default.equal(result.status, 'refused', JSON.stringify(result));
    return result.message;
};
const approverReads = (from, to) => JSON.stringify((0, index_js_2.renderReleaseDiff)({
    diff: { changes: [] },
    from: from,
    storage: [],
    to: to,
}));
const quoted = (sentence) => JSON.stringify(sentence).slice(1, -1);
/** Customize over one definition; what it drafts is kept, never recorded. */
function customize(definition) {
    const drafted = [];
    const service = {
        targets: () => Promise.resolve((0, index_js_2.customizationTargets)(definition)),
        draft: (input) => {
            drafted.push(input);
            return Promise.resolve({
                status: 'refused',
                code: 'STOPPED',
                message: 'stopped here',
            });
        },
        status: () => Promise.resolve({
            activeChain: [],
            patches: [],
            upgrades: [],
            activeReleaseId: 'r',
            activeReleaseRoot: 'a'.repeat(64),
            activeFence: 1,
            rollbackAvailable: false,
            upgradeRefusal: null,
        }),
    };
    const press = async (form) => (await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', form)).html;
    return { drafted, press };
}
const base = (0, time_totals_fixture_js_1.readApp)();
const company = (0, three_in_one_setup_js_1.composeThreeInOne)().authored;
const lineOffers = (0, index_js_2.timeEntriesTargets)(company).filter((offer) => offer.lineOf !== undefined);
(0, node_test_1.default)('for every type of lines, the sentence about their hours is true and what it promises works', async () => {
    const said = { added: 0, never: 0 };
    for (const { entityId, label, lineOf, counted } of lineOffers) {
        if (counted)
            continue;
        const on = `${label} of ${lineOf}`;
        const clocked = after(company, ...(0, index_js_2.draftTimeEntries)(company, { entityId }));
        const lines = (0, index_js_2.lineHours)(clocked, entityId);
        const sentences = (0, index_js_2.timeClockChangeSentences)(company, clocked);
        const notShown = index_js_2.LINE_HOURS_SENTENCES.notShown(label, lineOf);
        const never = index_js_2.LINE_HOURS_SENTENCES.notAddable(lineOf);
        // The two totals an owner would add by hand, whatever was offered.
        const byHand = (0, index_js_2.draftLineHours)({ ...lines, addable: true }, 'Hours zz', {
            showOn: ['page', 'list'],
        });
        const result = bound(after(clocked, byHand));
        if (sentences.includes(notShown)) {
            said.added += 1;
            strict_1.default.equal(result.status, 'bound', `${on}: a promise not kept`);
            strict_1.default.deepEqual((0, index_js_2.draftLineHours)(lines, 'Hours zz', { showOn: ['page', 'list'] }), byHand);
            const now = after(clocked, byHand);
            strict_1.default.ok((0, index_js_2.timeClockChangeSentences)(company, now).includes(index_js_2.LINE_HOURS_SENTENCES.shown(lineOf)));
        }
        else {
            said.never += 1;
            strict_1.default.ok(sentences.includes(never), `${on}: ${sentences.join(' ')}`);
            strict_1.default.equal(result.status === 'refused' && result.message.split(':')[0], 'A total cannot count records the server writes itself (postings, receipts, settlements, open items)', `${on}: a total that works was called impossible`);
            strict_1.default.equal((0, index_js_2.lineHoursOffered)(lines), false);
            strict_1.default.equal((0, index_js_2.draftLineHours)(lines, 'Hours zz'), null);
        }
    }
    strict_1.default.ok(said.added >= 2, 'no lines whose hours can be added up');
    strict_1.default.ok(said.never >= 5, 'no lines the server writes');
});
(0, node_test_1.default)('hours that can never be added up are not promised to the owner, the approver or the assistant', async () => {
    const { entityId, label, lineOf } = lineOffers.find((offer) => offer.lineOf === 'Customer invoices');
    const never = index_js_2.LINE_HOURS_SENTENCES.notAddable(lineOf);
    // Before the clock: the preview beside the draft.
    const before = customize(company);
    const page = await before.press(null);
    // Several types are called "Lines": each names the record it belongs to.
    for (const form of ['addTimeEntries', 'addWorkLog'])
        strict_1.default.match(page.slice(page.indexOf(`value="${form}"`)), new RegExp(`^[^]*?<option value="${entityId.replaceAll('.', '\\.')}">Lines \\(lines of Customer invoices\\)</option>`, 'u'));
    // After it: no offer of a total, by the form or by a request.
    const clocked = after(company, ...(0, index_js_2.draftTimeEntries)(company, { entityId }));
    const live = customize(clocked);
    const html = await live.press(null);
    strict_1.default.doesNotMatch(html, /Hours of its lines, Customer invoices/u, 'a total that is always refused was offered');
    strict_1.default.match(html, /Time clocked on this Lines \(lines of Customer invoices\)</u);
    strict_1.default.ok((await live.press({
        action: 'draft',
        kind: 'addLineHours',
        entityId,
        label: 'Hours',
    })).includes(never));
    strict_1.default.deepEqual(live.drafted, []);
    const reads = approverReads(company, clocked);
    strict_1.default.ok(reads.includes(quoted(never)), 'the approver was promised a total that is always refused');
    strict_1.default.ok(!reads.includes(quoted(index_js_2.LINE_HOURS_SENTENCES.notShown(label, lineOf))));
    strict_1.default.match((0, index_js_2.draftingSystemPrompt)((0, index_js_2.customizationTargets)(clocked)), new RegExp(`"lines":"${entityId}"[^\\n]*"canAdd":false`, 'u'));
});
(0, node_test_1.default)('lines and records that count others’ quantities are not offered a clock or a log, and refuse both in plain words', () => {
    // PAIRS-FIX-1: the delivery side only; the counted order takes both.
    const counts = (0, progress_js_1.countingTypes)(company);
    strict_1.default.ok(counts.size >= 2);
    const ordered = [...(0, progress_js_1.progressTypes)(company)].filter((entityId) => !counts.has(entityId));
    strict_1.default.ok(ordered.length >= 2);
    const labels = new Map(company.entities.map((e) => [e.entityId, String(e.label)]));
    for (const [targets, form] of [
        [(0, index_js_2.timeEntriesTargets)(company), 'clock'],
        [(0, index_js_2.workLogTargets)(company), 'log'],
    ])
        strict_1.default.deepEqual(targets
            .filter((one) => one.counted)
            .map((one) => one.entityId)
            .sort(), [...counts].sort(), form);
    // The same types without the quantities, to make the block's own patch.
    const uncounted = structuredClone(company);
    delete uncounted.progressMeasures;
    delete uncounted.progressLinks;
    for (const entityId of counts) {
        const name = labels.get(entityId);
        const clock = (0, index_js_2.draftTimeEntries)(uncounted, { entityId });
        const log = (0, index_js_2.draftWorkLog)(uncounted, {
            entityId,
            categories: null,
            writers: 'permitted',
        });
        for (const [change, words] of [
            [clock[0], progress_js_1.PROGRESS_HOST_SENTENCES.clock(name)],
            [log, progress_js_1.PROGRESS_HOST_SENTENCES.log(name)],
        ]) {
            strict_1.default.equal(refusedBy(company, change), words);
            // The compiler refuses it too, now as before, whichever came first: so
            // no recorded change can be one this refuses.
            const reversed = {
                ...after(uncounted, change),
                progressMeasures: company.progressMeasures,
                progressLinks: company.progressLinks,
            };
            const compiled = (0, progress_js_1.bindProgress)(normalized(reversed));
            strict_1.default.equal(compiled.status === 'refused' && compiled.message, words);
        }
        // "Add to this record type" goes on with its other boxes and says why.
        if (!lineOffers.some((offer) => offer.entityId === entityId))
            strict_1.default.deepEqual((0, index_js_2.recordAdditionOffers)(company, entityId)?.timeEntries, { state: 'unavailable', why: progress_js_1.PROGRESS_HOST_SENTENCES.clock(name) });
    }
    for (const entityId of ordered)
        for (const change of [
            (0, index_js_2.draftTimeEntries)(company, { entityId })[0],
            (0, index_js_2.draftWorkLog)(company, {
                entityId,
                categories: null,
                writers: 'permitted',
            }),
        ])
            strict_1.default.equal((0, progress_js_1.bindProgress)(normalized(after(company, change))).status, 'bound', labels.get(entityId));
});
const clocks = (0, line_host_fixture_js_1.applied)(base, (0, line_host_fixture_js_1.withClocks)(base, line_host_fixture_js_1.lineTypes, [line_host_fixture_js_1.TASK_ID]));
(0, node_test_1.default)('a total that stands nowhere is not said to show the hours, and the form that places it does', async () => {
    // Drafted with no place ticked, live together with the clock.
    const change = (0, index_js_2.draftLineHours)((0, index_js_2.lineHours)(clocks, line_host_fixture_js_1.TASK_ID), 'Hours on tasks', { showOn: [] });
    const both = after(clocks, change);
    const plain = (0, line_host_fixture_js_1.applied)(base, line_host_fixture_js_1.lineTypes);
    const reads = approverReads(plain, both);
    strict_1.default.ok(!reads.includes(quoted(index_js_2.LINE_HOURS_SENTENCES.shown('Job'))), 'hours that stand on no page were said to be shown');
    const nowhere = index_js_2.LINE_HOURS_SENTENCES.unplaced('Job', 'Hours on tasks');
    strict_1.default.ok(reads.includes(quoted(nowhere)));
    strict_1.default.ok(nowhere.includes(`“${index_js_2.SHOW_TOTAL_FORM}”, Job: Hours on tasks`));
    // No second total: the offer is gone, a request for it reads why.
    const live = customize(both);
    const html = await live.press(null);
    strict_1.default.doesNotMatch(html, /Hours of its lines, Job: Tasks/u);
    const refused = await live.press({
        action: 'draft',
        kind: 'addLineHours',
        entityId: line_host_fixture_js_1.TASK_ID,
        label: 'Again',
    });
    strict_1.default.ok(refused.includes('no page and no list shows it yet'));
    strict_1.default.deepEqual(live.drafted, []);
    strict_1.default.match((0, index_js_2.draftingSystemPrompt)((0, index_js_2.customizationTargets)(both)), /"shownOnRecord":false,"madeNotPlaced":"Hours on tasks"/u);
    // Followed to its end: the form it names lists it, and places it.
    strict_1.default.match(html, new RegExp(`<legend>${index_js_2.SHOW_TOTAL_FORM}</legend>[^]*?<option value="${line_host_fixture_js_1.JOB_LINES}">Job: Hours on tasks `, 'u'));
    await live.press({
        action: 'draft',
        kind: 'showTotal',
        total: line_host_fixture_js_1.JOB_LINES,
        showAsked: '1',
        'show:page': 'on',
    });
    const placed = after(both, live.drafted[0]);
    strict_1.default.equal((0, index_js_2.lineHours)(placed, line_host_fixture_js_1.TASK_ID).shown, true);
    strict_1.default.ok(approverReads(plain, placed).includes(quoted(index_js_2.LINE_HOURS_SENTENCES.shown('Job'))));
    // In the list alone it is shown as well.
    const listed = after(clocks, line_host_fixture_js_1.lineTotals[0], {
        ...line_host_fixture_js_1.lineTotals[2],
        value: {
            ...line_host_fixture_js_1.lineTotals[2].value,
            showOn: ['list'],
        },
    });
    strict_1.default.equal((0, index_js_2.lineHours)(listed, line_host_fixture_js_1.TASK_ID).shown, true);
});
(0, node_test_1.default)('the offer works beside a typed field and beside another total of the same lines', () => {
    const place = { showOn: ['page'] };
    const offered = (definition) => {
        const change = (0, index_js_2.draftLineHours)((0, index_js_2.lineHours)(definition, line_host_fixture_js_1.TASK_ID), 'Hours on tasks', place);
        const made = after(definition, change);
        const result = bound(made);
        strict_1.default.equal(result.status, 'bound', JSON.stringify(result));
        strict_1.default.equal((0, index_js_2.lineHours)(made, line_host_fixture_js_1.TASK_ID).shown, true);
        return change;
    };
    const typed = (label) => (0, line_host_fixture_js_1.patch)({
        kind: 'addField',
        entity: line_host_fixture_js_1.TASK_ID,
        field: { label, type: 'text' },
    });
    // The words a crew would type first, and then every other name too.
    const one = after(clocks, typed('Actual hours'));
    strict_1.default.equal(offered(one).patches[0].value.label, 'Clocked hours', 'a stored field already has that name');
    const all = after(one, typed('Clocked hours'), typed('Hours clocked'));
    strict_1.default.equal(offered(all).patches[0].value.label, 'Actual hours 2');
    // "How many tasks", over at most 200 of them.
    const counted = after(clocks, (0, line_host_fixture_js_1.total)(line_host_fixture_js_1.JOB_ID, {
        label: 'How many tasks',
        operator: 'count',
        relationId: line_host_fixture_js_1.TASK_PARENT,
        maximumLines: 200,
    }));
    strict_1.default.equal(offered(counted).patches[1].value.maximumLines, 200, 'the totals over one relation state two maximums');
});
(0, node_test_1.default)('a change that takes one bill of the time off and adds another says that the time of lines is not in it', () => {
    const bill = (operationId) => ({
        ...clocks,
        documentGenerations: [
            {
                operationId,
                sourceEntityId: line_host_fixture_js_1.JOB_ID,
                target: { kind: 'bill', lines: { kind: 'time' } },
            },
        ],
    });
    const words = index_js_2.LINE_HOURS_SENTENCES.notBilled('Tasks', 'Job');
    const says = (from, to) => (0, index_js_2.timeClockChangeSentences)(bill(from), bill(to)).includes(words);
    strict_1.default.equal(says('a:operation.one', 'a:operation.two'), true, 'the time of lines was left out of a new bill without a word');
    strict_1.default.equal(says('a:operation.one', 'a:operation.one'), false);
});

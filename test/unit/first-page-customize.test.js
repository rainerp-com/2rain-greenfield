"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * FIRST-PAGE-1: the first page of a role, and the day a stage must be done by,
 * as the form, the assistant, the approver and the compiler see them.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const first_page_words_js_1 = require("../../packages/customization/src/first-page-words.js");
const first_page_fixture_js_1 = require("../helpers/first-page-fixture.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const BASE = [...first_page_fixture_js_1.TRADES, first_page_fixture_js_1.officeRole];
const made = (...changes) => {
    const { authored, said } = (0, role_reads_fixture_js_1.shop)(...BASE, ...changes);
    strict_1.default.equal(said, null);
    return authored;
};
const refused = (...changes) => {
    const { said } = (0, role_reads_fixture_js_1.shop)(...BASE, ...changes);
    strict_1.default.ok(said, 'it was accepted');
    return said;
};
const targetsOf = (design) => customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(structuredClone(design)));
(0, node_test_1.default)('both choices stand beside the design and leave the same bytes when taken off', () => {
    const plain = made();
    const chosen = made(first_page_fixture_js_1.byPromise, first_page_fixture_js_1.roundsInTwo, (0, first_page_fixture_js_1.page)(role_reads_fixture_js_1.TECHNICIAN, first_page_fixture_js_1.PART.jobs), (0, first_page_fixture_js_1.page)(first_page_fixture_js_1.OFFICE, first_page_fixture_js_1.PART.newRound));
    const { firstPages, stepDeadlines, ...rest } = chosen;
    strict_1.default.equal(firstPages.length, 2);
    strict_1.default.equal(stepDeadlines.length, 2);
    strict_1.default.equal(JSON.stringify(rest), JSON.stringify(plain));
    const off = made(first_page_fixture_js_1.byPromise, (0, first_page_fixture_js_1.page)(role_reads_fixture_js_1.TECHNICIAN, first_page_fixture_js_1.PART.jobs), (0, first_page_fixture_js_1.page)(role_reads_fixture_js_1.TECHNICIAN), (0, first_page_fixture_js_1.deadline)(role_reads_fixture_js_1.JOB, 'open', { remove: 'yes' }));
    strict_1.default.equal(JSON.stringify(off), JSON.stringify(plain));
});
(0, node_test_1.default)('a page offers a role only what it has the right to', () => {
    const offers = targetsOf(made(first_page_fixture_js_1.byPromise, first_page_fixture_js_1.lateList, first_page_fixture_js_1.technicianPage)).firstPageOffers;
    const of = (roleKey) => offers.find((one) => one.roleKey === roleKey);
    const technician = of(role_reads_fixture_js_1.TECHNICIAN).parts.map(({ value }) => value);
    strict_1.default.ok(technician.includes(first_page_fixture_js_1.PART.jobs));
    strict_1.default.ok(technician.includes(first_page_fixture_js_1.PART.late));
    strict_1.default.ok(!technician.some((value) => value.includes(`${first_page_fixture_js_1.ROUND}_`)));
    strict_1.default.deepEqual(of(role_reads_fixture_js_1.TECHNICIAN).now, first_page_fixture_js_1.technicianPage.parts);
    strict_1.default.ok(of(first_page_fixture_js_1.OFFICE)
        .parts.map(({ value }) => value)
        .includes(first_page_fixture_js_1.PART.newRound));
    // The owner's own role has one as well.
    strict_1.default.ok(of('admin').parts.length > of(first_page_fixture_js_1.OFFICE).parts.length);
    strict_1.default.ok(!targetsOf(made()).firstPageOffers.some(({ parts }) => parts.some(({ value }) => value === first_page_fixture_js_1.PART.late)), 'Late is offered although nothing can be late');
});
(0, node_test_1.default)('a list its first view narrows is offered by its views alone', () => {
    const offered = (0, index_js_1.firstPageChoices)(made()).map(({ label }) => label);
    const plain = (list) => [
        offered.includes(`Number of records: ${list}`),
        offered.includes(`List: ${list}`),
    ];
    // The worklist reads every item, and is one only through its view.
    strict_1.default.deepEqual(plain('Buying worklist'), [false, false]);
    for (const view of ['Buying worklist, To buy', 'Items', 'Jobs'])
        strict_1.default.deepEqual(plain(view), [true, true], view);
});
(0, node_test_1.default)('a report stands on a page of whoever may open its list', () => {
    const design = made(first_page_fixture_js_1.roundsReport, first_page_fixture_js_1.byPromise, first_page_fixture_js_1.lateList, first_page_fixture_js_1.officePageWithReport);
    const offers = targetsOf(design).firstPageOffers;
    const report = (0, first_page_fixture_js_1.reportPart)(design);
    const has = (roleKey) => offers
        .find((one) => one.roleKey === roleKey)
        .parts.some(({ value }) => value === report);
    strict_1.default.ok(has(first_page_fixture_js_1.OFFICE));
    strict_1.default.ok(!has(role_reads_fixture_js_1.TECHNICIAN));
});
(0, node_test_1.default)('what cannot be said is refused in words', () => {
    strict_1.default.match(refused((0, first_page_fixture_js_1.page)(role_reads_fixture_js_1.TECHNICIAN, first_page_fixture_js_1.PART.late)), /Choose a listed part/u);
    strict_1.default.match(refused((0, first_page_fixture_js_1.page)('nobody', first_page_fixture_js_1.PART.jobs)), /Choose a listed role/u);
    strict_1.default.match(refused((0, first_page_fixture_js_1.page)(role_reads_fixture_js_1.TECHNICIAN, `card ${(0, first_page_fixture_js_1.surface)('custom_none_list')}`)), /Choose a listed part/u);
    strict_1.default.match(refused((0, first_page_fixture_js_1.page)(role_reads_fixture_js_1.TECHNICIAN, first_page_fixture_js_1.PART.jobs, first_page_fixture_js_1.PART.jobs)), /Choose each part once/u);
    strict_1.default.match(refused((0, first_page_fixture_js_1.page)(role_reads_fixture_js_1.TECHNICIAN)), /has no first page to take off/u);
    strict_1.default.match(refused((0, first_page_fixture_js_1.page)(role_reads_fixture_js_1.TECHNICIAN, first_page_fixture_js_1.PART.jobs), (0, first_page_fixture_js_1.page)(role_reads_fixture_js_1.TECHNICIAN, first_page_fixture_js_1.PART.jobs)), /is exactly this already/u);
    strict_1.default.match(refused((0, first_page_fixture_js_1.deadline)(role_reads_fixture_js_1.JOB, 'open', {})), /one of the two/u);
    strict_1.default.match(refused((0, first_page_fixture_js_1.deadline)(role_reads_fixture_js_1.JOB, 'open', { dayField: first_page_fixture_js_1.PROMISED, days: '2' })), /one of the two/u);
    strict_1.default.match(refused((0, first_page_fixture_js_1.deadline)(role_reads_fixture_js_1.JOB, 'open', { days: '2', closedFrom: (0, role_reads_fixture_js_1.field)(`${first_page_fixture_js_1.CLOSED}_from`) })), /Tick the days you work/u);
    strict_1.default.match(refused((0, first_page_fixture_js_1.deadline)(role_reads_fixture_js_1.JOB, 'open', { ...first_page_fixture_js_1.TWO_DAYS, days: '0' })), /1 working day or more/u);
    strict_1.default.match(refused((0, first_page_fixture_js_1.deadline)(role_reads_fixture_js_1.JOB, 'open', { days: '367' })), /366 days at most/u);
    strict_1.default.match(refused((0, first_page_fixture_js_1.deadline)(role_reads_fixture_js_1.JOB, 'open', {
        ...first_page_fixture_js_1.TWO_DAYS,
        closedTo: (0, role_reads_fixture_js_1.field)(`${first_page_fixture_js_1.ROUND}_leaves`),
    })), /another date of the same type/u);
    strict_1.default.match(refused(first_page_fixture_js_1.byPromise, first_page_fixture_js_1.byPromise), /exactly that day already/u);
    strict_1.default.match(refused((0, first_page_fixture_js_1.deadline)(role_reads_fixture_js_1.JOB, 'open', { remove: 'yes' })), /no day it must be done by to take off/u);
});
(0, node_test_1.default)('any stage may have a day: none is held to be the last by its shape', () => {
    // No action leads on from Back, and nothing in the design marks it.
    const design = made((0, first_page_fixture_js_1.deadline)(first_page_fixture_js_1.ROUND, 'back', { days: '2' }), (0, first_page_fixture_js_1.deadline)(first_page_fixture_js_1.ROUND, 'on_the_road', { days: '1' }));
    strict_1.default.equal((0, index_js_1.stepDeadlineProblem)(design), null);
    const { states } = targetsOf(design).stepDeadlineOffers.find(({ entityId }) => entityId === (0, role_reads_fixture_js_1.entity)(first_page_fixture_js_1.ROUND));
    strict_1.default.deepEqual(states.map(({ label }) => label), ['Loading', 'On the road', 'Back']);
});
(0, node_test_1.default)('what a page or Late still needs cannot be taken away', () => {
    strict_1.default.match(refused(first_page_fixture_js_1.byPromise, first_page_fixture_js_1.lateList, first_page_fixture_js_1.technicianPage, (0, first_page_fixture_js_1.deadline)(role_reads_fixture_js_1.JOB, 'open', { remove: 'yes' })), /The first page of “Technician” shows “Late” in a way that would no longer be there\. Take that part off the page first/u);
    // And the compiler says the same of a design written by hand.
    const design = made(first_page_fixture_js_1.byPromise, first_page_fixture_js_1.lateList, first_page_fixture_js_1.technicianPage);
    const without = (section, key, id) => {
        const copy = structuredClone(design);
        for (const row of copy[section])
            if (row[key] === id)
                row.lifecycle = 'retired';
        return copy;
    };
    strict_1.default.match((0, index_js_1.firstPageProblem)(without('surfaces', 'surfaceId', (0, first_page_fixture_js_1.surface)(`${role_reads_fixture_js_1.JOB}_list`)))
        ?.rule ?? '', /shows “Jobs” in a way that would no longer be there/u);
    strict_1.default.match((0, index_js_1.stepDeadlineProblem)(without('fields', 'fieldId', first_page_fixture_js_1.PROMISED))?.message ?? '', /Choose a date of Jobs/u);
    strict_1.default.match((0, index_js_1.firstPageProblem)({ ...design, staffRoles: [] })?.rule ?? '', /Nobody has the role/u);
});
(0, node_test_1.default)('a date hidden from a role and own records may stand beside Late', () => {
    made(first_page_fixture_js_1.byPromise, (0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.JOB, first_page_fixture_js_1.PROMISED));
    made(first_page_fixture_js_1.byPromise, first_page_fixture_js_1.lateList, first_page_fixture_js_1.technicianPage, role_reads_fixture_js_1.ownJobs);
    made(role_reads_fixture_js_1.ownJobs, first_page_fixture_js_1.byPromise, first_page_fixture_js_1.lateList, first_page_fixture_js_1.technicianPage);
});
(0, node_test_1.default)('both stay closed in the real sign-in', () => {
    for (const kind of ['declareFirstPage', 'declareStepDeadline']) {
        strict_1.default.ok(!staff_review_kinds_js_1.STAFF_KINDS_OPENABLE.includes(kind), `${kind} can be opened`);
        strict_1.default.ok(staff_review_kinds_js_1.STAFF_KINDS_AFTER_OWN_REVIEW.includes(kind), kind);
    }
});
(0, node_test_1.default)('the approver reads the rule, the page in its order, and that it gives no right', () => {
    const plain = made();
    const chosen = made(first_page_fixture_js_1.byPromise, first_page_fixture_js_1.roundsInTwo, first_page_fixture_js_1.lateList, first_page_fixture_js_1.officePage);
    const lines = (0, first_page_words_js_1.firstPageSentences)(plain, chosen);
    strict_1.default.ok(lines.some((line) => line.includes('Jobs is late when a stage is not done in time. Open: by “Promised”.')), lines.join('\n'));
    strict_1.default.ok(lines.some((line) => line.includes('Loading: 2 working days after it began (Monday, Tuesday, Wednesday, Thursday, Friday, not counting the days in Closed days).')), lines.join('\n'));
    strict_1.default.ok(lines.some((line) => /Who has the role “Office” first meets this page, in this order: 1\. Button: new rounds; 2\. Number of records: Machines; 3\. List: Rounds; 4\. Number of records: Late, Late\..*gives nobody a right/u.test(line)), lines.join('\n'));
    strict_1.default.deepEqual((0, first_page_words_js_1.firstPageSentences)(plain, plain), []);
    const back = (0, first_page_words_js_1.firstPageSentences)(chosen, plain);
    strict_1.default.ok(back.some((line) => /opens Today first again/u.test(line)));
    strict_1.default.ok(back.some((line) => /no longer late by this/u.test(line)));
});
(0, node_test_1.default)('only a release with the choice carries it and asks for the new reader', () => {
    const surfaceOf = (...changes) => (0, first_page_fixture_js_1.pageManifest)(...BASE, ...changes);
    const plain = surfaceOf();
    const chosen = surfaceOf(first_page_fixture_js_1.byPromise, (0, first_page_fixture_js_1.page)(role_reads_fixture_js_1.TECHNICIAN, first_page_fixture_js_1.PART.jobs));
    for (const key of ['firstPages', 'firstPageRoles', 'stepDeadlines'])
        strict_1.default.ok(!(key in plain.payload), key);
    strict_1.default.ok(plain.floor < index_js_1.FIRST_PAGE_SURFACE_READER);
    strict_1.default.equal(chosen.floor, index_js_1.STEP_DEADLINE_SURFACE_READER);
    strict_1.default.equal(surfaceOf((0, first_page_fixture_js_1.page)(role_reads_fixture_js_1.TECHNICIAN, first_page_fixture_js_1.PART.jobs)).floor, index_js_1.FIRST_PAGE_SURFACE_READER);
    strict_1.default.deepEqual(chosen.payload.firstPageRoles, { technician: 'Technician' });
    const [rule] = chosen.payload.stepDeadlines;
    strict_1.default.equal(rule.stateId, first_page_fixture_js_1.OPEN);
    strict_1.default.equal(rule.fieldLabel, 'Promised');
    // Everything else of the page manifest is the same to the byte.
    const { firstPages, firstPageRoles, stepDeadlines, ...rest } = chosen.payload;
    strict_1.default.ok(firstPages && firstPageRoles && stepDeadlines);
    strict_1.default.equal(JSON.stringify(rest), JSON.stringify(plain.payload));
});
for (const [kind, design, pick, form, member] of [
    [
        index_js_2.firstPageKind,
        () => made(first_page_fixture_js_1.byPromise, first_page_fixture_js_1.lateList),
        (offer) => offer.roleKey === role_reads_fixture_js_1.TECHNICIAN,
        // An empty place is left out and the order stays.
        {
            'parts:1': first_page_fixture_js_1.PART.late,
            'parts:3': first_page_fixture_js_1.PART.jobsList,
            'parts:2': '',
            'parts:12': first_page_fixture_js_1.PART.newJob,
        },
        (0, first_page_fixture_js_1.page)(role_reads_fixture_js_1.TECHNICIAN, first_page_fixture_js_1.PART.late, first_page_fixture_js_1.PART.jobsList, first_page_fixture_js_1.PART.newJob),
    ],
    [
        index_js_2.stepDeadlineKind,
        () => made(),
        (offer) => offer.entityId === (0, role_reads_fixture_js_1.entity)(first_page_fixture_js_1.ROUND),
        {
            state: first_page_fixture_js_1.roundsInTwo.state,
            dayField: '',
            days: '2',
            ...Object.fromEntries(first_page_fixture_js_1.TWO_DAYS.weekdays.map((day) => [`weekdays:${day}`, 'yes'])),
            closedFrom: first_page_fixture_js_1.TWO_DAYS.closedFrom,
            closedTo: first_page_fixture_js_1.TWO_DAYS.closedTo,
            remove: '',
        },
        first_page_fixture_js_1.roundsInTwo,
    ],
])
    (0, node_test_1.default)(`${kind.kind}: the form and the assistant propose the same member`, async () => {
        const targets = targetsOf(design());
        const offer = customization
            .changeKindOffers(kind, targets)
            .find((one) => pick(one));
        strict_1.default.ok(offer, 'the form offers it');
        const input = customization.changeKindFormInput(kind, offer, form);
        strict_1.default.deepEqual(input, member);
        const [built] = customization.changeKindMembers(kind, input, targets);
        const answers = [
            {
                name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                input: { kinds: [kind.kind] },
            },
            { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
        ];
        let asked = 0;
        const result = await customization.draftPatchFromRequest({
            modelId: 'scripted',
            next: () => {
                const answer = answers[asked++];
                return Promise.resolve({
                    text: answer ? '' : 'no tool',
                    toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
                });
            },
        }, 'What the workshop sees first, and what is late', targets, { maximumRepairs: 0 });
        strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
        strict_1.default.deepEqual(result.patch, built);
    });

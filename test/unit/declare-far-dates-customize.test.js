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
 * GOING-OUT-1: how far ahead a date lies before a form says so. One distance for
 * a record type is named, changed and taken off again; the words of a date, and the builder form and the scripted AI drafter propose the
 * same member. The descriptor parity rows (change-kind-descriptors.test.ts)
 * cover its registries.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const far_dates_js_1 = require("../../packages/canonical-model/src/far-dates.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const bill_first_design_js_1 = require("../helpers/bill-first-design.js");
const base = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
const EXAMPLE = 'northstar.app:entity.custom_example';
const recordType = {
    kind: 'addRecordType',
    label: 'Example',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
};
const member = { kind: 'declareFarDates', entity: EXAMPLE, days: '90' };
const parse = (input) => {
    const parsed = customization.parseCustomizationPatch(input);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return parsed.patch;
};
const apply = (chain) => customization.applyCustomizationPatches(base, chain.map(parse));
function withExample() {
    const applied = apply([recordType]);
    strict_1.default.equal(applied.status, 'applied');
    return applied.authored;
}
const authored = (chain) => {
    const applied = apply(chain);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    return applied.authored;
};
const without = { kind: 'declareFarDates', entity: EXAMPLE };
(0, node_test_1.default)('a distance is named, changed and taken off again', () => {
    const plain = withExample();
    const named = authored([recordType, member]);
    strict_1.default.deepEqual(named.farDates, [{ entityId: EXAMPLE, days: 90 }]);
    // What is released keeps it.
    strict_1.default.deepEqual((0, index_js_1.normalizeApplicationPackage)(named).farDates, named.farDates);
    const more = authored([recordType, member, { ...member, days: '1825' }]);
    strict_1.default.deepEqual(more.farDates, [{ entityId: EXAMPLE, days: 1825 }]);
    strict_1.default.deepEqual(authored([recordType, member, without]), plain);
    strict_1.default.match(customization.farDatesSentences(plain, named).join(), /more than 90 days ahead; before, after a year \(365 days\)\. It only warns/u);
    strict_1.default.deepEqual(customization.farDatesSentences(named, named), []);
    for (const wrong of [
        [recordType, without],
        [recordType, member, member],
        [{ ...member, entity: 'northstar.app:entity.custom_nothing' }],
        [recordType, { ...member, days: '99999' }],
    ])
        strict_1.default.equal(apply(wrong).code, 'CUSTOMIZE_FAR_DATES_INVALID');
});
(0, node_test_1.default)('a date says how far away it is, and a near one nothing', () => {
    const said = (value, def = {}) => (0, far_dates_js_1.farDateSentence)('Ends at', value, def, EXAMPLE, '2026-12-28');
    strict_1.default.equal(said('2027-12-28'), null, 'a year is not far');
    strict_1.default.equal(said('2027-12-29'), '“Ends at” is 2027-12-29, 366 days from today. That is further away than a year. Check that it is the date you mean.');
    strict_1.default.match(said({ civil: '2207-01-04T09:00' }), /2207-01-04, 65750 days/u);
    strict_1.default.equal(said('2016-01-04'), null, 'what is over is not far ahead');
    strict_1.default.equal(said('soon'), null);
    // An hour the clocks skip is refused by the save, not asked about first.
    const zone = 'America/New_York';
    strict_1.default.equal(said({ civil: '2031-03-09T02:30', zone }), null);
    strict_1.default.match(said({ civil: '2031-03-09T03:30', zone }), /is 2031-03-09/u);
    // The same where the company's calendar gives the zone and the form none.
    const inCompany = (civil) => (0, far_dates_js_1.farDateSentence)('Ends at', { civil }, {}, EXAMPLE, '2026-12-28', zone);
    strict_1.default.equal(inCompany('2031-03-09T02:30'), null);
    strict_1.default.match(inCompany('2031-03-09T03:30'), /is 2031-03-09/u);
    strict_1.default.equal(said(null), null);
    const named = { farDates: [{ entityId: EXAMPLE, days: 90 }] };
    strict_1.default.equal(said('2027-03-28T09:00', named), null);
    strict_1.default.match(said('2027-03-29T09:00', named), /91 days from today\. That is further away than the 90 days your company set\./u);
    // Another record type keeps its year.
    strict_1.default.equal((0, far_dates_js_1.farDateSentence)('Day', '2027-06-01', named, 'other', '2026-12-28'), null);
    // The day is the one of the business, not of the server.
    const late = Date.parse('2026-12-29T03:00:00Z');
    strict_1.default.equal((0, far_dates_js_1.todayIn)('America/Toronto', late), '2026-12-28');
    strict_1.default.equal((0, far_dates_js_1.todayIn)(null, late), '2026-12-29');
});
(0, node_test_1.default)('how many days back goods may be dated: of one record type, or of all', () => {
    const design = (0, bill_first_design_js_1.looseArrivals)((0, bill_first_design_js_1.billFirstDesign)());
    const arrival = (0, bill_first_design_js_1.id)('entity', bill_first_design_js_1.R.arrival);
    const company = 'northstar.app:entity.legal_entity';
    const back = (entity, days) => ({
        kind: 'declareFarDates',
        entity,
        of: 'stockBack',
        ...(days !== undefined && { days }),
    });
    const after = (...chain) => customization.applyCustomizationPatches(design, chain.map(parse));
    const stands = (...chain) => {
        const applied = after(...chain);
        strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
        return applied.authored;
    };
    const limited = stands(back(company, '30'), back(arrival, '0'));
    strict_1.default.equal((0, far_dates_js_1.stockBackDays)(limited, arrival), 0, 'its own counts first');
    strict_1.default.equal((0, far_dates_js_1.stockBackDays)(limited, (0, bill_first_design_js_1.id)('entity', bill_first_design_js_1.D.arrival)), 30);
    strict_1.default.equal((0, far_dates_js_1.stockBackDays)(design, arrival), undefined, 'the engine keeps 7');
    strict_1.default.equal(limited.farDates, undefined, 'no word about dates ahead');
    strict_1.default.deepEqual((0, index_js_1.normalizeApplicationPackage)(limited)
        .stockBack, [
        { entityId: arrival, days: 0 },
        { entityId: company, days: 30 },
    ]);
    strict_1.default.deepEqual(stands(back(arrival, '20'), back(arrival)), design, 'taken off again, nothing is left');
    strict_1.default.deepEqual(customization.farDatesSentences(design, limited), [
        'Every document that brings goods in or sends them back, and has no limit of its own, may be dated up to 30 days back; before, it may be dated up to 7 days back. A closed month stays closed, and who may press the button does not change.',
        '“Reed arrivals” may be dated on no earlier day; before, it may be dated up to 7 days back. A closed month stays closed, and who may press the button does not change.',
    ]);
    const refused = (change, words) => {
        const result = after(change);
        strict_1.default.equal(result.status, 'refused');
        strict_1.default.match(String(result.message), words);
    };
    refused(back((0, bill_first_design_js_1.id)('entity', bill_first_design_js_1.R.paper), '9'), /brings no goods in and sends none back/u);
    refused(back(arrival, '3651'), /at most 3650 days back/u);
    refused(back(company), /it may be dated 7 days back/u);
    refused({ kind: 'declareFarDates', entity: arrival, days: '0' }, /at least 1 day/u);
    // The form and the assistant are offered the same: what moves stock, and all.
    const offers = index_js_2.farDatesKind.targets.offers((0, index_js_1.normalizeApplicationPackage)(design));
    const limits = offers.filter(({ of }) => of);
    strict_1.default.deepEqual(limits.map(({ label }) => label), ['All goods in and back', 'Loose arrivals', 'Reed arrivals']);
    strict_1.default.deepEqual(customization.changeKindFormInput(index_js_2.farDatesKind, limits[2], { days: '30' }), back(arrival, '30'));
});
(0, node_test_1.default)('declareFarDates: the builder form and the AI drafter propose the same member', async () => {
    const definition = (0, index_js_1.normalizeApplicationPackage)(withExample());
    const targets = customization.customizationTargets(definition);
    const offers = customization.changeKindOffers(index_js_2.farDatesKind, targets);
    const index = offers.findIndex((o) => o.entityId === EXAMPLE);
    strict_1.default.ok(index >= 0, 'the builder offers the record type');
    const input = customization.changeKindFormInput(index_js_2.farDatesKind, offers[index], {
        days: '90',
    });
    strict_1.default.deepEqual(input, member);
    const [built] = customization.changeKindMembers(index_js_2.farDatesKind, input, targets);
    const seen = [];
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareFarDates'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const model = {
        modelId: 'declare-far-dates',
        next(request) {
            seen.push(request);
            const answer = answers[seen.length - 1];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `c${String(seen.length)}`, ...answer }] : [],
            });
        },
    };
    const result = await customization.draftPatchFromRequest(model, 'Say so when a date is more than 90 days ahead', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
});

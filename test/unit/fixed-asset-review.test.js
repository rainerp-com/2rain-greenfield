"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const fixed_asset_review_js_1 = require("../../packages/postgres-provider/src/fixed-asset-review.js");
// FIXED-ASSETS-WIRING-1: what the review step of the fixed-asset Tasks shows.
(0, node_test_1.default)('a run review names every asset and what the month does to it', () => {
    strict_1.default.equal((0, fixed_asset_review_js_1.shownRun)('2026-10', [
        {
            assetNumber: 1,
            description: 'Machine',
            currency: 'CAD',
            periodIndex: 2,
            status: 'due',
            shown: '75.00',
        },
        {
            assetNumber: 2,
            description: 'Lathe',
            currency: 'CAD',
            periodIndex: 0,
            status: 'notInService',
            shown: null,
        },
        {
            assetNumber: 3,
            description: 'Van',
            currency: 'CAD',
            periodIndex: 4,
            status: 'posted',
            shown: '50.00',
        },
    ]), 'Depreciation for 2026-10: #1 Machine: 75.00 CAD posts; #2 Lathe: not in service yet; #3 Van: 50.00 CAD already posted');
    strict_1.default.equal((0, fixed_asset_review_js_1.shownRun)('2026-10', []), 'Depreciation for 2026-10: no assets.');
});
(0, node_test_1.default)('the register shows cost, depreciation to date, net value and status', () => {
    strict_1.default.equal((0, fixed_asset_review_js_1.shownRegister)([
        {
            assetNumber: 1,
            description: 'Machine',
            currency: 'CAD',
            costShown: '1000.00',
            accumulatedShown: '225.00',
            netShown: '0.00',
            status: 'disposed',
            inService: '2026-09-01',
            lifeMonths: 12,
        },
    ]), 'Register: #1 Machine (in service 2026-09-01, 12 months): cost 1000.00 CAD, depreciation to date 225.00, net 0.00, disposed');
    strict_1.default.equal((0, fixed_asset_review_js_1.shownRegister)([]), 'Register: no assets yet.');
    strict_1.default.match((0, fixed_asset_review_js_1.shownRegister)(null), /no permission/u);
});
(0, node_test_1.default)('ledger refusals are said in plain words', () => {
    strict_1.default.equal((0, fixed_asset_review_js_1.fixedAssetRefusal)('fixedAsset.assetUnknown: 7'), 'There is no asset number 7 in this company.');
    strict_1.default.equal((0, fixed_asset_review_js_1.fixedAssetRefusal)('fixedAsset.accountUnknown: 1595'), 'There is no account with code 1595 in this company.');
    strict_1.default.equal((0, fixed_asset_review_js_1.fixedAssetRefusal)('fixedAsset.accountsNotSet'), 'Set the fixed asset accounts first.');
    strict_1.default.equal((0, fixed_asset_review_js_1.fixedAssetRefusal)('fixedAsset.somethingNew'), 'This step cannot be reviewed (fixedAsset.somethingNew).');
    strict_1.default.equal((0, fixed_asset_review_js_1.fixedAssetRefusal)('boom'), 'The review could not be read. Try again.');
});
(0, node_test_1.default)('a run review names each unfinished run of the month and how to finish it', () => {
    strict_1.default.equal((0, fixed_asset_review_js_1.shownUnfinished)('2026-09', [
        {
            runId: 'r1',
            confirmedAt: '2026-10-02 09:15 UTC',
            byViewer: true,
            count: 1,
            assetNumbers: [3],
        },
        {
            runId: 'r2',
            confirmedAt: '2026-10-03 10:00 UTC',
            byViewer: false,
            count: 2,
            assetNumbers: [4, null],
        },
    ], 'America/Toronto'), 'A run of 2026-09 confirmed 2 October 2026, 05:15 by you left 1 asset not posted (#3); confirming this review posts them. A run of 2026-09 confirmed 3 October 2026, 06:00 by another person left 2 assets not posted (#4, unnumbered); confirming this review posts them.');
    strict_1.default.equal((0, fixed_asset_review_js_1.shownUnfinished)('2026-09', []), null);
    strict_1.default.equal((0, fixed_asset_review_js_1.shownUnfinished)('2026-09', undefined), null);
});
(0, node_test_1.default)('a due line names the accounts it posts to', () => {
    strict_1.default.equal((0, fixed_asset_review_js_1.shownRun)('2026-10', [
        {
            assetNumber: 1,
            description: 'Machine',
            currency: 'CAD',
            periodIndex: 2,
            status: 'due',
            shown: '75.00',
            expenseCode: '6100',
            accumulatedCode: '1590',
        },
    ]), 'Depreciation for 2026-10: #1 Machine: 75.00 CAD posts (debit 6100, credit 1590)');
});
(0, node_test_1.default)('an in-service month that is closed is refused with the month to use (owner ruling E)', () => {
    strict_1.default.equal((0, fixed_asset_review_js_1.fixedAssetRefusal)('fixedAsset.inServiceClosed: 2026-10'), 'That in-service month is closed or before the books start, so its depreciation could never be posted. Choose an in-service date in 2026-10 or later, or reopen the books first.');
    strict_1.default.match((0, fixed_asset_review_js_1.fixedAssetRefusal)('fixedAsset.depreciationLive'), /Reverse its months first/u);
    strict_1.default.match((0, fixed_asset_review_js_1.fixedAssetRefusal)('fixedAsset.periodSkipped'), /earlier month/u);
    strict_1.default.match((0, fixed_asset_review_js_1.fixedAssetRefusal)('fixedAsset.laterPeriodPosted'), /Reverse those months first/u);
    strict_1.default.match((0, fixed_asset_review_js_1.fixedAssetRefusal)('fixedAsset.disposalDate: 2026-09-01'), /from 2026-09-01 up to today/u);
});

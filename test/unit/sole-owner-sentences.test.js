"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
// SOLE-OWNER-APPROVAL-1: the author's status line, in each case the rule names.
const base = {
    refusalCode: null,
    reviewerAvailable: false,
};
(0, node_test_1.default)('the waiting line says the sole owner can approve it themself (rule 7)', () => {
    strict_1.default.equal((0, customization_service_js_1.staffReviewRequestSentence)({
        ...base,
        status: 'PREPARED',
        selfApprovable: true,
    }), 'Ready on Decisions. You are the only person who can approve changes, so you can approve this yourself; to have a second person check changes, name a reviewer.');
    strict_1.default.equal((0, customization_service_js_1.staffReviewRequestSentence)({ ...base, status: 'PREPARED' }), 'Ready for a reviewer, but nobody else can approve changes yet: the owner names a reviewer first.');
});
(0, node_test_1.default)('a person re-enrolling a lost passkey: the line says to wait or remove them (ruling 3)', () => {
    const sentence = 'Sam is re-enrolling a lost passkey and still counts as a person who can approve changes, so you cannot approve your own change. Wait until they have enrolled again and they can approve it, or remove them as an approver on Decisions.';
    strict_1.default.equal((0, customization_service_js_1.staffReviewRequestSentence)({
        ...base,
        status: 'PREPARED',
        reviewerAvailable: true,
        recoverySentence: sentence,
    }), 'Ready for a reviewer on Decisions. ' + sentence);
    strict_1.default.equal((0, customization_service_js_1.staffReviewRequestSentence)({
        ...base,
        status: 'PREPARED',
        reviewerAvailable: true,
        recoverySentence: null,
    }), 'Ready for a reviewer on Decisions.');
});
(0, node_test_1.default)('the history line says an own approval for ever (rule 6)', () => {
    strict_1.default.match((0, customization_service_js_1.staffReviewRequestSentence)({
        ...base,
        status: 'APPROVED',
        ownApproved: true,
    }), /^Approved by you, its author: .*nobody else checked it\./u);
});
(0, node_test_1.default)('a review refused because stocked units are out says so, and what to press', () => {
    strict_1.default.match((0, customization_service_js_1.staffReviewRequestSentence)({
        ...base,
        status: 'REFUSED',
        refusalCode: 'INTERNAL',
        refusalDetail: 'CUSTOMIZE_STOCK_UNITS_OUT',
    }), /handed over now, and this change removes or changes the stock they move when returned; press Return on each booking/u);
});

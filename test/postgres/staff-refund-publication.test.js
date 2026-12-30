"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-46 (estimate 697 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const staff_customer_credit_js_1 = require("../helpers/staff-customer-credit.js");
// BUILDER-REFUND-PUBLISH-1: a reviewer other than the author approves the
// submitted refund through the existing staff review fixture, and activation
// publishes exactly that design. The active release then binds the refund as
// a receivable debit paid out in cash, applied from the chosen credit, with
// its own operations. A second credit source, published from the same
// receipt blocks under its own name, then refunds under its own names
// through the same Builder steps, leaving the first refund intact.
(0, node_test_1.default)('a reviewed signed-in customer refund publishes bound to its credit, and a second credit source refunds under its own names', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        strict_1.default.ok(f.review);
        const ns = 'northstar.app:';
        const { session, paid } = await (0, staff_customer_credit_js_1.publishCustomerCredit)(f);
        const { visit, builder, handle } = session;
        const publishRefund = async (names) => {
            const page = await visit(builder);
            strict_1.default.equal(page.status, 200);
            const base = (0, staff_preview_client_js_1.field)(page.html, 'previewBase');
            const form = (extra = {}) => new URLSearchParams({
                _csrf: (0, staff_protocol_js_1.csrf)(handle),
                previewBase: base,
                previewLabel: names.label,
                previewRefundCredit: names.credit,
                previewRefundPrefix: names.prefix,
                previewRefundApplication: names.application,
                ...extra,
            });
            const previewed = await visit(builder, form());
            strict_1.default.equal(previewed.status, 200, 'no preview of ' + names.label);
            const saved = await visit(builder, form({ previewSave: (0, staff_preview_client_js_1.field)(previewed.html, 'previewSave') }));
            strict_1.default.equal(saved.status, 200, 'no saved ' + names.label);
            strict_1.default.match(saved.html, /Draft saved for review/u);
            const reviewToken = (0, staff_preview_client_js_1.field)(saved.html, 'previewRefundReview');
            const before = await session.active();
            const sent = await visit(builder, form({ previewRefundReview: reviewToken }));
            strict_1.default.equal(sent.status, 200, 'no submission of ' + names.label);
            strict_1.default.match(sent.html, /Sent for review/u);
            strict_1.default.equal((await session.active()).release, before.release, 'a submitted refund went live before its review');
            const published = await (0, staff_customer_credit_js_1.activateReviewed)(session, reviewToken.split('.')[0]);
            strict_1.default.notEqual(published.release, before.release);
            return published;
        };
        // Read the refund back from the active release alone.
        const published = (definition, names) => {
            const entity = definition.entities.find((e) => e.label === names.label);
            const application = definition.entities.find((e) => e.label === names.application);
            strict_1.default.ok(entity && application, 'not published: ' + names.label);
            const bound = (0, open_item_js_1.bindOpenItems)(definition);
            strict_1.default.equal(bound.status, 'bound');
            const operations = [
                ...(bound.status === 'bound' ? bound.binding.operations : []),
            ];
            const issues = operations.filter(([, binding]) => (0, open_item_js_1.isOpenItemTargetIssue)(binding) &&
                binding.issue.item.entityId === entity.entityId);
            strict_1.default.equal(issues.length, 1, 'no single issue of ' + names.label);
            const [issueId, issue] = issues[0];
            strict_1.default.ok((0, open_item_js_1.isOpenItemTargetIssue)(issue));
            const item = issue.issue.item;
            strict_1.default.deepEqual([item.direction, item.side, item.number.prefix, item.lines], ['receivable', 'debit', names.prefix, undefined], 'the refund is not a line-less receivable debit');
            strict_1.default.deepEqual([
                item.posting?.counterRole.defaultRoleId,
                item.posting?.counterRole.allowedRoleIds,
            ], ['northstar.ledger:role.cash', ['northstar.ledger:role.cash']], 'the refund does not pay out in cash alone');
            const applies = operations.filter(([, binding]) => binding.bindingVersion === 'openItem.apply/v1' &&
                binding.target.entityId === entity.entityId);
            strict_1.default.equal(applies.length, 1, 'no single application into refund');
            const [applyId, apply] = applies[0];
            strict_1.default.ok(apply.bindingVersion === 'openItem.apply/v1');
            strict_1.default.equal(issue.applyOperationId, applyId);
            strict_1.default.deepEqual(issue.apply, apply);
            strict_1.default.equal(apply.source.entityId, names.credit, 'not applied from the chosen credit');
            strict_1.default.equal(apply.application.entityId, application.entityId);
            // The refund's customer is the credit's customer type.
            const customerOf = (relationId) => definition.relations.find((r) => r.relationId === relationId)
                ?.targetEntity.targetId;
            strict_1.default.ok(customerOf(item.counterpartyRelationId));
            strict_1.default.equal(customerOf(item.counterpartyRelationId), customerOf(apply.source.counterpartyRelationId), 'the refund and its credit name different customer types');
            for (const operationId of [issueId, applyId])
                strict_1.default.ok(definition.operations.some((o) => o.operationId === operationId), 'the active release lacks ' + operationId);
            return entity.entityId;
        };
        const first = {
            credit: ns + 'entity.custom_customer_receipt',
            label: 'Customer refund',
            application: 'Refund application',
            prefix: 'RF',
        };
        const afterFirst = await publishRefund(first);
        strict_1.default.notEqual(afterFirst.release, paid.release);
        const firstRefund = published(afterFirst.definition, first);
        // A second credit source, published with the same receipt blocks
        // under its own name, then a second refund with its own names and
        // prefix from it, on the release that now holds the first refund.
        const deposits = await (0, staff_customer_credit_js_1.publishThroughReview)(session, new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            previewBase: (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase'),
            previewLabel: 'Customer deposit',
            previewReceiptTarget: ns + 'entity.custom_customer_bill',
            previewReceiptPrefix: 'DP',
            previewApplication: 'Deposit allocation',
            previewType: 'text',
        }), 'customer deposit');
        await (0, staff_planning_session_js_1.planGrant)(f, deposits.permissions)(ns + 'permission.custom_customer_deposit_read');
        const second = {
            credit: ns + 'entity.custom_customer_deposit',
            label: 'Deposit return',
            application: 'Deposit return application',
            prefix: 'DR',
        };
        strict_1.default.notEqual(first.credit, second.credit);
        const afterSecond = await publishRefund(second);
        strict_1.default.notEqual(afterSecond.release, deposits.release);
        const secondRefund = published(afterSecond.definition, second);
        strict_1.default.notEqual(secondRefund, firstRefund);
        strict_1.default.equal(published(afterSecond.definition, first), firstRefund, 'the second refund changed the first');
    }, { drafts: true });
});

// postgres-suite: postgres-46 (estimate 697 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import type { VersionedNormalizedApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  bindOpenItems,
  isOpenItemTargetIssue,
} from '../../packages/canonical-model/src/open-item.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { planGrant } from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';
import {
  activateReviewed,
  publishCustomerCredit,
  publishThroughReview,
} from '../helpers/staff-customer-credit.js';

// BUILDER-REFUND-PUBLISH-1: a reviewer other than the author approves the
// submitted refund through the existing staff review fixture, and activation
// publishes exactly that design. The active release then binds the refund as
// a receivable debit paid out in cash, applied from the chosen credit, with
// its own operations. A second credit source, published from the same
// receipt blocks under its own name, then refunds under its own names
// through the same Builder steps, leaving the first refund intact.
test('a reviewed signed-in customer refund publishes bound to its credit, and a second credit source refunds under its own names', async () => {
  await withStaffBrowser(
    async (f) => {
      assert.ok(f.review);
      const ns = 'northstar.app:';
      const { session, paid } = await publishCustomerCredit(f);
      const { visit, builder, handle } = session;
      type Names = {
        credit: string;
        label: string;
        application: string;
        prefix: string;
      };
      const publishRefund = async (names: Names) => {
        const page = await visit(builder);
        assert.equal(page.status, 200);
        const base = field(page.html, 'previewBase');
        const form = (extra: Record<string, string> = {}) =>
          new URLSearchParams({
            _csrf: csrf(handle),
            previewBase: base,
            previewLabel: names.label,
            previewRefundCredit: names.credit,
            previewRefundPrefix: names.prefix,
            previewRefundApplication: names.application,
            ...extra,
          });
        const previewed = await visit(builder, form());
        assert.equal(previewed.status, 200, 'no preview of ' + names.label);
        const saved = await visit(
          builder,
          form({ previewSave: field(previewed.html, 'previewSave') }),
        );
        assert.equal(saved.status, 200, 'no saved ' + names.label);
        assert.match(saved.html, /Draft saved for review/u);
        const reviewToken = field(saved.html, 'previewRefundReview');
        const before = await session.active();
        const sent = await visit(
          builder,
          form({ previewRefundReview: reviewToken }),
        );
        assert.equal(sent.status, 200, 'no submission of ' + names.label);
        assert.match(sent.html, /Sent for review/u);
        assert.equal(
          (await session.active()).release,
          before.release,
          'a submitted refund went live before its review',
        );
        const published = await activateReviewed(
          session,
          reviewToken.split('.')[0]!,
        );
        assert.notEqual(published.release, before.release);
        return published;
      };
      // Read the refund back from the active release alone.
      const published = (
        definition: VersionedNormalizedApplicationPackage,
        names: Names,
      ) => {
        const entity = definition.entities.find((e) => e.label === names.label);
        const application = definition.entities.find(
          (e) => e.label === names.application,
        );
        assert.ok(entity && application, 'not published: ' + names.label);
        const bound = bindOpenItems(definition);
        assert.equal(bound.status, 'bound');
        const operations = [
          ...(bound.status === 'bound' ? bound.binding.operations : []),
        ];
        const issues = operations.filter(
          ([, binding]) =>
            isOpenItemTargetIssue(binding) &&
            binding.issue.item.entityId === entity.entityId,
        );
        assert.equal(issues.length, 1, 'no single issue of ' + names.label);
        const [issueId, issue] = issues[0]!;
        assert.ok(isOpenItemTargetIssue(issue));
        const item = issue.issue.item;
        assert.deepEqual(
          [item.direction, item.side, item.number.prefix, item.lines],
          ['receivable', 'debit', names.prefix, undefined],
          'the refund is not a line-less receivable debit',
        );
        assert.deepEqual(
          [
            item.posting?.counterRole.defaultRoleId,
            item.posting?.counterRole.allowedRoleIds,
          ],
          ['northstar.ledger:role.cash', ['northstar.ledger:role.cash']],
          'the refund does not pay out in cash alone',
        );
        const applies = operations.filter(
          ([, binding]) =>
            binding.bindingVersion === 'openItem.apply/v1' &&
            binding.target.entityId === entity.entityId,
        );
        assert.equal(applies.length, 1, 'no single application into refund');
        const [applyId, apply] = applies[0]!;
        assert.ok(apply.bindingVersion === 'openItem.apply/v1');
        assert.equal(issue.applyOperationId, applyId);
        assert.deepEqual(issue.apply, apply);
        assert.equal(
          apply.source.entityId,
          names.credit,
          'not applied from the chosen credit',
        );
        assert.equal(apply.application.entityId, application.entityId);
        // The refund's customer is the credit's customer type.
        const customerOf = (relationId: string) =>
          definition.relations.find((r) => r.relationId === relationId)
            ?.targetEntity.targetId;
        assert.ok(customerOf(item.counterpartyRelationId));
        assert.equal(
          customerOf(item.counterpartyRelationId),
          customerOf(apply.source.counterpartyRelationId),
          'the refund and its credit name different customer types',
        );
        for (const operationId of [issueId, applyId])
          assert.ok(
            definition.operations.some((o) => o.operationId === operationId),
            'the active release lacks ' + operationId,
          );
        return entity.entityId;
      };

      const first = {
        credit: ns + 'entity.custom_customer_receipt',
        label: 'Customer refund',
        application: 'Refund application',
        prefix: 'RF',
      };
      const afterFirst = await publishRefund(first);
      assert.notEqual(afterFirst.release, paid.release);
      const firstRefund = published(afterFirst.definition, first);

      // A second credit source, published with the same receipt blocks
      // under its own name, then a second refund with its own names and
      // prefix from it, on the release that now holds the first refund.
      const deposits = await publishThroughReview(
        session,
        new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: field((await visit(builder)).html, 'previewBase'),
          previewLabel: 'Customer deposit',
          previewReceiptTarget: ns + 'entity.custom_customer_bill',
          previewReceiptPrefix: 'DP',
          previewApplication: 'Deposit allocation',
          previewType: 'text',
        }),
        'customer deposit',
      );
      await planGrant(
        f,
        deposits.permissions,
      )(ns + 'permission.custom_customer_deposit_read');
      const second = {
        credit: ns + 'entity.custom_customer_deposit',
        label: 'Deposit return',
        application: 'Deposit return application',
        prefix: 'DR',
      };
      assert.notEqual(first.credit, second.credit);
      const afterSecond = await publishRefund(second);
      assert.notEqual(afterSecond.release, deposits.release);
      const secondRefund = published(afterSecond.definition, second);
      assert.notEqual(secondRefund, firstRefund);
      assert.equal(
        published(afterSecond.definition, first),
        firstRefund,
        'the second refund changed the first',
      );
    },
    { drafts: true },
  );
});

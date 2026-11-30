import { randomUUID } from 'node:crypto';
import { parsePinnedOperationCatalog } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';
import type { HostedCardGateway } from '../../../packages/runtime/src/hosted-card.js';
import { escapeHtml } from './html.js';

const reviewReasons: Readonly<Record<string, string>> = {
  'card.closedPeriod': 'The accounting period for this capture is closed',
  'card.capturePending': 'Capture received, waiting for settlement',
  'card.retryPending': 'Checking the original checkout',
  'card.sessionKnown': 'Original checkout located',
  'card.uncertainDelivery': 'Checkout delivery could not be confirmed',
  'card.eventChanged': 'The provider sent different details for this event',
  'card.uncorrelated': 'The capture could not be matched to this checkout',
  'card.differentPayment': 'The provider payment differs from the original',
  'card.amountMismatch': 'Captured amount differs from the confirmed balance',
  'card.currencyMismatch':
    'Captured currency differs from the confirmed currency',
  'card.postingDayChanged': 'Capture falls on a different business day',
  'card.releaseChanged': 'The active payment definition changed',
  'card.authorityChanged': 'Collection authority changed',
  'card.revisionChanged': 'The reviewed record changed',
  'card.debtChanged': 'The outstanding balance changed',
  'card.postingChanged': 'The posting preview changed',
  'card.incompatibleBooks':
    'Invoice and receipt have incompatible posting histories',
};
export function hostedReviewReason(reason: string) {
  return (
    reviewReasons[reason] ??
    'Review the original collection and its accounting details'
  );
}

export function hostedBindings(view: RequestRuntimeView, entity: string) {
  return parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).flatMap((op) =>
    'openItem' in op &&
    op.openItem?.bindingVersion === 'openItem.apply/v1' &&
    op.openItem.cardCollection &&
    op.openItem.target.entityId === entity
      ? [{ operation: op.operationId, binding: op.openItem }]
      : [],
  );
}

export async function hostedActions(
  gateway: HostedCardGateway,
  view: RequestRuntimeView,
  company: string,
  record: SemanticRecordDto,
) {
  const bindings = hostedBindings(view, record.entityId);
  if (record.archived) return '';
  const status = await gateway.statuses(view, company, record.recordId);
  const button = (name: string, value: string, title: string, extra = '') =>
    '<form method="post"><input type="hidden" name="cardInvoice" value="' +
    escapeHtml(record.recordId) +
    '">' +
    extra +
    '<button type="submit" name="' +
    name +
    '" value="' +
    escapeHtml(value) +
    '">' +
    escapeHtml(title) +
    '</button></form>';
  if (!bindings.length && !status.length) return '';
  const actions = await Promise.all(
    bindings.map(async (b) => ({
      ...b,
      allowed: await gateway.options(
        view,
        company,
        b.operation,
        record.recordId,
      ),
    })),
  );
  const menu =
    (status.length || actions.some((a) => a.allowed.queue)
      ? button('cardQueue', '1', 'Payment review queue')
      : '') +
    (actions.some((a) => a.allowed.merchant)
      ? button('cardMerchant', '1', 'Enable hosted checkout')
      : '');

  if (status.length)
    return (
      status
        .map((s) => {
          const title = {
            draft: 'Awaiting clerk confirmation',
            confirmed: 'Preparing pay link',
            sending: 'Preparing pay link',
            awaiting: 'Awaiting payment',
            captured: 'Capture received · recording receipt',
            review: 'Payment needs review',
            booked: s.applied
              ? 'Card receipt applied'
              : 'Card receipt unapplied',
          }[s.status];
          return (
            '<p>' +
            title +
            (s.reason ? ' · ' + escapeHtml(hostedReviewReason(s.reason)) : '') +
            (s.number ? ' · ' + escapeHtml(s.number) : '') +
            '</p>' +
            (s.status === 'draft'
              ? '<a href="' +
                escapeHtml(gateway.reviewOrigin + '/decisions') +
                '">Review and confirm payment</a>'
              : '') +
            (s.status === 'awaiting'
              ? button('cardReveal', s.occurrence, 'Show pay link')
              : '')
          );
        })
        .join('') + menu
    );
  return (
    actions
      .filter(({ allowed }) => allowed.prepare)
      .map(({ operation }) =>
        button(
          'cardPrepare',
          operation,
          'Collect by pay link',
          '<input type="hidden" name="cardRevision" value="' +
            String(record.revision) +
            '"><input type="hidden" name="cardKey" value="' +
            randomUUID() +
            '">',
        ),
      )
      .join('') + menu
  );
}

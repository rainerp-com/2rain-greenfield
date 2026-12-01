import { parsePinnedOperationCatalog } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';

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

const knownCurrencies = new Set<string>(Intl.supportedValuesOf('currency'));
export function hostedCaptureAmount(currency: string, minor: string) {
  if (!knownCurrencies.has(currency))
    return currency + ' ' + minor + ' minor units';
  const scale = new Intl.NumberFormat('en', {
    style: 'currency',
    currency,
  }).resolvedOptions().maximumFractionDigits!;
  if (scale === 0) return currency + ' ' + minor;
  const digits = minor.padStart(scale + 1, '0');
  return currency + ' ' + digits.slice(0, -scale) + '.' + digits.slice(-scale);
}

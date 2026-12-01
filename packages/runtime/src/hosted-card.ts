import type { RequestRuntimeView } from './request-runtime-view.js';

export interface HostedCardStatus {
  occurrence: string;
  revealable: boolean;
  status:
    | 'draft'
    | 'confirmed'
    | 'sending'
    | 'awaiting'
    | 'captured'
    | 'review'
    | 'booked';
  reason: string | null;
  minor: string;
  currency: string;
  receipt: string | null;
  application: string | null;
  number: string | null;
  applied: boolean | null;
  journal: string | null;
}
export interface HostedCardGateway {
  options(
    view: RequestRuntimeView,
    company: string,
    operation: string,
    invoice: string,
  ): Promise<{ prepare?: boolean; merchant?: boolean; queue?: boolean }>;
  prepare(
    view: RequestRuntimeView,
    company: string,
    operation: string,
    invoice: string,
    revision: number,
    key: string,
  ): Promise<string>;
  statuses(
    view: RequestRuntimeView,
    company: string,
    invoice: string,
    entity: string,
  ): Promise<HostedCardStatus[]>;
  reveal(
    view: RequestRuntimeView,
    company: string,
    invoice: string,
    occurrence: string,
    entity: string,
  ): Promise<string>;
  queue(
    view: RequestRuntimeView,
    company: string,
    offset?: number,
  ): Promise<
    {
      reference: string;
      inbox: string | null;
      reason: string;
      minor: string;
      currency: string;
      scale: number | null;
    }[]
  >;
  recover(
    view: RequestRuntimeView,
    company: string,
    inbox: string,
  ): Promise<string>;
  proposeMerchant(view: RequestRuntimeView, company: string): Promise<string>;
  readonly reviewOrigin: string;
}

export function hostedCaptureAmount(
  currency: string,
  minor: string,
  scale: number | null,
) {
  if (scale === null) return currency + ' ' + minor + ' minor units';
  if (scale === 0) return currency + ' ' + minor;
  const digits = minor.padStart(scale + 1, '0');
  return currency + ' ' + digits.slice(0, -scale) + '.' + digits.slice(-scale);
}

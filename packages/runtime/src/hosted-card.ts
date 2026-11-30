import type { RequestRuntimeView } from './request-runtime-view.js';

export interface HostedCardStatus {
  occurrence: string;
  status: 'draft' | 'confirmed' | 'sending' | 'awaiting' | 'review' | 'booked';
  reason: string | null;
  minor: string;
  currency: string;
  receipt: string | null;
  application: string | null;
}
export interface HostedCardGateway {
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
  ): Promise<HostedCardStatus[]>;
  reveal(
    view: RequestRuntimeView,
    company: string,
    invoice: string,
    occurrence: string,
  ): Promise<string>;
  queue(
    view: RequestRuntimeView,
    company: string,
  ): Promise<
    {
      reference: string;
      inbox: string | null;
      reason: string;
      minor: string;
      currency: string;
    }[]
  >;
  proposeMerchant(view: RequestRuntimeView, company: string): Promise<string>;
  readonly reviewOrigin: string;
}

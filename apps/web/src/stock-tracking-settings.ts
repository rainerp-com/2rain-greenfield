import type { StockReasonAnswer } from '../../../packages/canonical-model/src/stock-correcting.js';

/** The way to the settings of stock, from each page of Customize that has one. */
export const STOCK_SETTINGS_LINKS =
  '<a href="/?customize=stock-tracking">Lot and serial numbers</a> · <a href="/?customize=stock-tracking#stock-reason">Why stock is corrected</a>';

/** LOT-SERIAL-2: what the owner's lot and serial settings page shows. */
export interface StockTrackingSettings {
  readonly owner: boolean;
  /** Company record id to the instant it was turned on. */
  readonly enabledAt: ReadonlyMap<string, string>;
  readonly refusal: string | null;
  readonly words: {
    readonly label: string;
    readonly confirmation: string;
    readonly screenText: string;
  };
}

/** STOCK-REASON-1: beside it, whether a company asks why stock is corrected. */
export interface StockReasonSettings {
  readonly owner: boolean;
  /** PICK-1: whether a reason without the words can be chosen here. */
  readonly between: boolean;
  readonly companies: ReadonlyMap<
    string,
    {
      readonly answer: StockReasonAnswer;
      /** Who changed it and when, newest first; null for who is not the owner. */
      readonly changes:
        | readonly {
            readonly answer: StockReasonAnswer;
            readonly by: string | null;
            readonly at: string;
          }[]
        | null;
    }
  >;
  readonly refusal: string | null;
  readonly words: {
    readonly label: string;
    readonly screenText: string;
    readonly screenLimits: string;
    readonly between: string;
    readonly shut: string;
    readonly now: Readonly<Record<StockReasonAnswer, string>>;
    readonly press: ByAnswer;
    readonly yes: ByAnswer;
  };
}
type ByAnswer = Readonly<
  Record<StockReasonAnswer, (company: string) => string>
>;
export interface StockReasonChange {
  readonly company: string;
  readonly answer: StockReasonAnswer;
}
/** What the forms of the page send for each answer. */
export const STOCK_REASON_SENT: Readonly<Record<string, StockReasonAnswer>> =
  Object.freeze({ yes: 'told', reason: 'reason', no: 'nothing' });
export const stockReasonSent = (answer: StockReasonAnswer): string =>
  Object.keys(STOCK_REASON_SENT).find(
    (sent) => STOCK_REASON_SENT[sent] === answer,
  )!;

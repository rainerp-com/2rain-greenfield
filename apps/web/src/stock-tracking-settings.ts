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
  readonly companies: ReadonlyMap<
    string,
    {
      readonly asks: boolean;
      /** Who changed it and when, newest first; null for who is not the owner. */
      readonly changes:
        | readonly {
            readonly asks: boolean;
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
    readonly yes: {
      readonly on: (company: string) => string;
      readonly off: (company: string) => string;
    };
  };
}
export interface StockReasonChange {
  readonly company: string;
  readonly asks: boolean;
}

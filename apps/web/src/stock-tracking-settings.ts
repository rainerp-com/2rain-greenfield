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

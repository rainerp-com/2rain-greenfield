/**
 * BILL-TWICE-1: what the page of an arrival says where more of one of its lines
 * is billed than is there: bills from before the rule, or goods that went back
 * after they were billed.
 */
export interface BilledBeyondPage {
  readonly rows: readonly {
    readonly line: string;
    readonly came: string;
    readonly billed: string;
    readonly bills: string;
    readonly why: 'moreThanCame' | 'wentBack' | 'otherUnits';
  }[];
}

const SAID: Readonly<Record<BilledBeyondPage['rows'][number]['why'], string>> =
  {
    moreThanCame:
      'More is billed than came in. Look at these bills: one that bills the same goods again is made void, or the supplier credits it. Nothing was changed by itself.',
    wentBack:
      'Goods went back after they were billed. The supplier owes a credit for them, unless it gave one already that does not say for which goods.',
    otherUnits:
      'Bills of one line are written in different units, so it cannot be told whether more is billed than came in. Compare them by hand.',
  };
/** Each reason once, in words. */
export const billedBeyondSaid = ({ rows }: BilledBeyondPage) =>
  (['moreThanCame', 'wentBack', 'otherUnits'] as const).flatMap((why) =>
    rows.some((one) => one.why === why) ? [SAID[why]] : [],
  );

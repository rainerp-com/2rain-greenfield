/**
 * FIXED-ASSETS-1: the pure arithmetic of a depreciable asset. Money is a whole
 * count of the currency's minor unit (bigint); nothing passes through a float.
 * The SQL engine (migration `fixed_asset_register`) computes the same figures
 * inside its posting transaction; `test/postgres/fixed-assets.test.ts` checks
 * that both agree. Nothing here names a record type or an industry.
 *
 * Straight line over N monthly periods, depreciable amount D = cost - residual:
 *   per      = roundHalfEven(D / N)                         one rounding
 *   period k = min(per, D - per x (k-1))   for k < N        never below residual
 *   period N = D - (sum of periods 1..N-1)                  the remainder
 * so the N periods always total exactly D, no period is negative, and a small
 * D over many periods posts zeros before the final period rather than
 * overshooting.
 *
 * Periods are calendar months. Period 1 is the month the asset is placed in
 * service, depreciated as a full month (owner ruling, see the packet record).
 */

export const FIXED_ASSET_METHODS = Object.freeze(['straightLine'] as const);
export type FixedAssetMethod = (typeof FIXED_ASSET_METHODS)[number];

/** The longest useful life accepted, in months (100 years). */
export const FIXED_ASSET_MAX_LIFE_MONTHS = 1200;

export class FixedAssetRefusal extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export interface DepreciableAsset {
  readonly cost: bigint;
  readonly residual: bigint;
  readonly lifeMonths: number;
  readonly method: FixedAssetMethod;
  /** Civil date YYYY-MM-DD the asset was placed in service. */
  readonly inService: string;
}

function check(asset: DepreciableAsset): bigint {
  if (
    typeof asset.cost !== 'bigint' ||
    typeof asset.residual !== 'bigint' ||
    asset.cost <= 0n ||
    asset.residual < 0n ||
    asset.residual >= asset.cost
  )
    throw new FixedAssetRefusal('fixedAsset.invalidAmounts');
  if (
    !Number.isSafeInteger(asset.lifeMonths) ||
    asset.lifeMonths < 1 ||
    asset.lifeMonths > FIXED_ASSET_MAX_LIFE_MONTHS
  )
    throw new FixedAssetRefusal('fixedAsset.invalidLife');
  if (!FIXED_ASSET_METHODS.includes(asset.method))
    throw new FixedAssetRefusal('fixedAsset.methodUnsupported');
  monthOrdinal(asset.inService);
  return asset.cost - asset.residual;
}

/** Banker's rounding of a non-negative ratio of whole numbers. */
export function roundHalfEvenRatio(numerator: bigint, denominator: bigint) {
  if (numerator < 0n || denominator <= 0n)
    throw new FixedAssetRefusal('fixedAsset.invalidAmounts');
  const q = numerator / denominator;
  const twice = 2n * (numerator % denominator);
  if (twice > denominator) return q + 1n;
  if (twice < denominator) return q;
  return q % 2n === 0n ? q : q + 1n;
}

/** The amount of period k (1-based) of a straight-line schedule. */
export function straightLinePeriod(
  depreciable: bigint,
  lifeMonths: number,
  k: number,
): bigint {
  if (!Number.isSafeInteger(k) || k < 1 || k > lifeMonths)
    throw new FixedAssetRefusal('fixedAsset.periodOutOfLife');
  const n = BigInt(lifeMonths);
  const per = roundHalfEvenRatio(depreciable, n);
  const before = (count: bigint) =>
    per * count > depreciable ? depreciable : per * count;
  if (k < lifeMonths) {
    const left = depreciable - before(BigInt(k - 1));
    return per < left ? per : left;
  }
  return depreciable - before(n - 1n);
}

/** Every period of the schedule; the amounts total exactly cost - residual. */
export function depreciationSchedule(asset: DepreciableAsset): bigint[] {
  const depreciable = check(asset);
  return Array.from({ length: asset.lifeMonths }, (_, i) =>
    straightLinePeriod(depreciable, asset.lifeMonths, i + 1),
  );
}

function monthOrdinal(civil: string): number {
  const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/u.exec(civil);
  if (!match) throw new FixedAssetRefusal('fixedAsset.invalidDate');
  const month = Number(match[2]);
  if (month < 1 || month > 12)
    throw new FixedAssetRefusal('fixedAsset.invalidDate');
  return Number(match[1]) * 12 + month - 1;
}

/** The period index of a month (YYYY-MM or a date in it); may be < 1 or > N. */
export function periodIndexOf(inService: string, month: string): number {
  return monthOrdinal(month) - monthOrdinal(inService) + 1;
}

/** The last civil day of a month given as YYYY-MM or a date in it. */
export function periodEndOf(month: string): string {
  const ordinal = monthOrdinal(month);
  const year = Math.floor(ordinal / 12);
  const m = (ordinal % 12) + 1;
  const last = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return `${String(year).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
}

export interface DisposalLine {
  readonly account: 'asset' | 'accumulated' | 'proceeds' | 'disposal';
  readonly side: 'D' | 'C';
  readonly amount: bigint;
}

/**
 * The disposal entry: remove the whole cost and every unit of accumulated
 * depreciation, book the proceeds, and post the difference (proceeds - net
 * book value) as a gain (credit) or a loss (debit) to the disposal account.
 * Zero lines are omitted; the entry always balances.
 */
export function disposalLines(
  cost: bigint,
  accumulated: bigint,
  proceeds: bigint,
): DisposalLine[] {
  if (cost <= 0n || accumulated < 0n || accumulated > cost || proceeds < 0n)
    throw new FixedAssetRefusal('fixedAsset.invalidAmounts');
  const gain = proceeds - (cost - accumulated);
  const lines: DisposalLine[] = [
    { account: 'asset', side: 'C', amount: cost },
    { account: 'accumulated', side: 'D', amount: accumulated },
    { account: 'proceeds', side: 'D', amount: proceeds },
    {
      account: 'disposal',
      side: gain > 0n ? 'C' : 'D',
      amount: gain < 0n ? -gain : gain,
    },
  ];
  return lines.filter((line) => line.amount > 0n);
}

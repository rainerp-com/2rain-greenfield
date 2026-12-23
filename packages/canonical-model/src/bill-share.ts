/**
 * EVERY-LINKED-1: a line billed in shares. The person types up to which
 * percent of the line's agreed amount is billed; one bill then takes what
 * that comes to, less what the live bills of the line charge already. So the
 * same press twice bills nothing the second time, no cent is lost between
 * bills, and at 100 % the bills are exactly the agreed amount.
 */

/** Percents are counted in ten-thousandths, the scale the claim stores. */
export const SHARE_PERCENT_SCALE = 4;
const PERCENT = 10n ** BigInt(SHARE_PERCENT_SCALE);
const WHOLE = 100n * PERCENT;

/** What the live bills of one line, drafts left out, charge already. */
export interface BilledShares {
  readonly percent: bigint;
  readonly minor: bigint;
  readonly depositMinor: bigint;
}
export const NOTHING_BILLED: BilledShares = {
  percent: 0n,
  minor: 0n,
  depositMinor: 0n,
};

/** One stored share, as `open_item_supplied_by_key_prefix` returns it. */
export interface StoredShare {
  readonly share_percent: string | null;
  readonly share_agreed_minor: string | null;
  readonly share_minor: string | null;
  readonly share_deposit_agreed_minor: string | null;
  readonly share_deposit_minor: string | null;
}
export const billedShares = (rows: readonly StoredShare[]): BilledShares =>
  rows.reduce<BilledShares>(
    (sum, row) => ({
      percent: sum.percent + (percentUnits(row.share_percent) ?? 0n),
      minor: sum.minor + BigInt(row.share_minor ?? '0'),
      depositMinor: sum.depositMinor + BigInt(row.share_deposit_minor ?? '0'),
    }),
    NOTHING_BILLED,
  );

/** A stored percent in ten-thousandths; null when it is blank or no such
 * number (more than four decimals is none). */
export function percentUnits(value: string | null | undefined): bigint | null {
  const match = /^(\d+)(?:\.(\d{1,4})0*)?$/u.exec(value?.trim() ?? '');
  return match
    ? BigInt(match[1]!) * PERCENT +
        BigInt((match[2] ?? '').padEnd(SHARE_PERCENT_SCALE, '0'))
    : null;
}
/** "40", "33.33": for a sentence and for the claim. */
export function percentText(units: bigint): string {
  const rest = String(units % PERCENT)
    .padStart(SHARE_PERCENT_SCALE, '0')
    .replace(/0+$/u, '');
  return `${String(units / PERCENT)}${rest ? `.${rest}` : ''}`;
}

/** That percent of an amount in cents, half a cent up. */
export const shareCents = (minor: bigint, percent: bigint): bigint =>
  (2n * minor * percent + WHOLE) / (2n * WHOLE);

export interface NextShare {
  readonly kind: 'share';
  /** From this percent, to this one. */
  readonly from: bigint;
  readonly percent: bigint;
  readonly agreedMinor: bigint;
  readonly minor: bigint;
  /** Absent for a line without an agreed deposit. */
  readonly deposit?: { readonly agreedMinor: bigint; readonly minor: bigint };
}
export type ShareAnswer =
  | NextShare
  /** Billed up to there already, or nothing to bill up to. */
  | { readonly kind: 'none' }
  | {
      readonly kind: 'refused';
      readonly why:
        | 'percentInvalid'
        | 'aboveWhole'
        | 'belowBilled'
        | 'overbilled'
        | 'depositOverused'
        | 'depositInvalid';
    };

/** What the next bill of a line takes. `agreedMinor` is above zero. */
export function nextShare(
  line: {
    readonly agreedMinor: bigint;
    /** As typed; blank bills nothing. */
    readonly upTo: string | null;
    readonly depositMinor: bigint | null;
  },
  billed: BilledShares,
): ShareAnswer {
  const blank = line.upTo === null || line.upTo.trim() === '';
  if (blank) return { kind: 'none' };
  const upTo = percentUnits(line.upTo);
  if (upTo === null) return { kind: 'refused', why: 'percentInvalid' };
  if (upTo > WHOLE) return { kind: 'refused', why: 'aboveWhole' };
  if (upTo < billed.percent) return { kind: 'refused', why: 'belowBilled' };
  const minor = shareCents(line.agreedMinor, upTo) - billed.minor;
  if (minor < 0n) return { kind: 'refused', why: 'overbilled' };
  if (minor === 0n) return { kind: 'none' };
  if (line.depositMinor !== null && line.depositMinor < 0n)
    return { kind: 'refused', why: 'depositInvalid' };
  // A deposit taken off the line after part of it was used is still counted.
  const agreed = line.depositMinor ?? 0n;
  const depositMinor = shareCents(agreed, upTo) - billed.depositMinor;
  if (depositMinor < 0n) return { kind: 'refused', why: 'depositOverused' };
  return {
    kind: 'share',
    from: billed.percent,
    percent: upTo - billed.percent,
    agreedMinor: line.agreedMinor,
    minor,
    ...(agreed > 0n && {
      deposit: { agreedMinor: agreed, minor: depositMinor },
    }),
  };
}

/** Whether a stored draft share is still what the next bill would take. */
export const sameShare = (row: StoredShare, next: ShareAnswer): boolean =>
  next.kind === 'share' &&
  percentUnits(row.share_percent) === next.percent &&
  row.share_agreed_minor === String(next.agreedMinor) &&
  row.share_minor === String(next.minor) &&
  (row.share_deposit_agreed_minor ?? null) ===
    (next.deposit ? String(next.deposit.agreedMinor) : null) &&
  (row.share_deposit_minor ?? null) ===
    (next.deposit ? String(next.deposit.minor) : null);

/** Cents as people read them: 10,000.00. */
export function shareMoney(minor: bigint): string {
  const sign = minor < 0n ? '-' : '';
  const abs = minor < 0n ? -minor : minor;
  return `${sign}${String(abs / 100n).replace(/\B(?=(\d{3})+$)/gu, ',')}.${String(abs % 100n).padStart(2, '0')}`;
}

/** What the bill line says, in at most `length` characters: the figures are
 * always whole, a long name is shortened. */
export function shareDescription(
  name: string,
  share: NextShare,
  length: number,
): string {
  const figures = `${percentText(share.percent)} % of ${shareMoney(share.agreedMinor)} (${percentText(share.from)} % to ${percentText(share.from + share.percent)} %)${share.deposit && share.deposit.minor > 0n ? `; from the deposit ${shareMoney(share.deposit.minor)}` : ''}`;
  const room = length - figures.length - 2;
  const shown =
    name.length <= room
      ? name
      : room > 8
        ? `${[...name.slice(0, room - 1)].join('').trimEnd()}…`
        : '';
  return shown ? `${shown}: ${figures}` : figures;
}
/** The longest the figures alone can be is asked of the field at compile. */
export const SHARE_TEXT_LENGTH = 120;

/** Why a line cannot be billed as it stands, after its name. */
export function shareRefusal(
  why: Extract<ShareAnswer, { kind: 'refused' }>['why'],
  billed: BilledShares,
): string {
  const done = `${percentText(billed.percent)} % (${shareMoney(billed.minor)})`;
  switch (why) {
    case 'percentInvalid':
      return 'has a percent to bill up to that is not a number from 0 to 100 with at most 4 decimals; correct it and bill again.';
    case 'aboveWhole':
      return `cannot be billed above 100 %. Billed so far: ${done}, so at most ${percentText(WHOLE - billed.percent)} % more.`;
    case 'belowBilled':
      return `is billed up to ${done} already, which is more than it now says. Void a bill of it, or raise the percent.`;
    case 'overbilled':
      return `now comes to less than its bills charge already (${done}). Void a bill of it, or correct the agreed amount.`;
    case 'depositInvalid':
      return 'has a deposit that is not an amount of 0.00 or more; correct it and bill again.';
    case 'depositOverused':
      return `has an agreed deposit that is now less than its bills used already (${shareMoney(billed.depositMinor)}). Void a bill of it, or correct the deposit.`;
  }
}

/** Per line on the record's page: issued bills, drafts named apart. */
export function billedSoFar(
  currency: string | null,
  agreedMinor: bigint,
  issued: BilledShares,
  depositMinor: bigint | null,
  drafted: BilledShares = NOTHING_BILLED,
): string {
  const billed = {
    percent: issued.percent + drafted.percent,
    minor: issued.minor + drafted.minor,
    depositMinor: issued.depositMinor + drafted.depositMinor,
  };
  const money = (minor: bigint) =>
    `${currency ? `${currency} ` : ''}${shareMoney(minor)}`;
  const left = agreedMinor - billed.minor;
  return `Billed so far ${percentText(billed.percent)} %, ${money(billed.minor)}${drafted.minor ? ` (${percentText(drafted.percent)} %, ${money(drafted.minor)} of it on a draft)` : ''}. ${left > 0n ? `At most ${percentText(WHOLE - billed.percent)} % more, ${money(left)}.` : left === 0n ? 'Nothing is left to bill.' : `That is ${money(-left)} more than is agreed.`}${depositMinor || billed.depositMinor ? ` Of the deposit ${money(billed.depositMinor)} of ${money(depositMinor ?? 0n)} is used by these bills.` : ''}`;
}

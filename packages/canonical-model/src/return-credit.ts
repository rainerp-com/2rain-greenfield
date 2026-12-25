/**
 * RETURN-CREDIT-1: how much of one billed line a return gives back. Pure
 * arithmetic, the same for the page, the press and the check at Issue.
 * Quantities are `decimalUnits` (line-stock.ts), amounts are cents.
 */

/** What one credit note already takes back of one invoice line. */
export interface LineCreditTaken {
  /** What it says came back; null on a credit that states only an amount: that
   * is money, and settles no goods (`amountCreditSentence`). */
  readonly quantity: bigint | null;
  readonly cents: bigint;
  /** When it was issued, as text that sorts; empty for an open draft. */
  readonly issued?: string;
}

/** One invoice line that bills the record's line, the newest invoice first. */
export interface BilledLine {
  readonly lineId: string;
  readonly invoiceId: string;
  /** How many it billed; null when that is not known any more. */
  readonly quantity: bigint | null;
  readonly cents: bigint;
  /**
   * BILL-TAKEN-1: what the one slip line it bills still has out. Such a line
   * is credited for what came back of ITS slip, also when the goods left again
   * on another slip, because that slip is billed by itself. Absent on a line
   * that bills the record's line whole.
   */
  readonly out?: bigint;
  /** Issued credits and open drafts, whichever way they were made. */
  readonly credits: readonly LineCreditTaken[];
}

export interface LineCreditDue {
  readonly lineId: string;
  readonly invoiceId: string;
  /** How many of it were credited before: the first of these is the next one. */
  readonly before: bigint;
  readonly quantity: bigint;
  readonly cents: bigint;
  /** What the goods were billed at. */
  readonly full: bigint;
}

/** The part of `cents` due for the first `part` of `whole`, half up, as
 * `stock_part_minor` counts it (0231): the last part takes exactly the rest. */
const upTo = (cents: bigint, whole: bigint, part: bigint) =>
  (2n * cents * part + whole) / (2n * whole);

/** The cents of `part` more after `before`, of a line that billed `whole`. */
export const partOfLine = (
  cents: bigint,
  whole: bigint,
  before: bigint,
  part: bigint,
) => upTo(cents, whole, before + part) - upTo(cents, whole, before);

/** An open draft comes after everything that is issued. */
const at = (credit: LineCreditTaken) => credit.issued || '~';
const inOrder = (left: LineCreditTaken, right: LineCreditTaken) =>
  at(left) < at(right) ? -1 : at(left) > at(right) ? 1 : 0;

/** CN-2 is `lowered` by cents that CN-1 (`by`) had given back before it. */
export interface LoweredCredit<Credit> {
  readonly lowered: Credit;
  readonly by: Credit;
  readonly cents: bigint;
}

/**
 * Which credits by quantity took less than their goods were billed at because
 * an amount without a quantity stood on the record's line already, on
 * whichever of its invoices. An amount is used by the credits issued after it,
 * the oldest first, once. One cent is rounding, not a lowered credit.
 */
export function loweredCredits<Credit extends LineCreditTaken>(
  billed: readonly (Omit<BilledLine, 'credits'> & {
    readonly credits: readonly Credit[];
  })[],
): readonly LoweredCredit<Credit>[] {
  const open = billed
    .flatMap((line) => line.credits.filter((c) => c.quantity === null))
    .sort(inOrder)
    .map((credit) => ({ credit, left: credit.cents }));
  if (!open.length) return [];
  const short = billed.flatMap((line) => {
    let before = 0n;
    if (line.quantity === null || line.quantity <= 0n) return [];
    const whole = line.quantity;
    return line.credits
      .filter((c) => c.quantity !== null && c.quantity > 0n)
      .sort(inOrder)
      .map((credit) => {
        const upto = min(before + credit.quantity!, whole);
        const full =
          upTo(line.cents, whole, upto) - upTo(line.cents, whole, before);
        before = upto;
        return { credit, cents: full - credit.cents };
      });
  });
  const found: LoweredCredit<Credit>[] = [];
  for (const one of short.sort((a, b) => inOrder(a.credit, b.credit))) {
    if (one.cents <= 1n) continue;
    let need = one.cents;
    for (const amount of open) {
      if (at(amount.credit) >= at(one.credit)) continue;
      const cents = min(need, amount.left);
      if (cents <= 0n) continue;
      amount.left -= cents;
      need -= cents;
      found.push({ lowered: one.credit, by: amount.credit, cents });
    }
  }
  return found;
}

/**
 * What each amount without a quantity still has that lowered no credit yet,
 * the oldest first; `used` when some of it did. The one answer for the credit
 * button, the billing button and the order's page: while something is left,
 * nobody is asked for more credit as if it were not there.
 */
export function openAmounts<Credit extends LineCreditTaken>(
  billed: Parameters<typeof loweredCredits<Credit>>[0],
): readonly {
  readonly credit: Credit;
  readonly left: bigint;
  readonly used: boolean;
}[] {
  const lowered = loweredCredits(billed);
  return billed
    .flatMap((line) => line.credits.filter((c) => c.quantity === null))
    .sort(inOrder)
    .map((credit) => {
      const used = lowered
        .filter((pair) => pair.by === credit)
        .reduce((sum, pair) => sum + pair.cents, 0n);
      return { credit, left: credit.cents - used, used: used > 0n };
    });
}

/** A credit by quantity whose own bill line had too little left for it. */
export interface UnplacedCredit<Credit> {
  readonly credit: Credit;
  readonly lineId: string;
  /** Still owed to the customer: no credit has given it. */
  readonly cents: bigint;
  /** What another bill line had given back of it before. */
  readonly given: readonly { readonly by: Credit; readonly cents: bigint }[];
  /** What stands on this bill line and was taken off goods of another. */
  readonly because: readonly {
    readonly by: Credit;
    readonly cents: bigint;
    readonly lineId: string;
  }[];
  /** The bill lines that can still give it, those of `because` first. */
  readonly on: readonly { readonly lineId: string; readonly cents: bigint }[];
}

/**
 * Which credits by quantity gave less than their goods were billed at because
 * their bill line had no more: an amount that stands on it was taken off goods
 * of another bill line. What a person kept back by hand is not told here, and
 * neither is what an amount given since makes good.
 */
export function unplacedCredits<Credit extends LineCreditTaken>(
  billed: Parameters<typeof loweredCredits<Credit>>[0],
): readonly UnplacedCredit<Credit>[] {
  if (billed.some((line) => line.quantity === null || line.quantity <= 0n))
    return [];
  const pairs = loweredCredits(billed);
  const lineOf = new Map(
    billed.flatMap((line) =>
      line.credits.map((c) => [c, line.lineId] as const),
    ),
  );
  const room = new Map<string, bigint>();
  let missing = 0n;
  const short = billed
    .flatMap((line) => {
      const whole = line.quantity!;
      let [before, gave] = [0n, 0n];
      const found = [...line.credits].sort(inOrder).flatMap((credit) => {
        const left = above0(line.cents - gave);
        gave += credit.cents;
        if (credit.quantity === null || credit.quantity <= 0n) return [];
        const upto = min(before + credit.quantity, whole);
        const full =
          upTo(line.cents, whole, upto) - upTo(line.cents, whole, before);
        before = upto;
        const own = pairs.filter((pair) => pair.lowered === credit);
        const sum = (of: typeof own) => of.reduce((n, p) => n + p.cents, 0n);
        const here = own.filter(({ by }) => lineOf.get(by) === line.lineId);
        let over = above0(full - left - sum(here));
        const given = own.flatMap((pair) => {
          const cents = here.includes(pair) ? 0n : min(pair.cents, over);
          over -= cents;
          return cents > 0n ? [{ by: pair.by, cents }] : [];
        });
        const cents = above0(min(over, full - credit.cents - sum(own)));
        return cents > 0n || given.length
          ? [{ credit, lineId: line.lineId, cents, given }]
          : [];
      });
      room.set(line.lineId, above0(line.cents - gave));
      missing += upTo(line.cents, whole, before) - gave;
      return found;
    })
    .sort((a, b) => inOrder(a.credit, b.credit));
  // An amount given after such a credit makes it good.
  const [first] = short;
  const loose = openAmounts(billed)
    .filter(({ credit }) => first && at(credit) > at(first.credit))
    .reduce((sum, { left }) => sum + left, 0n);
  let rest = min(missing, short.reduce((sum, s) => sum + s.cents, 0n) - loose);
  return short
    .reverse()
    .map((one) => {
      const cents = above0(min(one.cents, rest));
      rest -= cents;
      const because: { by: Credit; cents: bigint; lineId: string }[] = [];
      for (const pair of pairs) {
        const lineId = lineOf.get(pair.lowered)!;
        if (lineOf.get(pair.by) !== one.lineId || lineId === one.lineId)
          continue;
        const had = because.find(
          (b) => b.by === pair.by && b.lineId === lineId,
        );
        if (had) had.cents += pair.cents;
        else because.push({ by: pair.by, cents: pair.cents, lineId });
      }
      let need = cents;
      const on = [
        ...new Set([...because.map((b) => b.lineId), ...room.keys()]),
      ].flatMap((lineId) => {
        const part = min(need, room.get(lineId)!);
        if (part <= 0n) return [];
        need -= part;
        room.set(lineId, room.get(lineId)! - part);
        return [{ lineId, cents: part }];
      });
      return { ...one, cents, because, on };
    })
    .filter((one) => one.cents > 0n || one.given.length > 0)
    .reverse();
}

/**
 * The open drafts that must be issued or removed before anything more of the
 * line is drafted, on any invoice: an amount without a quantity, which may
 * still go, and a credit that an amount lowered. That one's cents were fixed
 * when it was drafted; which credit an amount lowered is told by the order of
 * issue, so a second draft issued first would leave the first too low and
 * nothing would say why.
 */
export function waitingDrafts<Credit extends LineCreditTaken>(
  billed: Parameters<typeof loweredCredits<Credit>>[0],
): readonly Credit[] {
  const lowered = new Set(loweredCredits(billed).map((pair) => pair.lowered));
  return billed.flatMap((line) =>
    line.credits.filter(
      (c) => !c.issued && (c.quantity === null || lowered.has(c)),
    ),
  );
}

const min = (left: bigint, right: bigint) => (left < right ? left : right);
const above0 = (value: bigint) => (value > 0n ? value : 0n);

/**
 * What is still to credit of `returned`, on the newest invoice first and on
 * each at most what it billed less what was credited. What is `out` with the
 * customer now is never credited: goods that came back and were sent again
 * stand on the bill they were on (`outAgain`). `unbilled` is what came back
 * and no invoice line has room for; `unknown` that a billed quantity cannot be
 * told, and then nothing is worked out.
 *
 * Money is counted for the record's line as if its invoices were one: what all
 * its credits took above what the credited goods were billed at (`open`) is
 * taken off once, first on the invoice it stands on, then on the next one
 * proposed. No invoice line gives more than it has left; what none of those
 * proposed can give is not dropped but told (`rest`).
 */
export function returnedCredits<Credit extends LineCreditTaken>(
  moved: { readonly returned: bigint; readonly out: bigint },
  billed: Parameters<typeof loweredCredits<Credit>>[0],
):
  | { readonly status: 'unknown' }
  | {
      readonly status: 'known';
      readonly due: readonly LineCreditDue[];
      readonly credited: bigint;
      readonly unbilled: bigint;
      readonly outAgain: bigint;
      /** What the credited goods were billed at, and what credits took. */
      readonly worth: bigint;
      readonly taken: bigint;
      /** Taken above that: it lowers what is proposed, once. */
      readonly open: bigint;
      /** Credits their own bill line could not give whole; `credit` is null
       * for one that is proposed here. */
      readonly rest: readonly (Omit<UnplacedCredit<Credit>, 'credit'> & {
        readonly credit: Credit | null;
      })[];
      /** While there is one, nothing of `due` is drafted (`waitingDrafts`). */
      readonly waits: readonly Credit[];
    } {
  if (billed.some((line) => line.quantity === null || line.quantity <= 0n))
    return { status: 'unknown' };
  const lines = billed.map((line) => {
    const quantity = line.quantity!;
    const before = line.credits.reduce(
      (sum, credit) => sum + (credit.quantity ?? 0n),
      0n,
    );
    return { ...line, quantity, before };
  });
  const credited = lines.reduce((sum, line) => sum + line.before, 0n);
  const room = lines.reduce(
    (sum, line) => sum + above0(line.quantity - line.before),
    0n,
  );
  const back = above0(moved.returned - credited);
  /** What came back of the slip a line bills, less what is credited of it. */
  const ofSlip = (line: (typeof lines)[number]) =>
    above0(line.quantity - line.before - line.out!);
  const bySlip = lines.some((line) => line.out !== undefined);
  const onBill = bySlip
    ? lines.reduce((sum, line) => sum + ofSlip(line), 0n)
    : min(back, room);
  let left = bySlip ? onBill : min(onBill, above0(room - moved.out));
  const outAgain = onBill - left;
  const parts = lines.map((line) => {
    const before = min(line.before, line.quantity);
    const quantity = bySlip ? ofSlip(line) : min(left, line.quantity - before);
    left -= quantity;
    const taken = line.credits.reduce((sum, credit) => sum + credit.cents, 0n);
    const worth = upTo(line.cents, line.quantity, before);
    const full = partOfLine(line.cents, line.quantity, before, quantity);
    return {
      line,
      quantity,
      full,
      taken,
      worth,
      cents: full,
      room: above0(line.cents - taken),
    };
  });
  const total = (of: 'taken' | 'worth') =>
    parts.reduce((sum, part) => sum + part[of], 0n);
  const open = above0(total('taken') - total('worth'));
  // Money taken off before, for these goods or not, is never given twice.
  let lower = open;
  const lowered = (part: (typeof parts)[number], most: bigint) => {
    const cents = min(min(most, part.cents), lower);
    part.cents -= cents;
    lower -= cents;
  };
  for (const part of parts) lowered(part, above0(part.taken - part.worth));
  for (const part of parts) lowered(part, part.cents);
  // What one invoice line cannot give any more, another one of it does.
  let over = 0n;
  for (const part of parts) {
    const cents = min(part.cents, part.room);
    over += part.cents - cents;
    part.cents = cents;
  }
  for (const part of parts) {
    if (part.quantity <= 0n) continue;
    const cents = min(over, part.room - part.cents);
    part.cents += cents;
    over -= cents;
  }
  // The same question as for issued credits, asked as if these stood already.
  const proposed = new Map(
    parts.flatMap(({ line, quantity, cents }) =>
      quantity > 0n ? [[line.lineId, { quantity, cents } as Credit]] : [],
    ),
  );
  const rest = unplacedCredits(
    billed.map((line) => ({
      ...line,
      credits: line.credits.concat(proposed.get(line.lineId) ?? []),
    })),
  ).map((one) => ({
    ...one,
    credit: one.credit === proposed.get(one.lineId) ? null : one.credit,
  }));
  return {
    status: 'known',
    due: parts.flatMap(({ line, quantity, cents, full }) =>
      quantity > 0n
        ? [
            {
              lineId: line.lineId,
              invoiceId: line.invoiceId,
              before: line.before,
              quantity,
              cents,
              full,
            },
          ]
        : [],
    ),
    credited,
    unbilled: above0(back - onBill),
    outAgain,
    worth: total('worth'),
    taken: total('taken'),
    open,
    rest,
    waits: waitingDrafts(billed),
  };
}

/**
 * What of `due` a press may draft now. A bill with an open draft gets no second
 * one (`openOn`), and the others wait with it while a draft of the line is one
 * of `waits`, or while that bill is to give what another one cannot: drafted
 * without it, that other one would be too low.
 */
export function draftableNow(
  worked: {
    readonly due: readonly LineCreditDue[];
    readonly waits: readonly unknown[];
  },
  openOn: (invoiceId: string) => boolean,
): { readonly held: boolean; readonly due: readonly LineCreditDue[] } {
  const held =
    worked.due.length > 0 &&
    (worked.waits.length > 0 ||
      worked.due.some((one) => openOn(one.invoiceId) && one.cents > one.full));
  return {
    held,
    due: held ? [] : worked.due.filter((one) => !openOn(one.invoiceId)),
  };
}

/**
 * Which goods the way out of an amount without a quantity speaks of. `taken`:
 * the amounts are taken off them, on its own bill or on another one, so it may
 * have been for them. `left`: their bill has money left to credit, so they are
 * credited beside a price reduction. Goods the amounts are not taken off yet
 * are named as well where a bill cannot give all of its own goods while others
 * of it stay out: what is too much there is taken off them next, and by then
 * the amount counts as used and nothing would say so.
 */
export function goodsOfAmount<Due extends LineCreditDue>(
  invoiceLineId: string,
  drafted: readonly Due[],
  billed: readonly BilledLine[],
): readonly (Due & { readonly taken: boolean; readonly left: boolean })[] {
  const own = drafted.find((due) => due.lineId === invoiceLineId);
  const asked = drafted.map((due) => {
    const line = billed.find((one) => one.lineId === due.lineId)!;
    const room =
      line.cents - line.credits.reduce((sum, one) => sum + one.cents, 0n);
    return {
      ...due,
      taken: !own || due === own || due.full > due.cents,
      left: room > 0n,
      short: room < due.full && due.before + due.quantity < line.quantity!,
    };
  });
  const next = asked.some(({ short }) => short);
  return asked
    .filter(({ taken, left }) => taken || (next && left))
    .sort(
      (a, b) =>
        Number(b.lineId === invoiceLineId) - Number(a.lineId === invoiceLineId),
    );
}

/**
 * BATCH-261: the goods that an amount which lowered a credit before is still
 * taken off, where goods of another bill are among them. They came back later:
 * whoever gave a price reduction credits them by quantity as well. On its own
 * bill alone nothing is named, because voiding is no way out any more.
 */
export function goodsOfUsedAmount<Due extends LineCreditDue>(
  invoiceLineId: string,
  drafted: readonly Due[],
  billed: readonly BilledLine[],
): readonly Due[] {
  const goods = goodsOfAmount(invoiceLineId, drafted, billed).filter(
    (due) => due.left && due.full > due.cents,
  );
  return goods.some((due) => due.lineId !== invoiceLineId) ? goods : [];
}

/** What a page says and offers about crediting what came back of one record. */
export interface ReturnCreditOffer {
  /** Absent on a credit for time not used (CREDIT-AHEAD-1). */
  readonly takeOperationId?: string;
  readonly operationId: string;
  readonly label: string;
  /** The record the button is pressed on; its return's page names it too. */
  readonly entityId: string;
  readonly recordId: string;
  readonly recordName: string;
  readonly offered: boolean;
  readonly notes: readonly string[];
}

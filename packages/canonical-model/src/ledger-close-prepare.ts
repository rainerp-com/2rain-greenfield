/**
 * CLOSE-2: "Prepare close" (GL-CLOSE-FX design section 6, AI). From the close
 * review the ledger answers, gather what blocks closing the books through a
 * day and propose how to clear it; propose the person items a close usually
 * needs; and, when nothing blocks, propose the exact inputs of the "Close
 * books through" Task. It decides nothing and changes nothing: the person
 * (or the assistant, for the person) reads it, and only a person confirms a
 * Close, which the ledger re-checks under its lock. The assistant never
 * closes: Close is confirmation-class (humanRequired).
 */

/** One declared check as the readiness block answers it (structural). */
export interface PrepareCheck {
  readonly key: string;
  readonly label: string;
  readonly mode: 'required' | 'acknowledgeable' | 'shown';
  readonly status: 'pass' | 'fail' | 'unknown';
  readonly count: number | null;
  readonly exceptions: readonly unknown[];
  readonly detail: Readonly<Record<string, unknown>>;
}

export interface PrepareItem {
  readonly label: string;
  readonly done: boolean;
  readonly withdrawn: boolean;
}

/** CLOSE-1's own checks, as the close review returns them. */
export interface PrepareFindings {
  readonly from: string;
  readonly through: string;
  readonly coverage: 'known' | 'tooMany' | 'unknown';
  readonly exceptionCount: number | null;
  readonly digest: string | null;
  readonly projection: 'ok' | 'mismatch' | 'tooLarge';
  readonly reversalsDue: number;
}

export interface PrepareInput {
  readonly through: string;
  readonly closedThrough: string | null;
  readonly today: string;
  /** Null when the day is not after the books' closed-through date. */
  readonly findings: PrepareFindings | null;
  readonly checks: readonly PrepareCheck[];
  readonly checksDigest: string | null;
  readonly items: readonly PrepareItem[];
}

export interface PrepareStep {
  /** `blocks`: Close refuses; `acknowledge`: Close refuses unless the digest is typed; `note`: evidence only. */
  readonly kind: 'blocks' | 'acknowledge' | 'note';
  readonly what: string;
  readonly how: string;
}

export interface PreparedClose {
  readonly steps: readonly PrepareStep[];
  /** The person items proposed for this period (none already on it). */
  readonly proposedItems: readonly string[];
  /** The "Close books through" Task's inputs, when nothing blocks. */
  readonly closeInputs: {
    readonly date: string;
    readonly expectedPrior: string;
    readonly acknowledged: string;
    readonly acknowledgedChecks: string;
  } | null;
}

/** Items a small business's month end usually needs (the person edits them). */
export const PROPOSED_CLOSE_ITEMS = Object.freeze([
  'Bank and card accounts reconciled to their statements',
  'Supplier statements compared with supplier balances',
  'Bills received but not yet entered reviewed for accruals',
  'Sales tax return figures reviewed',
] as const);

/** A whole count of minor units, shown in the currency's decimals. */
function money(minor: string, exponent: number | undefined): string {
  if (!/^-?\d+$/u.test(minor) || exponent === undefined) return minor;
  const negative = minor.startsWith('-');
  const digits = (negative ? minor.slice(1) : minor).padStart(
    exponent + 1,
    '0',
  );
  return (
    (negative ? '-' : '') +
    (exponent
      ? `${digits.slice(0, -exponent)}.${digits.slice(-exponent)}`
      : digits)
  );
}

function checkSteps(check: PrepareCheck): PrepareStep[] {
  if (check.mode === 'shown' || check.status === 'pass') return [];
  if (check.status === 'unknown')
    return [
      {
        kind: 'blocks',
        what: `${check.label}: could not be read`,
        how: 'Close refuses until this check can be read; it is never acknowledgeable. Check that the documents it reads are in the release, then review again.',
      },
    ];
  const kind = check.mode === 'required' ? 'blocks' : 'acknowledge';
  const acknowledge =
    kind === 'acknowledge'
      ? ' Or, if you accept it as it is, type the checks digest in "Acknowledged check exceptions".'
      : '';
  if (check.key === 'receivablesTieOut' || check.key === 'payablesTieOut') {
    const minor = (check.detail.minorUnits ?? {}) as Record<string, number>;
    const side =
      check.key === 'receivablesTieOut'
        ? ['receivables control account', 'customer balances']
        : ['payables control account', 'supplier balances'];
    return check.exceptions.map((row) => {
      const [currency, control, subledger] = Array.isArray(row)
        ? row.map(String)
        : ['', '', ''];
      const unit = minor[currency!];
      return {
        kind,
        what: `${currency}: ${side[0]} ${money(control!, unit)}, ${side[1]} ${money(subledger!, unit)}`,
        how: `Find the difference of ${money(String(BigInt(control!) - BigInt(subledger!)), unit)}: an item whose balance no longer matches what it posted, or an application to a document that posted nothing. Correct it, then review again.${acknowledge}`,
      };
    });
  }
  if (check.key === 'heldPostings')
    return [
      {
        kind,
        what: `${check.count} stock receipt(s) dated on or before the close date have their journal held`,
        how: `Release each held receipt on an open day (its journal posts there), then review again.${acknowledge}`,
      },
    ];
  return [
    {
      kind,
      what: `${check.label}: ${check.count} found`,
      how: `Clear what the check lists, then review again.${acknowledge}`,
    },
  ];
}

/** Gather what blocks the close and propose how to clear it. */
export function prepareClose(input: PrepareInput): PreparedClose {
  const steps: PrepareStep[] = [];
  const findings = input.findings;
  if (!findings)
    return {
      steps: [
        {
          kind: 'blocks',
          what: `The books are already closed through ${input.closedThrough}`,
          how: 'Choose a later day to close through, or reopen the books with a reason first.',
        },
      ],
      proposedItems: [],
      closeInputs: null,
    };
  if (input.through >= input.today)
    steps.push({
      kind: 'blocks',
      what: `${input.through} is not before today (${input.today})`,
      how: 'The books close through a past day only. Choose an earlier day.',
    });
  if (findings.coverage === 'unknown')
    steps.push({
      kind: 'blocks',
      what: 'The count of documents missing from the books did not answer',
      how: 'Close refuses until the count answers; unknown coverage is never acknowledgeable. Try again later, or narrow the period.',
    });
  else if (findings.coverage === 'tooMany')
    steps.push({
      kind: 'blocks',
      what: `${findings.exceptionCount} issued documents have no journal entry`,
      how: 'A close acknowledges at most 1000. Post or void documents (or close an earlier day) until at most 1000 remain.',
    });
  else if (findings.exceptionCount && findings.digest)
    steps.push({
      kind: 'acknowledge',
      what: `${findings.exceptionCount} issued document(s) have no journal entry`,
      how: `Post or void each one, then review again. Or, if you accept them as they are, type ${findings.digest} in "Acknowledged missing documents".`,
    });
  if (findings.projection !== 'ok')
    steps.push({
      kind: 'blocks',
      what: 'Account balances differ from their journal lines',
      how: 'This is never acknowledgeable: the books need repair before they can close. Ask for support.',
    });
  if (findings.reversalsDue > 0)
    steps.push({
      kind: 'blocks',
      what: `${findings.reversalsDue} scheduled reversal(s) are due on or before ${input.through} and not posted`,
      how: 'Let them post (a held one posts once the month it is dated in is open), then review again.',
    });
  for (const check of input.checks) steps.push(...checkSteps(check));
  for (const item of input.items)
    if (!item.done && !item.withdrawn)
      steps.push({
        kind: 'note',
        what: `Your item "${item.label}" is not ticked`,
        how: 'Tick it when done, or withdraw it. Items are evidence; they never stop or allow a close on their own.',
      });
  const present = new Set(input.items.map((item) => item.label));
  const proposedItems = PROPOSED_CLOSE_ITEMS.filter(
    (label) => !present.has(label),
  );
  const blocked = steps.some((step) => step.kind === 'blocks');
  return {
    steps,
    proposedItems,
    closeInputs: blocked
      ? null
      : {
          date: input.through,
          expectedPrior: input.closedThrough ?? '',
          acknowledged: findings.digest ?? '',
          acknowledgedChecks: input.checksDigest ?? '',
        },
  };
}

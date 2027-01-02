/**
 * PICK-2, first half: a journal that is typed by hand, and its opposite, as a
 * small core and choices (`act-behavior.ts`) that give what happens today. It is
 * reached from tests alone: no engine, page or company meets it yet.
 *
 * It ends at the same Post as today, whose guards stay whole: rights, both sides
 * the same, closed months, accounts in use, once only. Those are stated already,
 * in `config-blocks-books.ts`, and are not said again here. What stands here is
 * what a person is asked, what is filled in, and what is refused for having no
 * place. It knows no record type: the released design says which one is a journal
 * and what its lines can be booked for.
 */
import {
  completeAct,
  heldBehaviors,
  type ActContract,
  type ActValue,
  type BehaviorValues,
  type ChosenBehaviors,
} from '../../canonical-model/src/act-behavior.js';
import { onceBegun } from '../../canonical-model/src/config-blocks-books.js';
import {
  BOOKS_BEGUN,
  BOOKS_SETTING,
} from '../../canonical-model/src/config-blocks-papers.js';
import { CURRENCY_CAPABILITY_IDS } from '../../canonical-model/src/currency-capabilities.js';
import { JOURNAL_ENGINE } from '../../canonical-model/src/journal-engine.js';
import { relationLinkLabel } from '../../canonical-model/src/link-label.js';
import {
  active,
  rows,
  target,
  type Json,
} from '../../canonical-model/src/record-fact.js';

/** What the record writer says of a box that is left empty. */
const EMPTY = 'MODULE_REQUIRED_FIELD_MISSING';
/** What it says of a day that there is not. */
const NO_DAY = 'MODULE_FIELD_VALUE_INVALID';
/** And what the gateway says where a yes names no day. */
const NO_YES = 'SEMANTIC_OPERATION_CONFIRMATION_REQUIRED';
/** A day that there is, as it is written. */
export const isDay = (value: unknown): value is string => {
  // There was no year 0, and a database says so in words of its own.
  if (typeof value !== 'string' || !/^(?!0000)\d{4}-\d{2}-\d{2}$/u.test(value))
    return false;
  const at = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(at) && new Date(at).toISOString().startsWith(value);
};
const named = { from: [], mayFail: false } as const;
const must = (value: string) => ({ value, must: true });

// ------------------------------------------------------- what a design says

/** The journal of a design, by the names of its own fields and links. */
export interface JournalDesign {
  readonly operationId: string;
  /** The type of its header, which is part of a posted journal's identity. */
  readonly sourceTypeId: string;
  /** What a line can be booked for, by the link that says it. */
  readonly bookedFor: readonly {
    readonly relationId: string;
    readonly label: string;
  }[];
  /** Whether the journal has a box for the day of its own opposite. */
  readonly namesItsDay: boolean;
}
/** Null where nothing of this design is described here: a journal whose lines
 * say a sales tax, or whose own page says what all its lines are booked for, and
 * a design with more than one kind of journal. */
export function journalOf(design: unknown): JournalDesign | null {
  const [post, another] = rows(design, 'operations').filter(
    (op) =>
      active(op) &&
      (op.documentPosting as Json | undefined)?.engine === JOURNAL_ENGINE,
  );
  if (!post || another) return null;
  const binding = post.documentPosting as Json;
  const marks = [
    ...((binding.dimensions as Json[] | undefined) ?? []),
    ...(binding.costObject ? [binding.costObject as Json] : []),
  ];
  if (
    binding.handTax !== undefined ||
    marks.some(
      ({ scope, otherwise }) => scope !== 'line' || otherwise !== undefined,
    )
  )
    return null;
  return {
    operationId: String(post.operationId),
    sourceTypeId: String((binding.header as Json).entity),
    bookedFor: marks.map(({ relationId }) => ({
      relationId: String(relationId),
      label: relationLinkLabel(design as Json, String(relationId)),
    })),
    namesItsDay: (binding.roles as Json).reverseOn !== undefined,
  };
}

// --------------------------------------------------------------- the journal

/** A value that somebody with that right sets up on a page of its own. */
const setUpBy = (
  design: unknown,
  capability: string,
  label: string,
  page: string,
): ActValue => ({
  is: 'setUp',
  label,
  page,
  permissionId: target(
    rows(design, 'operations').find(
      (op) =>
        active(op) && target((op.effect as Json).capability) === capability,
    )?.permission,
  ),
});

/** What a journal and each line of it ask, as it is today. */
export function journalByHand(design: unknown): {
  readonly journal: ActContract;
  readonly line: ActContract;
} {
  const { bookedFor, namesItsDay } = journalOf(design)!;
  const begun = onceBegun(design);
  const forWhat = {
    id: 'bookedFor',
    label: 'Whether a line can say what it is booked for',
    width: 'recordType',
  } as const;
  return {
    journal: {
      act: 'ledger.journalByHand',
      label: 'Write a journal and post it',
      values: {
        ...begun.values,
        kind: 'the kind',
        currency: 'the currency',
        day: 'the day',
        memo: 'what it is about',
        reverseOn: 'the day on which its opposite is booked',
        lines: 'the lines',
        otherCurrencies: setUpBy(
          design,
          CURRENCY_CAPABILITY_IDS.setup,
          'the other currencies of the books',
          'Set up other currencies',
        ),
        rate: setUpBy(
          design,
          CURRENCY_CAPABILITY_IDS.rate,
          'the rate of that currency',
          'Type an exchange rate',
        ),
      },
      always: [
        {
          id: 'core',
          label: 'A journal by hand',
          needs: [
            { value: 'kind', refusal: EMPTY },
            { value: 'currency', refusal: EMPTY },
            { value: 'day', refusal: EMPTY },
            { value: 'lines', refusal: 'ledger.lineCount' },
          ],
          shows: [
            // Its page offers one alone: openings come in from a list.
            { value: 'kind', must: false, empty: 'typed by hand' },
            must('currency'),
            must('day'),
            {
              value: 'memo',
              must: false,
              empty: 'it says nothing more',
              usedBy: 'core',
            },
            must('lines'),
          ],
          fills: [
            { value: 'kind', with: 'typedByHand', whenEmpty: true, ...named },
          ],
        },
      ],
      choices: [
        ...begun.choices,
        {
          ...forWhat,
          answers: [
            {
              id: 'nothing',
              label: 'no',
              // Only a journal that is read over before its Post can say it; but
              // first it is asked whether that day comes after its own.
              refuses: [
                {
                  value: 'reverseOn',
                  refusal: NO_DAY,
                  when: { back: ['noDay'] },
                },
                {
                  value: 'reverseOn',
                  refusal: 'ledger.reverseOnNotAfter',
                  when: { back: ['notAfter'] },
                },
                {
                  value: 'reverseOn',
                  refusal: 'ledger.reverseOnNeedsReview',
                  when: { back: ['after'] },
                },
              ],
            },
            {
              id: 'each',
              label: 'yes, each for itself',
              // Its own page does not ask for it either; whoever writes a journal
              // in another way (a list, an app, an assistant) may say it, and it
              // is taken today.
              shows: namesItsDay
                ? [
                    {
                      value: 'reverseOn',
                      must: false,
                      empty: 'nobody books its opposite by itself',
                      usedBy: 'each',
                    },
                  ]
                : [],
            },
          ],
        },
        {
          id: 'back',
          label: 'Whether the day of its opposite comes after its own',
          width: 'press',
          answers: [
            { id: 'after', label: 'yes, or it names none' },
            // Of one that may name it, the Post says so (`reverseOnNotAfter`).
            { id: 'notAfter', label: 'no' },
            { id: 'noDay', label: 'one of the two is no day that there is' },
          ],
        },
        {
          id: 'money',
          label: 'In which money it is',
          width: 'press',
          after: 'currency',
          answers: [
            { id: 'own', label: 'the money of the books' },
            { id: 'other', label: 'another, with its rate for that day' },
            {
              id: 'noRate',
              label: 'another, without a rate',
              needs: [{ value: 'rate', refusal: 'ledger.rateMissing' }],
            },
            {
              id: 'notSetUp',
              label: 'another that the books do not take',
              needs: [
                {
                  value: 'otherCurrencies',
                  refusal: 'ledger.currencyNotSetUp',
                },
              ],
            },
            // The Post itself refuses it (`ledger.unknownCurrency`).
            { id: 'none', label: 'none that anybody knows' },
          ],
        },
      ],
    },
    line: {
      act: 'ledger.journalByHand.line',
      label: 'A line of a journal',
      values: {
        number: 'its place among the lines',
        account: 'the account',
        side: 'the side',
        amount: 'the amount',
        ...Object.fromEntries(
          bookedFor.map(({ relationId, label }) => [relationId, label]),
        ),
      },
      always: [
        {
          id: 'core',
          label: 'A line of a journal',
          needs: ['number', 'account', 'side', 'amount'].map((value) => ({
            value,
            refusal: EMPTY,
          })),
          shows: [must('account'), must('side'), must('amount')],
          // Its page numbers the lines; a number that is sent is taken.
          fills: [
            {
              ...{ value: 'number', with: 'theNextPlace' },
              ...{ whenEmpty: true, ...named },
            },
          ],
        },
      ],
      choices: [
        {
          ...forWhat,
          answers: [
            { id: 'nothing', label: 'no' },
            {
              id: 'each',
              label: 'yes, each for itself',
              shows: bookedFor.map(({ relationId }) => ({
                value: relationId,
                must: false,
                empty: 'it is shown as “Unassigned”',
                usedBy: 'each',
              })),
            },
          ],
        },
      ],
    },
  };
}

// -------------------------------------------------------------- its opposite

/** A posted journal turned back: the exact opposite, once. */
export const TURN_JOURNAL_BACK: ActContract = {
  act: 'ledger.turnJournalBack',
  label: 'Turn back this journal',
  values: {
    journal: 'the journal',
    day: 'the day',
    namedDay: 'the day that the journal names',
  },
  programs: ['onADay', 'onItsNamedDay'],
  always: [
    {
      id: 'core',
      label: 'Turning a journal back',
      needs: [{ value: 'journal', refusal: 'ledger.invalidOperation' }],
      fills: [{ value: 'journal', with: 'thePressedJournal', ...named }],
    },
  ],
  choices: [
    {
      id: 'saysItself',
      label: 'Whether the journal says itself when, and that still waits',
      width: 'press',
      answers: [
        {
          id: 'no',
          label: 'no',
          needs: [{ value: 'day', refusal: NO_YES }],
          shows: [must('day')],
          runs: ['onADay'],
        },
        {
          id: 'yes',
          label: 'yes',
          needs: [{ value: 'namedDay', refusal: 'ledger.reversalUnscheduled' }],
          refuses: [{ value: 'day', refusal: 'ledger.reversalNamed' }],
          fills: [{ value: 'namedDay', with: 'theDayItNames', ...named }],
          runs: ['onItsNamedDay'],
        },
      ],
    },
  ],
};

// ------------------------------------------------ how the company stands now

/** One statement, and its rows. The session of a person holds no right to read
 * these tables (`north_star_runtime`), and a test reads them as the database's
 * owner: whoever opens this first needs functions that ask the person's right, as
 * `platform.ledger_close_review` does, and so a migration. */
export type ReadLedger = (
  sql: string,
  values: readonly unknown[],
) => Promise<readonly Json[]>;

/** The answers that nobody chooses: they follow from how the books stand, and
 * from the money and the day that were typed. */
export async function chosenForJournal(
  read: ReadLedger,
  design: unknown,
  company: string,
  given: BehaviorValues,
): Promise<ChosenBehaviors> {
  const { bookedFor } = journalOf(design)!;
  const currency = typeof given.currency === 'string' ? given.currency : '';
  const [stands] = await read(
    `SELECT c.books_start IS NOT NULL AS begun, c.home_currency AS home,
            EXISTS (SELECT FROM platform.ledger_currencies k WHERE k.currency_code = $2) AS known,
            (SELECT s.currencies FROM platform.currency_setups s
              WHERE (s.tenant_id, s.environment_id, s.company_id) = (c.tenant_id, c.environment_id, c.company_id)
              ORDER BY s.revision DESC LIMIT 1) AS others
       FROM platform.ledger_companies c
      WHERE (c.tenant_id, c.environment_id, c.company_id) = (north_star_internal.trusted_tenant_id(),
            north_star_internal.trusted_environment_id(), $1)`,
    [company, currency],
  );
  const money = async () => {
    if (!stands?.known) return currency === '' ? 'own' : 'none';
    if (stands.home === null || stands.home === currency) return 'own';
    if (!(stands.others as readonly string[] | null)?.includes(currency))
      return 'notSetUp';
    // Without a day, or with one that there is not, it is refused for the day.
    if (!isDay(given.day)) return 'other';
    const [rate] = await read(
      `SELECT EXISTS (SELECT FROM platform.dated_factors f
        WHERE (f.tenant_id, f.environment_id, f.unit_kind, f.from_unit, f.to_unit, f.source) =
              (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), 'currency', $2, $3, 'person')
          AND (f.company_id = $1 OR f.company_id IS NULL) AND f.factor_date <= $4::date) AS there`,
      [company, currency, stands.home, given.day],
    );
    return rate?.there ? 'other' : 'noRate';
  };
  return {
    [BOOKS_SETTING]: stands?.begun ? BOOKS_BEGUN : 'notBegun',
    bookedFor: bookedFor.length ? 'each' : 'nothing',
    back: backOf(given),
    money: await money(),
  };
}

/** An empty one of the two is no answer here: it is asked for by itself. */
const backOf = ({ day, reverseOn }: BehaviorValues): string => {
  if ([day, reverseOn].some((one) => one !== undefined && !isDay(one)))
    return 'noDay';
  return isDay(day) && isDay(reverseOn) && reverseOn <= day
    ? 'notAfter'
    : 'after';
};

/** Whether the journal names its day, and that day still waits. */
export async function chosenForTurnBack(
  read: ReadLedger,
  design: unknown,
  company: string,
  journal: string,
): Promise<{
  readonly chosen: ChosenBehaviors;
  readonly namedDay: string | null;
}> {
  const { sourceTypeId } = journalOf(design)!;
  const [waits] = await read(
    `SELECT to_char(r.reverse_on, 'YYYY-MM-DD') AS day
       FROM platform.ledger_scheduled_reversals r JOIN platform.ledger_entries x
         ON (x.tenant_id, x.environment_id, x.company_id, x.entry_id) = (r.tenant_id, r.environment_id, r.company_id, r.original_entry_id)
      WHERE (x.tenant_id, x.environment_id, x.company_id, x.record_id) = (north_star_internal.trusted_tenant_id(),
            north_star_internal.trusted_environment_id(), $1, $2) AND x.source_type_id = $3 AND x.entry_kind = 'manual' AND r.state <> 'posted'`,
    [company, journal, sourceTypeId],
  );
  return {
    chosen: { saysItself: waits ? 'yes' : 'no' },
    namedDay: waits ? String(waits.day) : null,
  };
}

// --------------------------------------------------------------- the two acts

export interface JournalLine {
  readonly number: string;
  readonly account: string;
  readonly side: string;
  readonly amount: string;
  /** By the link of the line. */
  readonly bookedFor: Readonly<Record<string, string>>;
}
export interface Journal {
  readonly kind: string;
  readonly currency: string;
  readonly day: string;
  readonly memo: string | null;
  readonly reverseOn: string | null;
  readonly lines: readonly JournalLine[];
}
/** The doors of today: the record writer and the Post of the ledger. */
export interface JournalDoors<Done> {
  readonly read: ReadLedger;
  /** Saves the journal and its lines, marks it ready and posts it. */
  readonly post: (journal: Journal) => Promise<Done>;
  readonly onADay: (journal: string, day: string) => Promise<Done>;
  readonly onItsNamedDay: (journal: string) => Promise<Done>;
}
/** What was typed in a box that may stay empty: blanks are no empty box, and the
 * record writer judges them. */
export const isBlank = (value: unknown) =>
  typeof value === 'string' && !value.trim();
const typedIn = (given: BehaviorValues, filled: BehaviorValues, box: string) =>
  given[box] === undefined || given[box] === null ? filled[box] : given[box];
const text = (value: unknown) => (value === undefined ? null : String(value));

/** The act: what holds, what is filled in, what is missing; then the Post. */
export async function writeJournal<Done>(
  doors: Pick<JournalDoors<Done>, 'read' | 'post'>,
  design: unknown,
  press: {
    readonly company: string;
    readonly given: BehaviorValues & {
      readonly lines?: readonly BehaviorValues[];
    };
  },
): Promise<Done> {
  const contracts = journalByHand(design);
  const chosen = await chosenForJournal(
    doors.read,
    design,
    press.company,
    press.given,
  );
  const values = await completeAct(contracts.journal, chosen, press.given, {
    typedByHand: () => 'manual',
  });
  const lines: JournalLine[] = [];
  for (const one of values.lines as readonly BehaviorValues[]) {
    const { number, account, side, amount, ...bookedFor } = await completeAct(
      contracts.line,
      { bookedFor: chosen.bookedFor! },
      one,
      { theNextPlace: () => String(lines.length + 1) },
    );
    lines.push({
      number: String(typedIn(one, { number }, 'number')),
      account: String(account),
      side: String(side),
      amount: String(amount),
      bookedFor: {
        ...bookedFor,
        ...Object.fromEntries(
          Object.entries(one).filter(
            ([box, typed]) =>
              isBlank(typed) &&
              !['number', 'account', 'side', 'amount'].includes(box),
          ),
        ),
      } as Record<string, string>,
    });
  }
  return doors.post({
    kind: String(typedIn(press.given, values, 'kind')),
    currency: String(values.currency),
    day: String(values.day),
    memo: text(typedIn(press.given, values, 'memo')),
    reverseOn: text(typedIn(press.given, values, 'reverseOn')),
    lines,
  });
}

/** Its opposite: on the day that somebody names, or on the one it names itself. */
export async function turnJournalBack<Done>(
  doors: Omit<JournalDoors<Done>, 'post'>,
  design: unknown,
  press: {
    readonly company: string;
    readonly journal: string;
    readonly given: BehaviorValues;
  },
): Promise<Done> {
  const { chosen, namedDay } = await chosenForTurnBack(
    doors.read,
    design,
    press.company,
    press.journal,
  );
  const values = await completeAct(TURN_JOURNAL_BACK, chosen, press.given, {
    thePressedJournal: () => press.journal,
    theDayItNames: () => namedDay,
  });
  const [runs] = heldBehaviors(TURN_JOURNAL_BACK, chosen).runs;
  // Blanks beside the day that it names are a day that somebody sent.
  const sent = isBlank(press.given.day) ? press.given.day : undefined;
  const day = runs === 'onADay' ? values.day : sent;
  return day !== undefined
    ? doors.onADay(String(values.journal), String(day))
    : doors.onItsNamedDay(String(values.journal));
}

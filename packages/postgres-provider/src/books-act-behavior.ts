/**
 * PICK-2, first half: an account that is added or changed, and a month, or a year,
 * that is closed and opened again, as choices (`act-behavior.ts`) that give what
 * happens today. It is reached from tests alone: no engine, page or company meets
 * it yet.
 *
 * Which boxes such an act has and by which name it refuses an empty one is stated
 * already (`books-acts.ts`, `config-blocks-books.ts`) and is taken from there.
 * What is said here is what its page does beside that (`books-act-asks.ts`): what
 * the books know already is filled in and has no box. It ends at the same door of
 * the ledger, whose guards stay whole.
 */
import {
  completeAct,
  heldBehaviors,
  type ActContract,
  type Behavior,
  type BehaviorChoice,
  type BehaviorValues,
  type ChosenBehaviors,
} from '../../canonical-model/src/act-behavior.js';
import { BOOKS_ACTS } from '../../canonical-model/src/books-acts.js';
import {
  BOOKS_START,
  statedBooksAct,
} from '../../canonical-model/src/config-blocks-books.js';
import {
  BOOKS_BEGUN,
  BOOKS_SETTING,
} from '../../canonical-model/src/config-blocks-papers.js';
import {
  active,
  rows,
  target,
  type Json,
} from '../../canonical-model/src/record-fact.js';
import { isBlank, isDay, type ReadLedger } from './journal-by-hand-behavior.js';

export const BOOKS_ACT_KINDS = [
  'putAccount',
  'closeBooks',
  'closeYear',
  'reopenBooks',
] as const;
export type BooksActKind = (typeof BOOKS_ACT_KINDS)[number];

const named = { from: [], mayFail: false } as const;
const LEDGER = 'northstar.ledger:capability.';

/** What a page fills in by itself: the box is gone, or stands in some ways only. */
interface Known {
  /** The boxes that are not there in every way. */
  readonly away: readonly string[];
  readonly always?: Pick<Behavior, 'needs' | 'fills'>;
  readonly choices: readonly BehaviorChoice[];
  readonly values?: ActContract['values'];
  /** What is refused while the books have not begun, if it is not every press. */
  readonly begunUnless?: NonNullable<Behavior['needs']>;
}
const closing = (span: string, date: string, prior: string, yes: string) =>
  ({
    away: [prior, yes],
    values: { span: 'what is closed' },
    always: {
      needs: [{ value: 'span', refusal: 'ledger.invalidOperation' }],
      fills: [
        { value: 'span', with: span, ...named },
        // Of books that were never closed there is no such day.
        { value: prior, with: 'closedThroughNow', from: [], mayFail: true },
      ],
    },
    choices: [
      {
        id: 'papers',
        label: 'Whether every paper up to that day is in the books',
        width: 'press',
        after: date,
        answers: [
          {
            id: 'all',
            label: 'yes, or nobody can say',
            // There is no list then that a yes could be to.
            refuses: [{ value: yes, refusal: 'ledger.invalidOperation' }],
          },
          {
            id: 'missing',
            label: 'no: somebody goes on without them',
            needs: [{ value: yes, refusal: 'ledger.closeExceptionsChanged' }],
            shows: [{ value: yes, must: true }],
          },
        ],
      },
    ],
  }) satisfies Known;

/** What each of the pages knows, by the boxes of its act. */
function knownOf(
  design: unknown,
  kind: BooksActKind,
  box: (id: string) => string,
): Known {
  switch (kind) {
    case 'putAccount': {
      const there = {
        fills: [
          { value: box('kind'), with: 'theKindItHas', ...named },
          { value: box('expectedLabel'), with: 'theNameItHas', ...named },
          { value: box('expectedActive'), with: 'whetherInUse', ...named },
        ],
      };
      return {
        away: ['kind', 'expectedLabel', 'expectedActive'].map(box),
        choices: [
          {
            id: 'there',
            label: 'Whether an account has that number already',
            width: 'press',
            after: box('code'),
            answers: [
              {
                id: 'new',
                label: 'no: it is added',
                shows: [{ value: box('kind'), must: true }],
              },
              { id: 'inUse', label: 'yes, and it is in use', ...there },
              { id: 'off', label: 'yes, and it is switched off', ...there },
            ],
          },
        ],
        // One that is in use can be switched off at any time.
        begunUnless: [
          {
            value: BOOKS_START,
            refusal: 'ledger.booksNotStarted',
            when: { there: ['new', 'off'] },
          },
          {
            value: BOOKS_START,
            refusal: 'ledger.booksNotStarted',
            when: { there: ['inUse'] },
            neededWhen: [{ value: box('active'), oneOf: ['yes'] }],
          },
        ],
      };
    }
    case 'closeBooks':
      return closing(
        'period',
        ...(['date', 'expectedPrior', 'acknowledged'].map(box) as [
          string,
          string,
          string,
        ]),
      );
    case 'closeYear':
      return closing(
        'year',
        ...(['date', 'expectedPrior', 'acknowledged'].map(box) as [
          string,
          string,
          string,
        ]),
      );
    case 'reopenBooks':
      return {
        away: [box('expectedPrior')],
        // It asks for a month that is closed, and not whether the books began.
        begunUnless: [],
        values: {
          closedMonth: {
            is: 'setUp',
            label: 'a month that is closed',
            page: BOOKS_ACTS.find((one) => one.kind === 'closeBooks')!.label,
            permissionId: target(operationOf(design, 'closeBooks').permission),
          },
        },
        choices: [
          {
            id: 'closed',
            label: 'Whether a month is closed',
            width: 'company',
            answers: [
              {
                id: 'noBooks',
                label: 'no: the ledger does not know the company yet',
                needs: [
                  { value: 'closedMonth', refusal: 'ledger.booksNotStarted' },
                ],
              },
              {
                id: 'none',
                label: 'no: there is nothing to open',
                needs: [
                  { value: 'closedMonth', refusal: 'ledger.reopenNotBack' },
                ],
                // Nobody is asked for it; who sends one means another company.
                refuses: [
                  {
                    value: box('expectedPrior'),
                    refusal: 'ledger.closePriorChanged',
                  },
                ],
              },
              {
                id: 'some',
                label: 'yes',
                fills: [
                  {
                    value: box('expectedPrior'),
                    with: 'closedThroughNow',
                    ...named,
                  },
                ],
              },
            ],
          },
        ],
      };
  }
}

const capabilityOf = (kind: BooksActKind) =>
  BOOKS_ACTS.find((one) => one.kind === kind)!.capabilityId;
/** The operation of a design that this act presses. */
export const operationOf = (design: unknown, kind: BooksActKind): Json =>
  rows(design, 'operations').find(
    (op) =>
      active(op) &&
      target((op.effect as Json).capability) === capabilityOf(kind),
  )!;

/** The act as its page does it today: what is stated of it, without the boxes
 * that its page fills in by itself. */
export function booksAct(design: unknown, kind: BooksActKind): ActContract {
  const said = statedBooksAct(design, operationOf(design, kind));
  if (!said || !('act' in said) || !said.act.inside)
    throw new TypeError(`${kind} is stated nowhere`);
  const stated = said.act.inside.contract;
  // Two buttons of one act are two answers to “which button is it”.
  const way = [
    ...stated.always,
    ...stated.choices.flatMap(({ answers }) => answers),
  ].find(({ id }) => id === kind)!;
  const begun = stated.choices.find(({ id }) => id === BOOKS_SETTING)!;
  const act = capabilityOf(kind).slice(LEDGER.length);
  const known = knownOf(design, kind, (id) => `${act} ${id}`);
  const { begunUnless } = known;
  /** What is filled in on some ways only is needed there alone. */
  const some = new Map(
    known.choices.flatMap(({ id, answers }) =>
      answers.flatMap(({ id: answer, fills }) =>
        (fills ?? []).map(({ value }) => [value, { id, answer }] as const),
      ),
    ),
  );
  const boxed = new Set(
    known.choices.flatMap(({ answers }) =>
      answers.flatMap(({ shows }) => (shows ?? []).map(({ value }) => value)),
    ),
  );
  return {
    act: `ledger.${kind}`,
    label: way.label,
    values: { ...stated.values, ...known.values },
    always: [
      {
        id: kind,
        label: way.label,
        needs: [
          ...(way.needs ?? []).map((need) => {
            const at = some.get(need.value);
            return at && !boxed.has(need.value)
              ? { ...need, when: { [at.id]: [at.answer] } }
              : need;
          }),
          ...(known.always?.needs ?? []),
        ],
        shows: (way.shows ?? []).filter(
          ({ value }) => !known.away.includes(value),
        ),
        fills: known.always?.fills ?? [],
      },
    ],
    choices: [
      begunUnless
        ? {
            ...begun,
            answers: begun.answers.map((one) =>
              one.needs ? { ...one, needs: begunUnless } : one,
            ),
          }
        : begun,
      ...known.choices,
    ],
  };
}

// ------------------------------------------------ how the company stands now

/** What the ledger finds when it looks at a day to close, as the close itself
 * looks: how many papers are not in the books, and the list that is agreed to. */
export interface CloseLook {
  readonly missing: number | null;
  readonly digest: string | null;
}
export interface BooksActDoors<Done> {
  readonly read: ReadLedger;
  /** Null: this person may not know, or nothing is to be closed. */
  readonly look: (through: string) => Promise<CloseLook | null>;
  /** The operation of today, with what it is told by name. */
  readonly press: (
    kind: BooksActKind,
    says: Readonly<Record<string, string>>,
  ) => Promise<Done>;
}
/** The books as they were read over before the yes. */
export interface BooksAsRead {
  readonly chosen: ChosenBehaviors;
  readonly known: Readonly<Record<string, string | null>>;
}
/** The answers that nobody chooses, and what the books know already. `given`
 * is by the names of the boxes (`date`, `code`). */
export async function chosenForBooksAct(
  doors: Pick<BooksActDoors<unknown>, 'read' | 'look'>,
  kind: BooksActKind,
  company: string,
  given: BehaviorValues,
): Promise<BooksAsRead> {
  const [books] = await doors.read(
    `SELECT c.books_start IS NOT NULL AS begun, to_char(c.closed_through, 'YYYY-MM-DD') AS closed
       FROM platform.ledger_companies c
      WHERE (c.tenant_id, c.environment_id, c.company_id) = (north_star_internal.trusted_tenant_id(),
            north_star_internal.trusted_environment_id(), $1)`,
    [company],
  );
  const begun = { [BOOKS_SETTING]: books?.begun ? BOOKS_BEGUN : 'notBegun' };
  const closed = (books?.closed as string | null | undefined) ?? null;
  if (kind === 'putAccount') {
    const [account] = await doors.read(
      `SELECT a.label, a.active, split_part(a.kind_role_id, ':role.', 2) AS kind
         FROM platform.ledger_accounts a
        WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_code) = (north_star_internal.trusted_tenant_id(),
              north_star_internal.trusted_environment_id(), $1, $2)`,
      [company, String(given.code ?? '').trim()],
    );
    return {
      chosen: {
        ...begun,
        there: account ? (account.active ? 'inUse' : 'off') : 'new',
      },
      known: account
        ? {
            theKindItHas: String(account.kind),
            // Its page reads it off the list, without the blanks around it.
            theNameItHas: String(account.label).trim(),
            whetherInUse: account.active ? 'yes' : 'no',
          }
        : {},
    };
  }
  const known = { closedThroughNow: closed };
  if (kind === 'reopenBooks')
    return {
      chosen: {
        ...begun,
        closed: closed ? 'some' : books ? 'none' : 'noBooks',
      },
      known,
    };
  const look = isDay(given.date) ? await doors.look(given.date) : null;
  return {
    chosen: {
      ...begun,
      papers: look?.digest && look.missing ? 'missing' : 'all',
    },
    known: { ...known, thePapersAgreedTo: look?.digest ?? null },
  };
}

/** The act: what holds, what the books knew when it was read over, what is
 * missing; then the door of the ledger. Nothing is read again here. What the
 * reading refuses is refused, also where it would go by now. What it lets go on
 * is judged by the ledger under its own lock: a close, a name or a paper that came
 * since then is found there and refused. */
export async function pressBooksAct<Done>(
  doors: Pick<BooksActDoors<Done>, 'press'>,
  design: unknown,
  kind: BooksActKind,
  press: {
    readonly given: BehaviorValues;
    readonly read: BooksAsRead;
  },
): Promise<Done> {
  const act = `${capabilityOf(kind).slice(LEDGER.length)} `;
  const { chosen, known } = press.read;
  const contract = booksAct(design, kind);
  const held = heldBehaviors(contract, chosen);
  const has = new Set(
    [...held.boxes, ...held.refuses].map(({ value }) => value),
  );
  const boxes = new Set(held.boxes.map(({ value }) => value));
  const own = new Set(
    BOOKS_ACTS.find((one) => one.kind === kind)!.asks.map(({ id }) => id),
  );
  /** What the act asks for in some other way, and has no box for now, is sent on
   * when it is sent all the same, as its page does: the ledger judges it against
   * what it knows, and a change meanwhile is told. So is a blank for what it may
   * not be told now, which is no empty box. A name that the act does not have is
   * not looked at. */
  const sentOn = Object.entries(press.given).filter(
    ([id, one]) =>
      own.has(id) &&
      one !== '' &&
      one !== undefined &&
      (isBlank(one) ? !boxes.has(`${act}${id}`) : !has.has(`${act}${id}`)),
  );
  const values = await completeAct(
    contract,
    chosen,
    Object.fromEntries(
      Object.entries(press.given)
        .filter(([id]) => has.has(`${act}${id}`))
        // To go on without those papers takes a yes; “no” is none.
        .filter(
          ([id, one]) =>
            id !== 'acknowledged' ||
            one === 'yes' ||
            chosen.papers !== 'missing',
        )
        .map(([id, one]) => [`${act}${id}`, one]),
    ),
    {
      ...Object.fromEntries(
        [
          'theKindItHas',
          'theNameItHas',
          'whetherInUse',
          'closedThroughNow',
        ].map((name) => [name, () => known[name]]),
      ),
      period: () => 'period',
      year: () => 'year',
    },
  );
  const says = Object.fromEntries(
    Object.entries(values).map(([id, one]) => [
      id.startsWith(act) ? id.slice(act.length) : id,
      String(one),
    ]),
  );
  return doors.press(kind, {
    ...says,
    ...Object.fromEntries(sentOn.map(([id, one]) => [id, String(one)])),
    // The yes is to the very list that was read.
    ...(says.acknowledged && { acknowledged: known.thePapersAgreedTo ?? '' }),
  });
}
